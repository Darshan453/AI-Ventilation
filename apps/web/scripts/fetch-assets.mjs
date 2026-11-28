// One-off: download the CC0 assets used by the realistic plant view from Poly Haven (polyhaven.com,
// all CC0 / public domain) into public/assets/ph/. Re-running skips files that already exist.
// Usage: node scripts/fetch-assets.mjs
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const OUT = "public/assets/ph";
const UA = { "User-Agent": "VentTwin-asset-fetch" };

const MODELS = [
  "steel_frame_shelves_01", "wooden_crate_01", "cardboard_box_01", "barrel_03", "propane_tank",
  "power_box_01", "utility_box_01", "exterior_aircon_unit", "rollershutter_door", "korean_fire_extinguisher_01",
  "tool_cart", "hanging_industrial_lamp", "overhead_crane", "security_light", "old_military_compressor",
];
// texture id → maps to fetch (1k jpg)
const TEXTURES = {
  hangar_concrete_floor: ["Diffuse", "nor_gl", "Rough"],
  box_profile_metal_sheet: ["Diffuse", "nor_gl", "Rough"],
  corrugated_iron: ["Diffuse", "nor_gl", "Rough"],
  asphalt_02: ["Diffuse", "nor_gl", "Rough"],
  white_plaster_rough_01: ["Diffuse", "nor_gl", "Rough"],
  grass_ground: ["Diffuse", "nor_gl"],
};
const HDRI = "kloofendal_48d_partly_cloudy_puresky";

async function get(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
}
async function save(url, path) {
  if (existsSync(path)) return 0;
  mkdirSync(dirname(path), { recursive: true });
  const buf = Buffer.from(await (await get(url)).arrayBuffer());
  writeFileSync(path, buf);
  return buf.length;
}

let total = 0;
const credits = [];
for (const id of MODELS) {
  const f = await (await get(`https://api.polyhaven.com/files/${id}`)).json();
  const g = f.gltf?.["1k"]?.gltf;
  if (!g) { console.log("skip (no 1k gltf):", id); continue; }
  total += await save(g.url, join(OUT, "models", id, `${id}.gltf`));
  for (const [rel, inc] of Object.entries(g.include ?? {})) total += await save(inc.url, join(OUT, "models", id, rel));
  credits.push({ id, type: "model", url: `https://polyhaven.com/a/${id}`, license: "CC0" });
  console.log("model", id, (total / 1e6).toFixed(1), "MB so far");
}
for (const [id, maps] of Object.entries(TEXTURES)) {
  const f = await (await get(`https://api.polyhaven.com/files/${id}`)).json();
  for (const m of maps) {
    const u = f[m]?.["1k"]?.jpg?.url;
    if (!u) { console.log("skip map", id, m); continue; }
    total += await save(u, join(OUT, "textures", id, `${m.toLowerCase()}.jpg`));
  }
  credits.push({ id, type: "texture", url: `https://polyhaven.com/a/${id}`, license: "CC0" });
  console.log("texture", id);
}
{
  const f = await (await get(`https://api.polyhaven.com/files/${HDRI}`)).json();
  const u = f.hdri?.["1k"]?.hdr?.url;
  total += await save(u, join(OUT, "hdri", `${HDRI}_1k.hdr`));
  credits.push({ id: HDRI, type: "hdri", url: `https://polyhaven.com/a/${HDRI}`, license: "CC0" });
}
writeFileSync(join(OUT, "credits.json"), JSON.stringify({ source: "Poly Haven (polyhaven.com) — all assets CC0", assets: credits }, null, 2));
console.log("done", (total / 1e6).toFixed(1), "MB downloaded");
