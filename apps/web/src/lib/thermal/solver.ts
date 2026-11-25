/**
 * Coarse 3D buoyant-airflow + heat-transport solver for one pilot zone.
 *
 * Model (screening-grade, NOT validated CFD):
 *  - Incompressible Boussinesq flow on a 1 m staggered (MAC) grid.
 *  - Semi-Lagrangian advection (unconditionally stable), SOR pressure projection.
 *  - Buoyancy relative to outdoor air, so openings at different heights give a real stack effect.
 *  - Cells are AIR, SOLID (walls, equipment, outside the room) or CONNECTED SPACE (outdoors or a
 *    neighbouring room seen through a door: fixed temperature, p = 0). Box-boundary faces can also
 *    be open (p = 0, outdoor) or fans. Fans are fixed-flux faces, anywhere a wall meets air.
 *  - A uniform linear drag stands in for sub-grid turbulence and equipment clutter.
 *  - Heat: convective sources (W) per cell, roof solar gain, eddy diffusion; sources are integrated
 *    along SL trajectories and a global energy balance is enforced every step.
 *  - CO₂ is carried as a passive scalar from worker sources.
 */

export const RHO_CP = 1.2 * 1005; // J/(m³·K)
const G = 9.81;

/** Boundary face codes (box faces). Codes ≥ 0 are fan indices. */
export const WALL = -1;
export const OPEN = -2;

/** Cell types. */
export const AIR = 0, SOLID = 1, SPACE = 2;

export interface SolverFan {
  kind: "exhaust" | "supply";
  /** Number of 1 m² faces the fan occupies. */
  faces: number;
  /** Rated flow, m³/s. */
  flow: number;
}

/** A fan face between an AIR cell and a SOLID wall cell inside the box. axis 0=u,1=v,2=w; (i,j,k) = face index. */
export interface FaceFan {
  fan: number;
  axis: 0 | 1 | 2;
  i: number; j: number; k: number;
  /** +1 when the air cell is on the low side of the face (outward = +axis), −1 otherwise. */
  out: 1 | -1;
}

export interface SolverDomain {
  NX: number; NY: number; NZ: number;
  solid: Uint8Array;        // per cell (1 = solid) — kept in sync with cellType
  cellType?: Uint8Array;    // per cell AIR / SOLID / SPACE (defaults to solid ? SOLID : AIR)
  /** Excess temperature over outdoor of each SPACE cell, K (0 = outdoors). */
  spaceExcess?: Float32Array;
  bx0: Int16Array;          // NY*NZ  index j + NY*k
  bx1: Int16Array;          // NY*NZ
  bz0: Int16Array;          // NX*NY  index i + NX*j
  bz1: Int16Array;          // NX*NY
  broof: Int16Array;        // NX*NZ  index i + NX*k
  fans: SolverFan[];
  faceFans?: FaceFan[];
  heat: Float32Array;       // W per cell
  co2: Float32Array;        // m³/s CO₂ per cell
  /** Share of roof gain re-released at floor level (roof → floor radiation), 0..1. */
  roofToFloor: number;
  /** Envelope conduction + background infiltration (defaults: walls 2.0, roof 4.5 W/m²K, 0.5 ACH). */
  envelope?: { uWall: number; uRoof: number; infiltrationACH: number };
}

export interface SolverParams {
  drag: number;        // 1/s
  diffusivity: number; // m²/s (eddy)
  sorIters: number;
  omega: number;
}

const DEFAULTS: SolverParams = { drag: 0.12, diffusivity: 0.03, sorIters: 20, omega: 1.75 };

export class ThermalSolver {
  readonly NX: number; readonly NY: number; readonly NZ: number;
  readonly PX: number; readonly PY: number; readonly PZ: number;
  d: SolverDomain;
  readonly p: SolverParams;

  u: Float32Array; v: Float32Array; w: Float32Array;
  private u0: Float32Array; private v0: Float32Array; private w0: Float32Array;
  T: Float32Array; C: Float32Array;          // padded scalars
  private T0: Float32Array; private C0: Float32Array;
  private phi: Float32Array; private div: Float32Array;
  private nbMask!: Uint8Array; private nbDiag!: Uint8Array;
  private ct!: Uint8Array;
  private topCell!: Int32Array;
  private qBase!: Float32Array; private qRate!: Float32Array; private cRate!: Float32Array;
  private qRoof = -1;
  private sourceTotal = 0;
  private roofColumns = 0;
  /** AIR↔SPACE faces: [axis, faceIndex, airPaddedIndex, sign(+1: positive velocity = air→space), spaceExcess]. */
  private exch: Float64Array = new Float64Array(0);
  private nExch = 0;
  private supplyWalls: number[] = []; // padded indices of wall cells behind supply face fans
  /** Per-cell envelope + infiltration conductance to outdoors, W/K. */
  private ua!: Float32Array;
  envLoss = 0;

