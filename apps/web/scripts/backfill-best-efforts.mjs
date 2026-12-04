import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    apply: { type: "boolean" },
    user: { type: "string" },
    strava: { type: "boolean" },
    "max-strava": { type: "string" },
    "delay-ms": { type: "string" },
  },
});

const jiti = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
});

const { webEnv } = await jiti.import("../src/lib/env.ts");
const { getServerFitnessProvider } = await jiti.import("../src/lib/fitness.ts");
const { serviceDb } = await jiti.import("../src/lib/fitness-store.ts");
const { backfillActivityBestEfforts } = await jiti.import(
  "../src/lib/backfill-best-efforts.ts",
);

const db = serviceDb();
if (!db) {
  throw new Error(
    "Configure NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.",
  );
}

const maxStrava = values["max-strava"] ? Number(values["max-strava"]) : 50;
const delayMs = values["delay-ms"] ? Number(values["delay-ms"]) : 250;
if (!Number.isInteger(maxStrava) || maxStrava < 0) {
  throw new Error("--max-strava must be a non-negative integer.");
}
if (!Number.isInteger(delayMs) || delayMs < 0) {
  throw new Error("--delay-ms must be a non-negative integer.");
}

const strava = values.strava ? getServerFitnessProvider("strava") : null;
console.log(
  JSON.stringify({
    mode: values.apply ? "apply" : "dry-run",
    project: new URL(webEnv.supabaseUrl).host,
    userId: values.user ?? null,
    includeStrava: Boolean(values.strava),
    maxStrava,
    delayMs,
  }),
);

const summary = await backfillActivityBestEfforts({
  db,
  apply: Boolean(values.apply),
  userId: values.user,
  includeStrava: Boolean(values.strava),
  maxStrava,
  delayMs,
  fetchStravaRoute: strava
    ? (userId, externalId, sport, officialDistanceM) =>
        strava.routeForActivity(userId, externalId, sport, officialDistanceM)
    : undefined,
});

console.log(JSON.stringify({ summary }));
if (summary.failed > 0 || summary.rateLimited) {
  process.exitCode = 1;
}
