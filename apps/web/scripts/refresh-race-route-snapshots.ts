/**
 * Push current catalog display geometry into frozen weekly_event_venues + weekly_race_routes
 * for every Eastern week that has not ended yet.
 *
 *   cd apps/web && pnpm dlx tsx scripts/refresh-race-route-snapshots.ts
 *   cd apps/web && pnpm dlx tsx scripts/refresh-race-route-snapshots.ts --wave-start 2025-12-15T05:00:00.000Z
 *
 * Requires: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Requires migration: 20261222160000_competition_route_display_geometry.sql
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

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

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
}

const waveStart = arg("--wave-start");
const actorId = process.env.ADMIN_REFRESH_ACTOR_ID ?? "00000000-0000-0000-0000-000000000001";

const db = createClient(url, serviceKey, { auth: { persistSession: false } });

async function main() {
  const { data, error } = await db.rpc("admin_refresh_frozen_route_snapshots", {
    p_actor_id: actorId,
    p_period_start: null,
    p_wave_start: waveStart ?? null,
  });
  if (error) throw error;
  console.log(JSON.stringify(data, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});