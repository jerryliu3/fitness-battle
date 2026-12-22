/**
 * Build event-route catalog JSON from route-library audit staging GPX files.
 *
 * Usage: node packages/rankings/scripts/build-event-route-catalog.mjs
 *        [--out packages/shared/fixtures/event-race-route-catalog.json]
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const STAGING_DIR = path.join(repoRoot, "packages/rankings/fixtures/route-library-staging");
const REPORT_PATH = path.join(STAGING_DIR, "audit-report.json");

const MAX_COORDS = 2000;
const DECIMATE_TARGET = 1200;

function decimate(coords, maxPoints = DECIMATE_TARGET) {
  if (coords.length <= maxPoints) return coords;
  const out = [coords[0]];
  const step = (coords.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) out.push(coords[Math.round(i * step)]);
  out.push(coords[coords.length - 1]);
  return out;
}

function parseGpx(xml) {
  const trkptRe =
    /<trkpt\s+lat="([^"]+)"\s+lon="([^"]+)"[^>]*>([\s\S]*?)<\/trkpt>|<trkpt\s+lon="([^"]+)"\s+lat="([^"]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi;
  const points = [];
  let m;
  while ((m = trkptRe.exec(xml)) !== null) {
    const lat = Number(m[1] ?? m[5]);
    const lon = Number(m[2] ?? m[4]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    points.push([lon, lat]);
  }
  if (points.length === 0) {
    const rteptRe = /<rtept\s+lat="([^"]+)"\s+lon="([^"]+)"/gi;
    while ((m = rteptRe.exec(xml)) !== null) {
      points.push([Number(m[2]), Number(m[1])]);
    }
  }
  return points;
}

function normalizeCourse(name, input) {
  const coordinates = [];
  for (const coordinate of input) {
    if (
      !Array.isArray(coordinate) ||
      coordinate.length < 2 ||
      !Number.isFinite(coordinate[0]) ||
      !Number.isFinite(coordinate[1]) ||
      Math.abs(coordinate[0]) > 180 ||
      Math.abs(coordinate[1]) > 85
    ) {
      throw new Error(`${name}: invalid coordinate`);
    }
    const previous = coordinates.at(-1);
    if (previous && previous[0] === coordinate[0] && previous[1] === coordinate[1]) continue;
    coordinates.push([coordinate[0], coordinate[1]]);
  }
  if (coordinates.length < 2) throw new Error(`${name}: needs at least two points`);
  const sampled = decimate(coordinates);
  if (sampled.length > MAX_COORDS) throw new Error(`${name}: too many points after decimation (${sampled.length})`);
  return sampled;
}

function routeId(entry) {
  const sport = entry.category === "cycling" ? "cycling" : "running";
  return `event-${sport}-${entry.id}`.slice(0, 80);
}

function locationLabel(entry) {
  const city = entry.city?.trim();
  const country = entry.country?.trim();
  if (city && country) return `${city}, ${country}`;
  return city || country || "";
}

function loadEntries(report) {
  return [...(report.remainingRunning ?? []), ...(report.remainingCycling ?? [])];
}

const outArg = process.argv.indexOf("--out");
const outPath =
  outArg >= 0 ? path.resolve(process.argv[outArg + 1]) : path.join(repoRoot, "packages/shared/fixtures/event-race-route-catalog.json");

if (!fs.existsSync(REPORT_PATH)) {
  throw new Error(`Missing audit report at ${REPORT_PATH}. Run audit-route-library.mjs first.`);
}
const report = JSON.parse(fs.readFileSync(REPORT_PATH, "utf8"));
const entries = loadEntries(report);
const failed = [];
const routes = [];

for (const entry of entries) {
  const gpxPath = path.join(STAGING_DIR, `${entry.id}.gpx`);
  if (!fs.existsSync(gpxPath)) {
    failed.push({ id: entry.id, reason: "missing_gpx" });
    continue;
  }
  try {
    const raw = parseGpx(fs.readFileSync(gpxPath, "utf8"));
    const coordinates = normalizeCourse(entry.name, raw);
    const sport = entry.category === "cycling" ? "cycling" : "running";
    routes.push({
      id: routeId(entry),
      name: entry.name,
      location: locationLabel(entry),
      competeSport: sport,
      coordinates,
      isActive: true,
      auditId: entry.id,
      sourceUrl: entry.sourceUrl ?? null,
      distanceKm: entry.distanceKm ?? null,
    });
  } catch (error) {
    failed.push({ id: entry.id, reason: error instanceof Error ? error.message : String(error) });
  }
}

routes.sort((a, b) => a.id.localeCompare(b.id));

const payload = {
  generatedAt: new Date().toISOString(),
  auditGeneratedAt: report.generatedAt ?? null,
  routeCount: routes.length,
  failed,
  routes,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`);
console.log(`Wrote ${routes.length} routes to ${outPath}`);
if (failed.length) console.warn(`Skipped ${failed.length}:`, failed);

const marathonPath = path.join(repoRoot, "packages/shared/fixtures/marathon-race-routes.json");
const pinPath = path.join(repoRoot, "packages/shared/fixtures/weekly-race-route-pins.json");
const marathonRoutes = JSON.parse(fs.readFileSync(marathonPath, "utf8")).routes ?? [];
const pinManifest = [
  ...marathonRoutes.map((route) => ({
    id: route.id,
    name: route.name,
    location: route.location,
    competeSport: "running",
    coordinate: route.coordinates[0],
  })),
  ...routes.map((route) => ({
    id: route.id,
    name: route.name,
    location: route.location,
    competeSport: route.competeSport,
    coordinate: route.coordinates[0],
  })),
].sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(
  pinPath,
  `${JSON.stringify({ generatedAt: new Date().toISOString(), pinCount: pinManifest.length, pins: pinManifest }, null, 2)}\n`,
);
console.log(`Wrote ${pinManifest.length} pins to ${pinPath}`);