  fanSpeed: Float32Array;
  tOut = 30;
  cOut = 420;
  roofWm2 = 0;
  outflow = 0;
  outHeat = 0;
  heatIn = 0;
  correction = 1;
  fluidVolume = 0;
  private trace = new Float64Array(3);

  constructor(domain: SolverDomain, params: Partial<SolverParams> = {}) {
    this.d = domain;
    this.p = { ...DEFAULTS, ...params };
    const { NX, NY, NZ } = domain;
    this.NX = NX; this.NY = NY; this.NZ = NZ;
    this.PX = NX + 2; this.PY = NY + 2; this.PZ = NZ + 2;
    this.u = new Float32Array((NX + 1) * NY * NZ);
    this.v = new Float32Array(NX * (NY + 1) * NZ);
    this.w = new Float32Array(NX * NY * (NZ + 1));
    this.u0 = new Float32Array(this.u.length);
    this.v0 = new Float32Array(this.v.length);
    this.w0 = new Float32Array(this.w.length);
    const np = this.PX * this.PY * this.PZ;
    this.T = new Float32Array(np); this.C = new Float32Array(np);
    this.T0 = new Float32Array(np); this.C0 = new Float32Array(np);
    const n = NX * NY * NZ;
    this.phi = new Float32Array(n);
    this.div = new Float32Array(n);
    this.fanSpeed = new Float32Array(domain.fans.length);
    this.rebuild(domain);
  }

