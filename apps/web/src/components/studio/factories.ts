// The factories the guided app can open. Specs are built lazily (plan conversion takes ~20 ms).
import { buildZoneSpec } from "@/lib/thermal/fromScene";
import { PILOT_ZONE } from "@/lib/thermal/pilot";
import { PLANT_SCENE } from "@/lib/thermal/plantScene";
import type { ShedSpec } from "@/lib/thermal/types";
import { WEATHER_DAYS } from "@/lib/thermal/weather";

export const DAY = WEATHER_DAYS[0]; // Coimbatore · 2 May 2024 · hot and humid (ERA5)
const weather = { label: DAY.label, T: DAY.T, SW: DAY.SW, wGkg: DAY.wGkg };

export interface Factory {
  id: string;
  name: string;
  kicker: string;
  blurb: string;
  thumb: string;
  engineerHref: string;
  build: () => ShedSpec;
}

export const FACTORIES: Factory[] = [
  {
    id: "foundry",
    name: "Foundry melt & pour bay",
    kicker: "Demo foundry · 48 × 24 m",
    blurb: "Two induction furnaces, pouring, a mould line, fettling and shot blast. Four wall fans that run flat-out all day.",
    thumb: "/app/foundry.jpg",
    engineerHref: "/thermal",
    build: () => ({
      ...PILOT_ZONE,
      climate: { ...PILOT_ZONE.climate, tMin: DAY.tMin, tMax: DAY.tMax, wGkg: DAY.wGkg, hourly: weather },
    }),
  },
  {
    id: "plant",
    name: "Production hall from your drawing",
    kicker: "Traced plant · 27 × 67 m",
    blurb: "Two conveyor lines with process ovens, curing tunnels and heat-shrink tunnels. No mechanical ventilation on the drawing.",
    thumb: "/app/plant.jpg",
    engineerHref: "/simulate",
    build: () => buildZoneSpec(PLANT_SCENE, "p-prod", { weather }),
  },
];

export const weatherFor = () => weather;
