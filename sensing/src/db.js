// PostgreSQL engine (PGlite — the Postgres build packaged as a library, so the
// MVP needs no server). Point `PILOT_DB=socket://...` at a real Postgres by
// swapping this module; the SQL below is plain Postgres.
import { PGlite } from "@electric-sql/pglite";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dataDir = fileURLToPath(new URL("../data/pg", import.meta.url));
mkdirSync(fileURLToPath(new URL("../data", import.meta.url)), { recursive: true });
export const db = new PGlite(dataDir);

await db.exec(`
  CREATE TABLE IF NOT EXISTS readings (
    id BIGSERIAL PRIMARY KEY,
    node_id TEXT NOT NULL,
    node_label TEXT NOT NULL,
    zone TEXT NOT NULL,
    role TEXT NOT NULL,
    height_m REAL NOT NULL,
    temp_c REAL NOT NULL,
    rh REAL NOT NULL,
    sim_day INTEGER NOT NULL,
    sim_min INTEGER NOT NULL,
    ts TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_readings_day ON readings (sim_day, sim_min);
  CREATE INDEX IF NOT EXISTS idx_readings_node ON readings (node_id, sim_day, sim_min);

  CREATE TABLE IF NOT EXISTS fan_samples (
    id BIGSERIAL PRIMARY KEY,
    sim_day INTEGER NOT NULL,
    sim_min INTEGER NOT NULL,
    on_state BOOLEAN NOT NULL,
    kw REAL NOT NULL,
    mean_v REAL NOT NULL,
    usable_points INTEGER NOT NULL DEFAULT 12,
    ts TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS fan_events (
    id BIGSERIAL PRIMARY KEY,
    sim_day INTEGER NOT NULL,
    sim_min INTEGER NOT NULL,
    action TEXT NOT NULL,
    reason TEXT NOT NULL,
    actor TEXT NOT NULL,
    ts TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  ALTER TABLE fan_samples ADD COLUMN IF NOT EXISTS usable_points INTEGER NOT NULL DEFAULT 12;
`);

export async function countReadings() {
  const r = await db.query("SELECT count(*)::int AS n FROM readings");
  return r.rows[0].n;
}

const READING_COLS = 10;

export async function insertReadings(rows) {
  for (let from = 0; from < rows.length; from += 400) {
    const chunk = rows.slice(from, from + 400);
    const values = [];
    const params = [];
    chunk.forEach((r, i) => {
      const o = i * READING_COLS;
      values.push(
        `($${o + 1},$${o + 2},$${o + 3},$${o + 4},$${o + 5},$${o + 6},$${o + 7},$${o + 8},$${o + 9},$${o + 10})`,
      );
      params.push(
        r.node_id,
        r.node_label,
        r.zone,
        r.role,
        r.height_m,
        r.temp_c,
        r.rh,
        r.sim_day,
        r.sim_min,
        r.ts ?? new Date().toISOString(),
      );
    });
    await db.query(
      `INSERT INTO readings (node_id, node_label, zone, role, height_m, temp_c, rh, sim_day, sim_min, ts)
       VALUES ${values.join(",")}`,
      params,
    );
  }
}

export async function insertFanSample(s) {
  await db.query(
    "INSERT INTO fan_samples (sim_day, sim_min, on_state, kw, mean_v, usable_points) VALUES ($1,$2,$3,$4,$5,$6)",
    [s.sim_day, s.sim_min, s.on, s.kw, s.mean_v, s.usable_points ?? 12],
  );
}

export async function insertFanEvent(e) {
  await db.query(
    "INSERT INTO fan_events (sim_day, sim_min, action, reason, actor) VALUES ($1,$2,$3,$4,$5)",
    [e.sim_day, e.sim_min, e.action, e.reason, e.actor],
  );
}

export async function loadReadings(fromDay, toDay = 9999) {
  const r = await db.query(
    `SELECT node_id, role, temp_c, sim_day, sim_min
       FROM readings WHERE sim_day >= $1 AND sim_day < $2
      ORDER BY sim_day, sim_min, node_id`,
    [fromDay, toDay],
  );
  return r.rows;
}

export async function latestReadings() {
  const r = await db.query(
    `SELECT DISTINCT ON (node_id) node_id, temp_c, rh, sim_day, sim_min
       FROM readings
      WHERE sim_day >= (SELECT max(sim_day) FROM readings) - 1
      ORDER BY node_id, sim_day DESC, sim_min DESC`,
  );
  return r.rows;
}

export async function loadFanSamples(fromDay, toDay = 9999) {
  const r = await db.query(
    "SELECT sim_day, sim_min, on_state, kw, mean_v, usable_points FROM fan_samples WHERE sim_day >= $1 AND sim_day < $2 ORDER BY sim_day, sim_min",
    [fromDay, toDay],
  );
  return r.rows;
}

export async function lastClock() {
  const r = await db.query(
    "SELECT sim_day, sim_min FROM readings ORDER BY sim_day DESC, sim_min DESC LIMIT 1",
  );
  return r.rows[0] ?? null;
}

export async function recentFanEvents(limit = 8) {
  const r = await db.query(
    "SELECT sim_day, sim_min, action, reason, actor FROM fan_events ORDER BY id DESC LIMIT $1",
    [limit],
  );
  return r.rows;
}

export async function resetAll() {
  await db.exec("TRUNCATE readings, fan_samples, fan_events RESTART IDENTITY");
}