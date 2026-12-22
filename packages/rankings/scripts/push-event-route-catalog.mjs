/**
 * Upsert event-race-route catalog rows into public.race_routes (active, raw geometry).
 *
 * Prerequisites:
 * - Apply migration 20261222220000_race_route_compete_sport.sql
 * - node packages/rankings/scripts/build-event-route-catalog.mjs
 *
 * Usage: node packages/rankings/scripts/push-event-route-catalog.mjs
 *        [--catalog packages/shared/fixtures/event-race-route-catalog.json]
 *        [--dry-run]
 *        [--db-url postgresql://...]  (defaults to local Supabase when up, else RANKINGS_DATABASE_URL)
 *        [--rest]  (Supabase REST upsert; uses NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { loadRankingsRepoEnv, psqlFile, requireDatabaseUrl, resolvePsqlBin } from "./psql-util.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

function sqlEscapeLiteral(value) {
  return String(value).replace(/'/g, "''");
}

function buildUpsertSql(routes) {
  const chunks = ["begin;"];
  for (const route of routes) {
    const coordsJson = JSON.stringify(route.coordinates);
    const tag = `coords_${route.id.replace(/[^a-z0-9]/gi, "_")}`;
    chunks.push(`
insert into public.race_routes (
  id, name, location, coordinates, is_active, compete_sport,
  match_status, active_geometry_source
) values (
  '${sqlEscapeLiteral(route.id)}',
  '${sqlEscapeLiteral(route.name)}',
  '${sqlEscapeLiteral(route.location)}',
  $${tag}$${coordsJson}$${tag}$::jsonb,
  true,
  '${sqlEscapeLiteral(route.competeSport)}',
  'pending',
  'raw'
)
on conflict (id) do update set
  name = excluded.name,
  location = excluded.location,
  coordinates = excluded.coordinates,
  is_active = true,
  compete_sport = excluded.compete_sport,
  match_status = case
    when public.race_routes.coordinates is distinct from excluded.coordinates then 'pending'
    else public.race_routes.match_status
  end,
  matched_geometry = case
    when public.race_routes.coordinates is distinct from excluded.coordinates then null
    else public.race_routes.matched_geometry
  end,
  matched_distance_m = case
    when public.race_routes.coordinates is distinct from excluded.coordinates then null
    else public.race_routes.matched_distance_m
  end,
  match_provider = case
    when public.race_routes.coordinates is distinct from excluded.coordinates then null
    else public.race_routes.match_provider
  end,
  match_mode = case
    when public.race_routes.coordinates is distinct from excluded.coordinates then null
    else public.race_routes.match_mode
  end,
  match_metrics = case
    when public.race_routes.coordinates is distinct from excluded.coordinates then null
    else public.race_routes.match_metrics
  end,
  active_geometry_source = case
    when public.race_routes.coordinates is distinct from excluded.coordinates then 'raw'
    else public.race_routes.active_geometry_source
  end,
  matched_at = case
    when public.race_routes.coordinates is distinct from excluded.coordinates then null
    else public.race_routes.matched_at
  end,
  updated_at = now();
`);
  }
  chunks.push("commit;");
  return chunks.join("\n");
}

const catalogArg = process.argv.indexOf("--catalog");
const catalogPath =
  catalogArg >= 0
    ? path.resolve(process.argv[catalogArg + 1])
    : path.join(repoRoot, "packages/shared/fixtures/event-race-route-catalog.json");
const dryRun = process.argv.includes("--dry-run");
const restOnly = process.argv.includes("--rest");
const dbUrlArg = process.argv.indexOf("--db-url");

function localSupabaseDatabaseUrl() {
  const url = "postgresql://postgres:postgres@127.0.0.1:54622/postgres";
  try {
    const check = spawnSync(resolvePsqlBin(), ["-X", "-d", url, "-t", "-A", "-c", "select 1"], { encoding: "utf8" });
    return check.status === 0 ? url : null;
  } catch {
    return null;
  }
}

if (!fs.existsSync(catalogPath)) {
  throw new Error(`Missing catalog ${catalogPath}. Run build-event-route-catalog.mjs first.`);
}

const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
const routes = catalog.routes ?? [];
if (!routes.length) throw new Error("Catalog has no routes.");

const sql = buildUpsertSql(routes);
const tmpPath = path.join(os.tmpdir(), `event-race-route-catalog-${Date.now()}.sql`);
fs.writeFileSync(tmpPath, sql);

console.log(`Prepared upsert for ${routes.length} routes → ${tmpPath}`);
if (dryRun) {
  console.log("Dry run only; not executing against database.");
  process.exit(0);
}

async function upsertViaRest(routes) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.RANKINGS_SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new Error("Need NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY for REST upsert when psql is unavailable.");
  }
  const rows = routes.map((route) => ({
    id: route.id,
    name: route.name,
    location: route.location,
    coordinates: route.coordinates,
    is_active: true,
    compete_sport: route.competeSport,
    match_status: "pending",
    active_geometry_source: "raw",
  }));
  const batchSize = 20;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/race_routes?on_conflict=id`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(batch),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`REST upsert failed (${res.status}): ${text.slice(0, 500)}`);
    }
  }
}

function loadWebEnvLocal() {
  const envPath = path.join(repoRoot, "apps/web/.env.local");
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, "utf8").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadRankingsRepoEnv();
loadWebEnvLocal();
let pushed = false;
const psqlBin = resolvePsqlBin();
const psqlUsable =
  !restOnly &&
  (psqlBin !== "psql" || spawnSync("which", ["psql"], { encoding: "utf8" }).status === 0);
if (psqlUsable) {
  const dbUrl =
    dbUrlArg >= 0
      ? process.argv[dbUrlArg + 1]
      : localSupabaseDatabaseUrl() ?? requireDatabaseUrl();
  await psqlFile(dbUrl, tmpPath);
  pushed = true;
} else {
  console.warn("psql not found; using Supabase REST upsert.");
  await upsertViaRest(routes);
  pushed = true;
}
fs.unlinkSync(tmpPath);
if (pushed) {
  console.log("Upsert complete. Routes are active (raw geometry; map-match optional via match-race-routes.ts).");
}