/**
 * Snap catalog race_routes to roads via Geoapify (non-destructive; raw coordinates unchanged).
 *
 * Usage (from repo root, with apps/web/.env.local loaded):
 *   cd apps/web && pnpm exec tsx scripts/match-race-routes.ts --id central-park-loop
 *   cd apps/web && pnpm exec tsx scripts/match-race-routes.ts --id a,b,c --mode walk
 *   cd apps/web && pnpm exec tsx scripts/match-race-routes.ts --active --mode hike
 *   cd apps/web && pnpm exec tsx scripts/match-race-routes.ts --catalog --mode walk
 *
 * Requires: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEOAPIFY_API_KEY
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import type { MapMatchMode } from "@fitness-battle/shared";
import { matchRaceRouteCatalogEntries } from "../src/lib/map-matching/match-race-route-core";

function loadEnvLocal() {
  const path = resolve(dirname(fileURLToPath(import.meta.url)), "../.env.local");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function arg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const MODES = new Set<MapMatchMode>(["walk", "hike", "bicycle", "road_bike", "drive"]);

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const geoapifyApiKey = process.env.GEOAPIFY_API_KEY;
if (!url || !serviceKey || !geoapifyApiKey) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and GEOAPIFY_API_KEY.");
}

const idArg = arg("--id");
const catalogAll = process.argv.includes("--catalog");
const activeOnly = process.argv.includes("--active");
const modeArg = arg("--mode");
const mode = modeArg && MODES.has(modeArg as MapMatchMode) ? modeArg as MapMatchMode : "walk";

if (!idArg && !activeOnly && !catalogAll) {
  console.error("Pass --id <route-id>, comma-separated ids, --active (rotation), or --catalog (every race_routes row).");
  process.exit(1);
}
if (activeOnly && catalogAll) {
  console.error("Use only one of --active or --catalog.");
  process.exit(1);
}

const routeIds = idArg?.split(",").map((id) => id.trim()).filter(Boolean);

const db = createClient(url, serviceKey, { auth: { persistSession: false } });

async function main(geoapifyKey: string) {
  const reports = await matchRaceRouteCatalogEntries(db, {
    routeIds,
    activeOnly: catalogAll ? false : activeOnly,
    mode,
    geoapifyApiKey: geoapifyKey,
  });
  for (const row of reports) {
    console.log(`${row.routeId}\t${row.status}${row.error ? `\t${row.error}` : ""}`);
  }
  const failed = reports.filter((row) => row.status === "failed").length;
  process.exit(failed > 0 ? 1 : 0);
}

main(geoapifyApiKey).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});