  /** (Re)derive masks, source rates and exchange faces — call after changing doors/fans/heat. */
  rebuild(domain: SolverDomain) {
    this.d = domain;
    const { NX, NY, NZ } = this;
    const n = NX * NY * NZ, np = this.PX * this.PY * this.PZ;
    const ct = domain.cellType ? new Uint8Array(domain.cellType) : new Uint8Array(n);
    if (!domain.cellType) for (let c = 0; c < n; c++) ct[c] = domain.solid[c] ? SOLID : AIR;
    this.ct = ct;
    if (this.fanSpeed.length !== domain.fans.length) {
      const f = new Float32Array(domain.fans.length);
      f.set(this.fanSpeed.subarray(0, Math.min(f.length, this.fanSpeed.length)));
      this.fanSpeed = f;
    }
    this.nbMask = new Uint8Array(n);
    this.nbDiag = new Uint8Array(n);
    this.topCell = new Int32Array(NX * NZ).fill(-1);
    // Faces carrying a face fan are Neumann for the pressure solve.
    const fanFace = new Set<string>();
    for (const f of domain.faceFans ?? []) fanFace.add(`${f.axis}:${f.i}:${f.j}:${f.k}`);
    let fluid = 0;
    const exch: number[] = [];
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (ct[c] !== AIR) continue;
          fluid++;
          let mask = 0, diag = 0;
          const nb = (cn: number, bit: number, axis: 0 | 1 | 2, fi: number, fj: number, fk: number, sign: number) => {
            if (fanFace.has(`${axis}:${fi}:${fj}:${fk}`)) return;
            if (ct[cn] === AIR) { mask |= bit; diag++; }
            else if (ct[cn] === SPACE) {
              diag++;
              exch.push(axis, this.faceIndex(axis, fi, fj, fk), this.pi(i, j, k), sign, domain.spaceExcess?.[cn] ?? 0);
            }
          };
          if (i > 0) nb(c - 1, 1, 0, i, j, k, -1); else if (domain.bx0[j + NY * k] === OPEN) diag++;
          if (i < NX - 1) nb(c + 1, 2, 0, i + 1, j, k, 1); else if (domain.bx1[j + NY * k] === OPEN) diag++;
          if (j > 0) nb(c - NX, 4, 1, i, j, k, -1);
          if (j < NY - 1) nb(c + NX, 8, 1, i, j + 1, k, 1); else if (domain.broof[i + NX * k] === OPEN) diag++;
          if (k > 0) nb(c - NX * NY, 16, 2, i, j, k, -1); else if (domain.bz0[i + NX * j] === OPEN) diag++;
          if (k < NZ - 1) nb(c + NX * NY, 32, 2, i, j, k + 1, 1); else if (domain.bz1[i + NX * j] === OPEN) diag++;
          this.nbMask[c] = mask;
          this.nbDiag[c] = diag;
          this.topCell[i + NX * k] = c; // ascending j → ends at the highest air cell
        }
    this.exch = Float64Array.from(exch);
    this.nExch = exch.length / 5;
    this.fluidVolume = fluid;
    this.supplyWalls = [];
    for (const f of domain.faceFans ?? []) {
      if (domain.fans[f.fan]?.kind !== "supply") continue;
      const [wi, wj, wk] = this.wallCellOf(f);
      this.supplyWalls.push(this.pi(wi, wj, wk));
    }
    this.qBase = new Float32Array(np); this.qRate = new Float32Array(np); this.cRate = new Float32Array(np);
    this.sourceTotal = 0;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (ct[c] !== AIR) continue;
          const p = this.pi(i, j, k);
          this.qBase[p] = domain.heat[c] / RHO_CP;
          this.cRate[p] = domain.co2[c] * 1e6;
          this.sourceTotal += domain.heat[c];
        }
    this.roofColumns = 0;
    for (let col = 0; col < this.topCell.length; col++) if (this.topCell[col] >= 0) this.roofColumns++;
    this.qRoof = -1;
    // Envelope: walls (horizontal faces to SOLID or a box WALL), roof (top faces), plus infiltration.
    const env = domain.envelope ?? { uWall: 2.0, uRoof: 4.5, infiltrationACH: 0.5 };
    const inf = (env.infiltrationACH / 3600) * RHO_CP;
    this.ua = new Float32Array(n);
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (ct[c] !== AIR) continue;
          let u = inf;
          u += (i === 0 ? (domain.bx0[j + NY * k] === WALL ? env.uWall : 0) : ct[c - 1] === SOLID ? env.uWall : 0);
          u += (i === NX - 1 ? (domain.bx1[j + NY * k] === WALL ? env.uWall : 0) : ct[c + 1] === SOLID ? env.uWall : 0);
          u += (k === 0 ? (domain.bz0[i + NX * j] === WALL ? env.uWall : 0) : ct[c - NX * NY] === SOLID ? env.uWall : 0);
          u += (k === NZ - 1 ? (domain.bz1[i + NX * j] === WALL ? env.uWall : 0) : ct[c + NX * NY] === SOLID ? env.uWall : 0);
          if (j === NY - 1 ? domain.broof[i + NX * k] === WALL : ct[c + NX] === SOLID && j === NY - 1) u += env.uRoof;
          this.ua[c] = u;
        }
  }

  /** Heat lost through the envelope + infiltration at the current state, W. */
  private measureEnvelope() {
    const { NX, NY, NZ, ct, ua, tOut } = this;
    let h = 0;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (ct[c] !== AIR) continue;
          h += ua[c] * (this.T[this.pi(i, j, k)] - tOut);
        }
    this.envLoss = h;
  }

  private applyEnvelope(dt: number) {
    const { NX, NY, NZ, ct, ua, tOut } = this;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (ct[c] !== AIR) continue;
          const p = this.pi(i, j, k);
          this.T[p] -= (dt * ua[c] * (this.T[p] - tOut)) / RHO_CP;
        }
  }

  c(i: number, j: number, k: number) { return i + this.NX * (j + this.NY * k); }
  pi(i: number, j: number, k: number) { return (i + 1) + this.PX * ((j + 1) + this.PY * (k + 1)); }
  private ui(i: number, j: number, k: number) { return i + (this.NX + 1) * (j + this.NY * k); }
  private vi(i: number, j: number, k: number) { return i + this.NX * (j + (this.NY + 1) * k); }
  private wi(i: number, j: number, k: number) { return i + this.NX * (j + this.NY * k); }
  private faceIndex(axis: number, i: number, j: number, k: number) {
    return axis === 0 ? this.ui(i, j, k) : axis === 1 ? this.vi(i, j, k) : this.wi(i, j, k);
  }
  private wallCellOf(f: FaceFan): [number, number, number] {
    // The air cell sits on the side opposite `out`; the wall cell is across the face in the out direction.
    if (f.axis === 0) return [f.out > 0 ? f.i : f.i - 1, f.j, f.k];
    if (f.axis === 1) return [f.i, f.out > 0 ? f.j : f.j - 1, f.k];
    return [f.i, f.j, f.out > 0 ? f.k : f.k - 1];
  }
  private airCellOf(f: FaceFan): [number, number, number] {
    if (f.axis === 0) return [f.out > 0 ? f.i - 1 : f.i, f.j, f.k];
    if (f.axis === 1) return [f.i, f.out > 0 ? f.j - 1 : f.j, f.k];
    return [f.i, f.j, f.out > 0 ? f.k - 1 : f.k];
  }

  init(tIndoor: number, tOut: number, cIn = 450) {
    this.tOut = tOut;
    this.T.fill(tIndoor);
    this.C.fill(cIn);
    this.u.fill(0); this.v.fill(0); this.w.fill(0); this.phi.fill(0);
  }

  /** Face blocked for flow: touches a solid cell, or lies between two SPACE cells. */
  private blocked(a: number, b: number) {
    const ct = this.ct;
    return ct[a] === SOLID || ct[b] === SOLID || (ct[a] === SPACE && ct[b] === SPACE);
  }

  // ------------------------------------------------------------------ sampling

  private static tri(a: Float32Array, nx: number, ny: number, nz: number, fx: number, fy: number, fz: number): number {
    if (fx < 0) fx = 0; else if (fx > nx - 1) fx = nx - 1;
    if (fy < 0) fy = 0; else if (fy > ny - 1) fy = ny - 1;
    if (fz < 0) fz = 0; else if (fz > nz - 1) fz = nz - 1;
    let i0 = fx | 0, j0 = fy | 0, k0 = fz | 0;
    if (i0 > nx - 2) i0 = Math.max(0, nx - 2);
    if (j0 > ny - 2) j0 = Math.max(0, ny - 2);
    if (k0 > nz - 2) k0 = Math.max(0, nz - 2);
    const tx = Math.min(1, fx - i0), ty = Math.min(1, fy - j0), tz = Math.min(1, fz - k0);
    const sx = 1, sy = nx, sz = nx * ny;
    const b = i0 + nx * (j0 + ny * k0);
    const c00 = a[b] * (1 - tx) + a[b + sx] * tx;
    const c10 = a[b + sy] * (1 - tx) + a[b + sy + sx] * tx;
    const c01 = a[b + sz] * (1 - tx) + a[b + sz + sx] * tx;
    const c11 = a[b + sz + sy] * (1 - tx) + a[b + sz + sy + sx] * tx;
    const c0 = c00 * (1 - ty) + c10 * ty;
    const c1 = c01 * (1 - ty) + c11 * ty;
    return c0 * (1 - tz) + c1 * tz;
  }

  sU(a: Float32Array, x: number, y: number, z: number) { return ThermalSolver.tri(a, this.NX + 1, this.NY, this.NZ, x, y - 0.5, z - 0.5); }
  sV(a: Float32Array, x: number, y: number, z: number) { return ThermalSolver.tri(a, this.NX, this.NY + 1, this.NZ, x - 0.5, y, z - 0.5); }
  sW(a: Float32Array, x: number, y: number, z: number) { return ThermalSolver.tri(a, this.NX, this.NY, this.NZ + 1, x - 0.5, y - 0.5, z); }
  sS(a: Float32Array, x: number, y: number, z: number) { return ThermalSolver.tri(a, this.PX, this.PY, this.PZ, x + 0.5, y + 0.5, z + 0.5); }

  temperatureAt(x: number, y: number, z: number) { return this.sS(this.T, x, y, z); }
  co2At(x: number, y: number, z: number) { return this.sS(this.C, x, y, z); }
  speedAt(x: number, y: number, z: number) {
    const a = this.sU(this.u, x, y, z), b = this.sV(this.v, x, y, z), c = this.sW(this.w, x, y, z);
    return Math.sqrt(a * a + b * b + c * c);
  }

  private backtrace(x: number, y: number, z: number, vx: number, vy: number, vz: number, dt: number,
                    ua: Float32Array, va: Float32Array, wa: Float32Array, maxSub: number) {
    const sp = Math.max(Math.abs(vx), Math.abs(vy), Math.abs(vz));
    const n = Math.min(maxSub, Math.max(1, Math.ceil((sp * dt) / 1.5)));
    const h = dt / n;
    const NX = this.NX, NY = this.NY, NZ = this.NZ;
    for (let s = 0; s < n; s++) {
      if (s > 0) { vx = this.sU(ua, x, y, z); vy = this.sV(va, x, y, z); vz = this.sW(wa, x, y, z); }
      x -= h * vx; y -= h * vy; z -= h * vz;
      if (x < 0) x = 0; else if (x > NX) x = NX;
      if (y < 0) y = 0; else if (y > NY) y = NY;
      if (z < 0) z = 0; else if (z > NZ) z = NZ;
    }
    this.trace[0] = x; this.trace[1] = y; this.trace[2] = z;
  }

  // ------------------------------------------------------------------ boundaries

  private fanVel(code: number): number {
    const f = this.d.fans[code];
    return (this.fanSpeed[code] * f.flow) / f.faces;
  }

  private applyBC() {
    const { NX, NY, NZ, d, ct } = this;
    const { u, v, w } = this;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++) {
        const b0 = d.bx0[j + NY * k], b1 = d.bx1[j + NY * k];
        const a = this.ui(0, j, k), b = this.ui(NX, j, k);
        if (b0 === WALL) u[a] = 0;
        else if (b0 === OPEN) u[a] = u[a + 1];
        else u[a] = (d.fans[b0].kind === "exhaust" ? -1 : 1) * this.fanVel(b0);
        if (b1 === WALL) u[b] = 0;
        else if (b1 === OPEN) u[b] = u[b - 1];
        else u[b] = (d.fans[b1].kind === "exhaust" ? 1 : -1) * this.fanVel(b1);
      }
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const b0 = d.bz0[i + NX * j], b1 = d.bz1[i + NX * j];
        const a = this.wi(i, j, 0), b = this.wi(i, j, NZ);
        const stride = NX * NY;
        if (b0 === WALL) w[a] = 0;
        else if (b0 === OPEN) w[a] = w[a + stride];
        else w[a] = (d.fans[b0].kind === "exhaust" ? -1 : 1) * this.fanVel(b0);
        if (b1 === WALL) w[b] = 0;
        else if (b1 === OPEN) w[b] = w[b - stride];
        else w[b] = (d.fans[b1].kind === "exhaust" ? 1 : -1) * this.fanVel(b1);
      }
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        v[this.vi(i, 0, k)] = 0;
        const r = d.broof[i + NX * k];
        const top = this.vi(i, NY, k);
        if (r === WALL) v[top] = 0;
        else if (r === OPEN) v[top] = v[this.vi(i, NY - 1, k)];
        else v[top] = (d.fans[r].kind === "exhaust" ? 1 : -1) * this.fanVel(r);
      }
    // Faces touching solid cells (and SPACE–SPACE faces) carry no flow.
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          const t = ct[c];
          if (t === AIR) continue;
          if (t === SOLID) {
            u[this.ui(i, j, k)] = 0; u[this.ui(i + 1, j, k)] = 0;
            v[this.vi(i, j, k)] = 0; v[this.vi(i, j + 1, k)] = 0;
            w[this.wi(i, j, k)] = 0; w[this.wi(i, j, k + 1)] = 0;
          } else {
            if (i === 0 || ct[c - 1] === SPACE) u[this.ui(i, j, k)] = 0;
            if (i === NX - 1 || ct[c + 1] === SPACE) u[this.ui(i + 1, j, k)] = 0;
            if (j === 0 || ct[c - NX] === SPACE) v[this.vi(i, j, k)] = 0;
            if (j === NY - 1 || ct[c + NX] === SPACE) v[this.vi(i, j + 1, k)] = 0;
            if (k === 0 || ct[c - NX * NY] === SPACE) w[this.wi(i, j, k)] = 0;
            if (k === NZ - 1 || ct[c + NX * NY] === SPACE) w[this.wi(i, j, k + 1)] = 0;
          }
        }
    // Face fans in walls (applied last: they sit on solid faces by construction).
    for (const f of d.faceFans ?? []) {
      const vel = this.fanVel(f.fan) * (d.fans[f.fan].kind === "exhaust" ? f.out : -f.out);
      const arr = f.axis === 0 ? u : f.axis === 1 ? v : w;
      arr[this.faceIndex(f.axis, f.i, f.j, f.k)] = vel;
    }
  }

  private fillGhosts(a: Float32Array, outdoor: number, isT: boolean) {
    const { NX, NY, NZ, PX, PY, PZ, d } = this;
    for (let k = 0; k < PZ; k++)
      for (let j = 0; j < PY; j++)
        for (let i = 0; i < PX; i++) {
          if (i > 0 && i < PX - 1 && j > 0 && j < PY - 1 && k > 0 && k < PZ - 1) continue;
          const ci = Math.min(NX, Math.max(1, i)), cj = Math.min(NY, Math.max(1, j)), ck = Math.min(NZ, Math.max(1, k));
          a[i + PX * (j + PY * k)] = a[ci + PX * (cj + PY * ck)];
        }
    const inflow = (code: number) => code === OPEN || (code >= 0 && d.fans[code].kind === "supply");
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++) {
        if (inflow(d.bx0[j + NY * k])) a[0 + PX * ((j + 1) + PY * (k + 1))] = outdoor;
        if (inflow(d.bx1[j + NY * k])) a[(NX + 1) + PX * ((j + 1) + PY * (k + 1))] = outdoor;
      }
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        if (inflow(d.bz0[i + NX * j])) a[(i + 1) + PX * ((j + 1) + PY * 0)] = outdoor;
        if (inflow(d.bz1[i + NX * j])) a[(i + 1) + PX * ((j + 1) + PY * (NZ + 1))] = outdoor;
      }
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++)
        if (inflow(d.broof[i + NX * k])) a[(i + 1) + PX * ((NY + 1) + PY * (k + 1))] = outdoor;
    this.fillSpaces(a, outdoor, isT);
  }

  /** SPACE cells hold fixed values (outdoor or neighbouring-room air); supply-fan wall cells hold outdoor air. */
  private fillSpaces(a: Float32Array, outdoor: number, isT: boolean) {
    const { NX, NY, NZ, ct } = this;
    const ex = this.d.spaceExcess;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (ct[c] !== SPACE) continue;
          a[this.pi(i, j, k)] = outdoor + (isT ? ex?.[c] ?? 0 : 0);
        }
    for (const p of this.supplyWalls) a[p] = outdoor;
  }

  // ------------------------------------------------------------------ steps

  private advectVelocity(dt: number) {
    const { NX, NY, NZ } = this;
    this.u0.set(this.u); this.v0.set(this.v); this.w0.set(this.w);
    const { u0, v0, w0 } = this;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 1; i < NX; i++) {
          const c = this.c(i, j, k);
          if (this.blocked(c, c - 1)) continue;
          const x = i, y = j + 0.5, z = k + 0.5;
          const idx = this.ui(i, j, k);
          this.backtrace(x, y, z, u0[idx], this.sV(v0, x, y, z), this.sW(w0, x, y, z), dt, u0, v0, w0, 1);
          this.u[idx] = this.sU(u0, this.trace[0], this.trace[1], this.trace[2]);
        }
    for (let k = 0; k < NZ; k++)
      for (let j = 1; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (this.blocked(c, c - NX)) continue;
          const x = i + 0.5, y = j, z = k + 0.5;
          const idx = this.vi(i, j, k);
          this.backtrace(x, y, z, this.sU(u0, x, y, z), v0[idx], this.sW(w0, x, y, z), dt, u0, v0, w0, 1);
          this.v[idx] = this.sV(v0, this.trace[0], this.trace[1], this.trace[2]);
        }
    for (let k = 1; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (this.blocked(c, c - NX * NY)) continue;
          const x = i + 0.5, y = j + 0.5, z = k;
          const idx = this.wi(i, j, k);
          this.backtrace(x, y, z, this.sU(u0, x, y, z), this.sV(v0, x, y, z), w0[idx], dt, u0, v0, w0, 1);
          this.w[idx] = this.sW(w0, this.trace[0], this.trace[1], this.trace[2]);
        }
  }

  private buoyancyAndDrag(dt: number) {
    const { NX, NY, NZ, PX, PY, T, ct } = this;
    const gb = G / (this.tOut + 273.15);
    for (let k = 0; k < NZ; k++)
      for (let j = 1; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (ct[c] !== AIR && ct[c - NX] !== AIR) continue;
          const below = T[(i + 1) + PX * (j + PY * (k + 1))];
          const above = T[(i + 1) + PX * ((j + 1) + PY * (k + 1))];
          this.v[this.vi(i, j, k)] += dt * gb * (0.5 * (below + above) - this.tOut);
        }
    const f = 1 / (1 + dt * this.p.drag);
    for (let n = 0; n < this.u.length; n++) this.u[n] *= f;
    for (let n = 0; n < this.v.length; n++) this.v[n] *= f;
    for (let n = 0; n < this.w.length; n++) this.w[n] *= f;
  }

  private project() {
    const { NX, NY, NZ, d, phi, div, nbMask, nbDiag, ct } = this;
    const { u, v, w } = this;
    const sy = NX, sz = NX * NY;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = i + NX * (j + NY * k);
          if (ct[c] !== AIR) { div[c] = 0; phi[c] = 0; continue; }
          div[c] = (u[this.ui(i + 1, j, k)] - u[this.ui(i, j, k)])
                 + (v[this.vi(i, j + 1, k)] - v[this.vi(i, j, k)])
                 + (w[this.wi(i, j, k + 1)] - w[this.wi(i, j, k)]);
        }
    const om = this.p.omega;
    const n = NX * NY * NZ;
    for (let it = 0; it < this.p.sorIters; it++) {
      for (let c = 0; c < n; c++) {
        const dg = nbDiag[c];
        if (dg === 0) continue;
        const m = nbMask[c];
        let s = 0;
        if (m & 1) s += phi[c - 1];
        if (m & 2) s += phi[c + 1];
        if (m & 4) s += phi[c - sy];
        if (m & 8) s += phi[c + sy];
        if (m & 16) s += phi[c - sz];
        if (m & 32) s += phi[c + sz];
        phi[c] += om * ((s - div[c]) / dg - phi[c]);
      }
    }
    // Correct face velocities (SPACE cells have phi = 0, i.e. connected-space pressure).
    const fixed = new Set<number>();
    for (const f of d.faceFans ?? []) fixed.add(f.axis * 1e8 + this.faceIndex(f.axis, f.i, f.j, f.k));
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++) {
        for (let i = 1; i < NX; i++) {
          const c = this.c(i, j, k);
          if (this.blocked(c, c - 1) || (ct[c] !== AIR && ct[c - 1] !== AIR)) continue;
          const fi = this.ui(i, j, k);
          if (fixed.size && fixed.has(fi)) continue;
          u[fi] -= phi[c] - phi[c - 1];
        }
        if (d.bx0[j + NY * k] === OPEN && ct[this.c(0, j, k)] === AIR) u[this.ui(0, j, k)] -= phi[this.c(0, j, k)];
        if (d.bx1[j + NY * k] === OPEN && ct[this.c(NX - 1, j, k)] === AIR) u[this.ui(NX, j, k)] += phi[this.c(NX - 1, j, k)];
      }
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        for (let j = 1; j < NY; j++) {
          const c = this.c(i, j, k);
          if (this.blocked(c, c - sy) || (ct[c] !== AIR && ct[c - sy] !== AIR)) continue;
          const fi = this.vi(i, j, k);
          if (fixed.size && fixed.has(1e8 + fi)) continue;
          v[fi] -= phi[c] - phi[c - sy];
        }
        if (d.broof[i + NX * k] === OPEN && ct[this.c(i, NY - 1, k)] === AIR) v[this.vi(i, NY, k)] += phi[this.c(i, NY - 1, k)];
      }
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        for (let k = 1; k < NZ; k++) {
          const c = this.c(i, j, k);
          if (this.blocked(c, c - sz) || (ct[c] !== AIR && ct[c - sz] !== AIR)) continue;
          const fi = this.wi(i, j, k);
          if (fixed.size && fixed.has(2e8 + fi)) continue;
          w[fi] -= phi[c] - phi[c - sz];
        }
        if (d.bz0[i + NX * j] === OPEN && ct[this.c(i, j, 0)] === AIR) w[this.wi(i, j, 0)] -= phi[this.c(i, j, 0)];
        if (d.bz1[i + NX * j] === OPEN && ct[this.c(i, j, NZ - 1)] === AIR) w[this.wi(i, j, NZ)] += phi[this.c(i, j, NZ - 1)];
      }
  }

  private updateRates() {
    if (this.qRoof === this.roofWm2) return;
    this.qRoof = this.roofWm2;
    this.qRate.set(this.qBase);
    if (this.roofWm2 <= 0) return;
    const { NX, NY } = this;
    const share = this.d.roofToFloor;
    const top = (this.roofWm2 * (1 - share)) / RHO_CP, floor = (this.roofWm2 * share) / RHO_CP;
    for (let col = 0; col < this.topCell.length; col++) {
      const c = this.topCell[col];
      if (c < 0) continue;
      const i = c % NX, j = Math.floor(c / NX) % NY, k = Math.floor(c / (NX * NY));
      this.qRate[this.pi(i, j, k)] += top;
      if (this.ct[this.c(i, 0, k)] === AIR) this.qRate[this.pi(i, 0, k)] += floor;
    }
  }

  private excessHeat(): number {
    const { NX, NY, NZ, ct } = this;
    let h = 0;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          if (ct[this.c(i, j, k)] !== AIR) continue;
          h += this.T[this.pi(i, j, k)] - this.tOut;
        }
    return h * RHO_CP;
  }

  private conserve(target: number) {
    const actual = this.excessHeat();
    if (actual <= 1 || target <= 1) { this.correction = 1; return; }
    const f = Math.min(1.25, Math.max(0.8, target / actual));
    this.correction = f;
    const { NX, NY, NZ, tOut, ct } = this;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          if (ct[this.c(i, j, k)] !== AIR) continue;
          const p = this.pi(i, j, k);
          this.T[p] = tOut + (this.T[p] - tOut) * f;
        }
  }

  private advectScalars(dt: number) {
    const { NX, NY, NZ, u, v, w, ct } = this;
    this.T0.set(this.T); this.C0.set(this.C);
    this.fillGhosts(this.T0, this.tOut, true);
    this.fillGhosts(this.C0, this.cOut, false);
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          if (ct[this.c(i, j, k)] !== AIR) continue;
          const vx = 0.5 * (u[this.ui(i, j, k)] + u[this.ui(i + 1, j, k)]);
          const vy = 0.5 * (v[this.vi(i, j, k)] + v[this.vi(i, j + 1, k)]);
          const vz = 0.5 * (w[this.wi(i, j, k)] + w[this.wi(i, j, k + 1)]);
          this.backtrace(i + 0.5, j + 0.5, k + 0.5, vx, vy, vz, dt, u, v, w, 3);
          const p = this.pi(i, j, k);
          const bx = this.trace[0], by = this.trace[1], bz = this.trace[2];
          this.T[p] = this.sS(this.T0, bx, by, bz) + 0.5 * dt * (this.qRate[p] + this.sS(this.qRate, bx, by, bz));
          this.C[p] = this.sS(this.C0, bx, by, bz) + 0.5 * dt * (this.cRate[p] + this.sS(this.cRate, bx, by, bz));
        }
  }

  private diffuseAndFill(dt: number) {
    const { NX, NY, NZ, PX, PY, ct } = this;
    const subs = Math.max(1, Math.ceil((this.p.diffusivity * dt) / 0.15));
    const a = (this.p.diffusivity * dt) / subs;
    const sy = PX, sz = PX * PY;
    for (let sub = 0; sub < subs && a > 0; sub++) {
      this.T0.set(this.T);
      const T0 = this.T0;
      for (let k = 0; k < NZ; k++)
        for (let j = 0; j < NY; j++)
          for (let i = 0; i < NX; i++) {
            const c = this.c(i, j, k);
            if (ct[c] !== AIR) continue;
            const m = this.nbMask[c];
            const p = this.pi(i, j, k);
            const t = T0[p];
            let s = 0;
            if (m & 1) s += T0[p - 1] - t;
            if (m & 2) s += T0[p + 1] - t;
            if (m & 4) s += T0[p - sy] - t;
            if (m & 8) s += T0[p + sy] - t;
            if (m & 16) s += T0[p - sz] - t;
            if (m & 32) s += T0[p + sz] - t;
            this.T[p] = t + a * s;
          }
    }
    // Solid cells take the mean of their air neighbours (keeps interpolation sane near walls).
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          if (ct[c] !== SOLID) continue;
          const p = this.pi(i, j, k);
          let s = 0, n = 0;
          if (i > 0 && ct[c - 1] === AIR) { s += this.T[p - 1]; n++; }
          if (i < NX - 1 && ct[c + 1] === AIR) { s += this.T[p + 1]; n++; }
          if (j > 0 && ct[c - NX] === AIR) { s += this.T[p - sy]; n++; }
          if (j < NY - 1 && ct[c + NX] === AIR) { s += this.T[p + sy]; n++; }
          if (k > 0 && ct[c - NX * NY] === AIR) { s += this.T[p - sz]; n++; }
          if (k < NZ - 1 && ct[c + NX * NY] === AIR) { s += this.T[p + sz]; n++; }
          if (n) this.T[p] = s / n;
        }
    this.fillSpaces(this.T, this.tOut, true);
    this.fillSpaces(this.C, this.cOut, false);
  }

  /** Volumetric outflow and the heat (above outdoor) carried across every open face, fan and doorway. */
  private measureOutflow() {
    const { NX, NY, NZ, d, u, v, w, T, tOut } = this;
    let out = 0, heat = 0;
    const add = (q: number, cellT: number) => { if (q > 0) { out += q; heat += q * (cellT - tOut); } };
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++) {
        if (d.bx0[j + NY * k] !== WALL) add(-u[this.ui(0, j, k)], T[this.pi(0, j, k)]);
        if (d.bx1[j + NY * k] !== WALL) add(u[this.ui(NX, j, k)], T[this.pi(NX - 1, j, k)]);
      }
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        if (d.bz0[i + NX * j] !== WALL) add(-w[this.wi(i, j, 0)], T[this.pi(i, j, 0)]);
        if (d.bz1[i + NX * j] !== WALL) add(w[this.wi(i, j, NZ)], T[this.pi(i, j, NZ - 1)]);
      }
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++)
        if (d.broof[i + NX * k] !== WALL) add(v[this.vi(i, NY, k)], T[this.pi(i, NY - 1, k)]);
    // Doorways to connected spaces: outflow removes (T − Tout), inflow brings the space's excess.
    const ex = this.exch;
    for (let q = 0; q < this.nExch; q++) {
      const o = 5 * q;
      const arr = ex[o] === 0 ? u : ex[o] === 1 ? v : w;
      const flux = arr[ex[o + 1]] * ex[o + 3];
      if (flux > 0) { out += flux; heat += flux * (T[ex[o + 2]] - tOut); }
      else heat += flux * ex[o + 4];
    }
    for (const f of d.faceFans ?? []) {
      if (d.fans[f.fan].kind !== "exhaust") continue;
      const q = this.fanVel(f.fan);
      const [ai, aj, ak] = this.airCellOf(f);
      out += q; heat += q * (T[this.pi(ai, aj, ak)] - tOut);
    }
    this.outflow = out;
    this.outHeat = heat * RHO_CP;
  }

  step(dt: number) {
    this.advectVelocity(dt);
    this.buoyancyAndDrag(dt);
    this.applyBC();
    this.project();
    this.applyBC();
    this.measureOutflow();
    this.measureEnvelope();
    const h0 = this.excessHeat();
    this.heatIn = this.sourceTotal + this.roofWm2 * this.roofColumns;
    this.updateRates();
    this.advectScalars(dt);
    this.diffuseAndFill(dt);
    this.applyEnvelope(dt);
    this.conserve(h0 + dt * (this.heatIn - this.outHeat - this.envLoss));
  }

  snapshot(): { T: Float32Array; U: Float32Array; V: Float32Array; W: Float32Array } {
    const { NX, NY, NZ } = this;
    const n = NX * NY * NZ;
    const T = new Float32Array(n), U = new Float32Array(n), V = new Float32Array(n), W = new Float32Array(n);
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const c = this.c(i, j, k);
          T[c] = this.T[this.pi(i, j, k)];
          U[c] = 0.5 * (this.u[this.ui(i, j, k)] + this.u[this.ui(i + 1, j, k)]);
          V[c] = 0.5 * (this.v[this.vi(i, j, k)] + this.v[this.vi(i, j + 1, k)]);
          W[c] = 0.5 * (this.w[this.wi(i, j, k)] + this.w[this.wi(i, j, k + 1)]);
        }
    return { T, U, V, W };
  }
}
