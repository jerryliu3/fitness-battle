/**
 * Download GPX for candidate event library routes, score fidelity, apply filters.
 * Usage: node packages/rankings/scripts/audit-route-library.mjs
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const OUT_DIR = path.join(repoRoot, "packages/rankings/fixtures/route-library-staging");
const REPORT_PATH = path.join(OUT_DIR, "audit-report.json");

const MC = (slug) => `https://www.marathoncourse.com/marathons/${slug}.gpx`;
const MR = (slug) => `https://marathonroutes.com/gpx/${slug}_2025.gpx`;
const CS = (slug, year = "2026") => `https://cdn.cyclingstage.com/images/${slug}/${year}/route.gpx`;
const GAR = (path) => `https://www.goandrace.com/gpx/${path}`;

/** Cities already in bundled marathon catalog / fixture. */
const EXCLUDED_CITY_KEYS = new Set([
  "boston",
  "chicago",
  "new york",
  "nyc",
  "san francisco",
  "toronto",
]);

/** @type {Array<{ id: string; category: "running"|"cycling"; name: string; city: string; country: string; urls: string[]; imDiscover?: string }>} */
const CANDIDATES = [
  // —— Mega marathons ——
  { id: "nyc-marathon", category: "running", name: "NYC Marathon", city: "New York", country: "USA", urls: [MC("newyork")] },
  { id: "london-marathon", category: "running", name: "London Marathon", city: "London", country: "UK", urls: [MC("london")] },
  { id: "paris-marathon", category: "running", name: "Paris Marathon", city: "Paris", country: "France", urls: ["https://www.goandrace.com/gpx/2026/04/12/marathon-de-paris-2026-paris-2026-track.gpx"] },
  { id: "chicago-marathon", category: "running", name: "Chicago Marathon", city: "Chicago", country: "USA", urls: [MC("chicago")] },
  { id: "berlin-marathon", category: "running", name: "Berlin Marathon", city: "Berlin", country: "Germany", urls: [MC("berlin"), "https://berlin-marathon-showcase.run-atlas.app/gpx/marathon.gpx"] },
  { id: "manchester-marathon", category: "running", name: "Manchester Marathon", city: "Manchester", country: "UK", urls: [MC("manchester")] },
  { id: "madrid-marathon", category: "running", name: "Madrid Marathon", city: "Madrid", country: "Spain", urls: [MC("madrid")] },
  { id: "tokyo-marathon", category: "running", name: "Tokyo Marathon", city: "Tokyo", country: "Japan", urls: [MC("tokyo")] },
  { id: "sydney-marathon", category: "running", name: "Sydney Marathon", city: "Sydney", country: "Australia", urls: ["https://58d6b978-2a26-47fe-9461-dde79ffbf034.filesusr.com/ugd/74dc15_df9a918b10dc4249a347dc530b28822c.gpx?dn=TCS_Sydney_Marathon_2026_Course.gpx"] },
  { id: "osaka-marathon", category: "running", name: "Osaka Marathon", city: "Osaka", country: "Japan", urls: [MC("osaka")] },
  { id: "valencia-marathon", category: "running", name: "Valencia Marathon", city: "Valencia", country: "Spain", urls: [MC("valencia")] },
  { id: "boston-marathon", category: "running", name: "Boston Marathon", city: "Boston", country: "USA", urls: [MC("boston")] },
  { id: "rome-marathon", category: "running", name: "Rome Marathon", city: "Rome", country: "Italy", urls: [MC("rome")] },
  {
    id: "mexico-city-marathon",
    category: "running",
    name: "Mexico City Marathon",
    city: "Mexico City",
    country: "Mexico",
    urls: [MR("mexico_city_marathon"), MR("ciudad_de_mexico_marathon")],
  },
  { id: "shanghai-marathon", category: "running", name: "Shanghai Marathon", city: "Shanghai", country: "China", urls: [MR("shanghai_marathon")] },
  { id: "philadelphia-marathon", category: "running", name: "Philadelphia Marathon", city: "Philadelphia", country: "USA", urls: [MR("philadelphia_marathon")] },
  { id: "marine-corps-marathon", category: "running", name: "Marine Corps Marathon", city: "Arlington", country: "USA", urls: [MR("marine_corps_marathon")] },

  // —— Tier 2 marathons (~15k–30k+ field) ——
  { id: "amsterdam-marathon", category: "running", name: "Amsterdam Marathon", city: "Amsterdam", country: "Netherlands", urls: [MC("amsterdam")] },
  { id: "rotterdam-marathon", category: "running", name: "Rotterdam Marathon", city: "Rotterdam", country: "Netherlands", urls: [MC("rotterdam"), MR("rotterdam_marathon")] },
  { id: "copenhagen-marathon", category: "running", name: "Copenhagen Marathon", city: "Copenhagen", country: "Denmark", urls: [MC("copenhagen")] },
  { id: "honolulu-marathon", category: "running", name: "Honolulu Marathon", city: "Honolulu", country: "USA", urls: [MC("honolulu")] },
  { id: "los-angeles-marathon", category: "running", name: "Los Angeles Marathon", city: "Los Angeles", country: "USA", urls: [MC("losangeles")] },
  { id: "seoul-marathon", category: "running", name: "Seoul Marathon", city: "Seoul", country: "South Korea", urls: [GAR("2025/03/16/seoul-marathon-2025-seoul-2025-track.gpx")] },
  { id: "frankfurt-marathon", category: "running", name: "Frankfurt Marathon", city: "Frankfurt", country: "Germany", urls: [MC("frankfurt")] },
  { id: "stockholm-marathon", category: "running", name: "Stockholm Marathon", city: "Stockholm", country: "Sweden", urls: [MC("stockholm")] },
  { id: "hamburg-marathon", category: "running", name: "Hamburg Marathon", city: "Hamburg", country: "Germany", urls: [MC("hamburg")] },
  { id: "dublin-marathon", category: "running", name: "Dublin Marathon", city: "Dublin", country: "Ireland", urls: [MC("dublin"), MR("dublin_marathon")] },
  { id: "gold-coast-marathon", category: "running", name: "Gold Coast Marathon", city: "Gold Coast", country: "Australia", urls: [MC("goldcoast")] },
  { id: "melbourne-marathon", category: "running", name: "Melbourne Marathon", city: "Melbourne", country: "Australia", urls: [MC("melbourne"), MR("melbourne_marathon")] },
  { id: "prague-marathon", category: "running", name: "Prague Marathon", city: "Prague", country: "Czech Republic", urls: [MC("prague")] },
  { id: "vienna-marathon", category: "running", name: "Vienna Marathon", city: "Vienna", country: "Austria", urls: [MC("vienna")] },
  { id: "zurich-marathon", category: "running", name: "Zürich Marathon", city: "Zurich", country: "Switzerland", urls: [MC("zurich")] },
  { id: "barcelona-marathon", category: "running", name: "Barcelona Marathon", city: "Barcelona", country: "Spain", urls: [MC("barcelona")] },
  { id: "edinburgh-marathon", category: "running", name: "Edinburgh Marathon", city: "Edinburgh", country: "UK", urls: [MC("edinburgh")] },
  { id: "baltimore-marathon", category: "running", name: "Baltimore Marathon", city: "Baltimore", country: "USA", urls: [MR("baltimore_marathon")] },

  // —— Cycling sportives / classics ——
  { id: "letape-du-tour-2026", category: "cycling", name: "L'Étape du Tour 2026", city: "Alpe d'Huez", country: "France", urls: ["https://www.visugpx.com/dl/qhjg5Nv1o6-etape-du-tour-2026.gpx"] },
  { id: "paris-roubaix-challenge-170", category: "cycling", name: "Paris-Roubaix Challenge 170km", city: "Roubaix", country: "France", urls: ["https://storage-aso.lequipe.fr/ASO/publicEvents_prc/prc26-170kmvf.gpx"] },
  { id: "mallorca-312-312", category: "cycling", name: "Mallorca 312", city: "Mallorca", country: "Spain", urls: ["https://mallorca312.com/en/wp-content/uploads/sites/3/2023/09/M312-2022.gpx"] },
  { id: "mallorca-312-225", category: "cycling", name: "Mallorca 312 — 225km", city: "Mallorca", country: "Spain", urls: ["https://mallorca312.com/en/wp-content/uploads/sites/3/2023/09/M225-2022.gpx"] },
  { id: "mallorca-312-167", category: "cycling", name: "Mallorca 312 — 167km", city: "Mallorca", country: "Spain", urls: ["https://mallorca312.com/en/wp-content/uploads/sites/3/2023/09/M167-2022.gpx"] },
  { id: "maratona-dolomites-138", category: "cycling", name: "Maratona dles Dolomites 138km", city: "Corvara", country: "Italy", urls: ["https://www.maratona.it/public/sitemin/GPX_Maratona_Course.zip"] },
  // Tier-3 surgical: organizer ZIP (official site); GPX inside archive.
  { id: "oetztaler-radmarathon", category: "cycling", name: "Ötztaler Radmarathon", city: "Sölden", country: "Austria", urls: [] },
  { id: "la-marmotte", category: "cycling", name: "La Marmotte Alpes", city: "Bourg d'Oisans", country: "France", urls: ["https://www.ridewithgps.com/routes/40001427.gpx"] },
  { id: "vatternrundan-300", category: "cycling", name: "Vätternrundan 300km", city: "Motala", country: "Sweden", urls: ["https://app.racedaymap.com/vatternrundan/gpx"] },
  { id: "unbound-gravel-200", category: "cycling", name: "UNBOUND Gravel 200", city: "Emporia", country: "USA", urls: [] },
  { id: "we-ride-flanders-240", category: "cycling", name: "We Ride Flanders 240km", city: "Oudenaarde", country: "Belgium", urls: [] },
  { id: "lbl-challenge-250", category: "cycling", name: "Liège-Bastogne-Liège Challenge 250km", city: "Liège", country: "Belgium", urls: ["https://www.ridewithgps.com/routes/54630764.gpx"] },
  { id: "cape-town-cycle-tour", category: "cycling", name: "Cape Town Cycle Tour", city: "Cape Town", country: "South Africa", urls: [] },
  {
    id: "quebrantahuesos",
    category: "cycling",
    name: "Quebrantahuesos",
    city: "Sabiñánigo",
    country: "Spain",
    urls: ["https://www.quebrantahuesos.com/wp-content/uploads/2026/06/Track-QH-2026.zip"],
  },
  { id: "amstel-gold-toerversie", category: "cycling", name: "Amstel Gold Toerversie", city: "Maastricht", country: "Netherlands", urls: [] },
  { id: "milan-san-remo", category: "cycling", name: "Milan-San Remo", city: "San Remo", country: "Italy", urls: [CS("milan-san-remo")] },
  { id: "tour-of-flanders", category: "cycling", name: "Tour of Flanders", city: "Oudenaarde", country: "Belgium", urls: [CS("tour-of-flanders")] },
  { id: "liege-bastogne-liege", category: "cycling", name: "Liège-Bastogne-Liège", city: "Liège", country: "Belgium", urls: [CS("liege-bastogne-liege")] },
  { id: "strade-bianche", category: "cycling", name: "Strade Bianche", city: "Siena", country: "Italy", urls: [CS("strade-bianche")] },
  { id: "paris-roubaix-pro", category: "cycling", name: "Paris-Roubaix (pro route)", city: "Roubaix", country: "France", urls: [CS("paris-roubaix")] },
  { id: "amstel-gold-race", category: "cycling", name: "Amstel Gold Race", city: "Maastricht", country: "Netherlands", urls: [CS("amstel-gold-race")] },
  { id: "tdf-gap-alpe-dhuez", category: "cycling", name: "TDF 2026 Gap-Alpe d'Huez", city: "Alpe d'Huez", country: "France", urls: ["https://cdn.cyclingstage.com/images/tour-de-france/2026/stage-19-parcours.gpx"] },
  { id: "ridelondon-essex-100", category: "cycling", name: "RideLondon Essex 100", city: "London", country: "UK", urls: ["https://ridewithgps.com/routes/44785402.gpx?privacy_code=Yigsh7E2qDYf3TTeEkiVkmJHXlNwmszZ"] },
  { id: "gran-fondo-stelvio-108", category: "cycling", name: "Gran Fondo Stelvio 108km", city: "Bormio", country: "Italy", urls: [] },

  // —— Full-distance tri — bike → cycling, run → running ——
  { id: "im-kona-bike", category: "cycling", name: "IM WC Kona Bike", city: "Kona", country: "USA", urls: ["https://www.ironman.com/sites/default/files/2024-11/MWC%20Kona%20Map%20Bike%2024.gpx"], imDiscover: "im-world-championship-kona" },
  { id: "im-kona-run", category: "running", name: "IM WC Kona Run", city: "Kona", country: "USA", urls: ["https://www.ironman.com/sites/default/files/2024-11/MWC%20Kona%20Map%20Run%2024.gpx"] },
  { id: "challenge-roth-bike", category: "cycling", name: "Challenge Roth Bike", city: "Roth", country: "Germany", urls: ["https://www.challenge-roth.com/files/downloads/Streckeninfo/DATEV%20Challenge%20Roth%20Bike%20Course.zip"] },
  { id: "challenge-roth-run", category: "running", name: "Challenge Roth Run", city: "Roth", country: "Germany", urls: ["https://www.challenge-roth.com/files/downloads/Streckeninfo/DCR_Laufstrecke.gpx", "https://www.challenge-roth.com/files/downloads/Streckeninfo/DCR_Laufstrecke_2018.gpx"] },
  { id: "im-nice-bike", category: "cycling", name: "IM France Nice Bike", city: "Nice", country: "France", urls: ["https://www.ironman.com/sites/default/files/2024-10/IM%20France%20Nice%20Bike%20gpx.gpx"] },
  { id: "im-nice-run", category: "running", name: "IM France Nice Run", city: "Nice", country: "France", urls: ["https://www.ironman.com/sites/default/files/2024-10/IM%20France%20Nice%20Run%20gpx.gpx"] },
  {
    id: "im-frankfurt-bike",
    category: "cycling",
    name: "IM Frankfurt Bike",
    city: "Frankfurt",
    country: "Germany",
    urls: [
      "https://www.ironman.com/sites/default/files/2026-06/IM_FRANKFURT_125KM.gpx",
      "https://www.ironman.com/sites/default/files/2025-06/IRONMAN%20Frankfurt%20Bike%20GPX%202025.gpx",
      "https://www.ironman.com/sites/default/files/2024-10/IM%20Frankfurt_Bike%20Gpx_2024.gpx",
    ],
  },
  {
    id: "im-frankfurt-run",
    category: "running",
    name: "IM Frankfurt Run",
    city: "Frankfurt",
    country: "Germany",
    urls: [
      // 2026 course page GPX is a single ~21 km lap only; skip until full run GPX is published.
      "https://www.ironman.com/sites/default/files/2025-06/IRONMAN%20Frankfurt%20Run%20GPX%202025.gpx",
      "https://www.ironman.com/sites/default/files/2024-10/IM%20Frankfurt%20Run%20gpx.gpx",
    ],
  },
  { id: "im-hamburg-bike", category: "cycling", name: "IM Hamburg Bike", city: "Hamburg", country: "Germany", imDiscover: "im-hamburg", urls: [] },
  { id: "im-switzerland-bike", category: "cycling", name: "IM Switzerland Bike", city: "Thun", country: "Switzerland", imDiscover: "im-switzerland", urls: [] },
  { id: "im-austria-bike", category: "cycling", name: "IM Austria Bike", city: "Klagenfurt", country: "Austria", imDiscover: "im-austria", urls: ["https://www.ironman.com/sites/default/files/2024-10/IMAustria_Bike_gpx.gpx"] },
  { id: "im-copenhagen-bike", category: "cycling", name: "IM Copenhagen Bike", city: "Copenhagen", country: "Denmark", imDiscover: "im-copenhagen", urls: [] },
  {
    id: "im-barcelona-bike",
    category: "cycling",
    name: "IM Barcelona Bike",
    city: "Barcelona",
    country: "Spain",
    imDiscover: "im-calella-barcelona",
    urls: ["https://www.ironman.com/sites/default/files/2026-09/iron-calella-tia.gpx"],
  },
  { id: "im-lanzarote-bike", category: "cycling", name: "IM Lanzarote Bike", city: "Lanzarote", country: "Spain", imDiscover: "im-lanzarote", urls: [] },
  // Lanzarote course page lists KMZ only (no official GPX as of 2026-12).
  { id: "im-wales-bike", category: "cycling", name: "IM Wales Bike", city: "Tenby", country: "UK", imDiscover: "im-wales", urls: [] },
  { id: "im-emilia-bike", category: "cycling", name: "IM Emilia-Romagna Bike", city: "Cervia", country: "Italy", imDiscover: "im-emilia-romagna", urls: [] },
  { id: "im-western-australia-bike", category: "cycling", name: "IM Western Australia Bike", city: "Busselton", country: "Australia", imDiscover: "im-western-australia", urls: [] },
  { id: "im-texas-bike", category: "cycling", name: "IM Texas Bike", city: "The Woodlands", country: "USA", urls: ["https://www.ironman.com/sites/default/files/2025-04/2025_IMT_Bike%20course_FINAL.gpx"], imDiscover: "im-texas" },
  { id: "im-lake-placid-bike", category: "cycling", name: "IM Lake Placid Bike", city: "Lake Placid", country: "USA", imDiscover: "im-lake-placid", urls: [] },
  { id: "im-sweden-bike", category: "cycling", name: "IM Sweden Bike", city: "Kalmar", country: "Sweden", imDiscover: "im-sweden", urls: [] },
  { id: "im-cozumel-bike", category: "cycling", name: "IM Cozumel Bike", city: "Cozumel", country: "Mexico", imDiscover: "im-cozumel", urls: [] },
];

function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function parseGpx(xml) {
  const trkptRe = /<trkpt\s+lat="([^"]+)"\s+lon="([^"]+)"[^>]*>([\s\S]*?)<\/trkpt>|<trkpt\s+lon="([^"]+)"\s+lat="([^"]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi;
  const points = [];
  let m;
  while ((m = trkptRe.exec(xml)) !== null) {
    const lat = Number(m[1] ?? m[5]);
    const lon = Number(m[2] ?? m[4]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const eleMatch = (m[3] ?? m[6] ?? "").match(/<ele>([^<]+)</);
    points.push({ lat, lon, ele: eleMatch ? Number(eleMatch[1]) : null });
  }
  if (points.length === 0) {
    const rteptRe = /<rtept\s+lat="([^"]+)"\s+lon="([^"]+)"/gi;
    while ((m = rteptRe.exec(xml)) !== null) {
      points.push({ lat: Number(m[1]), lon: Number(m[2]), ele: null });
    }
  }
  return points;
}

function analyzePoints(points) {
  if (points.length < 2) {
    return { pointCount: points.length, distanceKm: 0, pointsPerKm: 0, maxSegKm: Infinity, startEndKm: 0, hasElevation: false, fidelity: 0 };
  }
  let distanceKm = 0;
  let maxSegKm = 0;
  let eleCount = 0;
  for (let i = 1; i < points.length; i++) {
    const seg = haversineKm(points[i - 1], points[i]);
    distanceKm += seg;
    if (seg > maxSegKm) maxSegKm = seg;
    if (points[i].ele != null && Number.isFinite(points[i].ele)) eleCount++;
  }
  const startEndKm = haversineKm(points[0], points[points.length - 1]);
  const pointsPerKm = distanceKm > 0 ? points.length / distanceKm : 0;
  const hasElevation = eleCount > points.length * 0.5;
  const densityScore = Math.min(pointsPerKm / 40, 1.5);
  const gapPenalty = maxSegKm > 2 ? 0.25 : maxSegKm > 0.75 ? 0.55 : maxSegKm > 0.35 ? 0.85 : 1;
  const eleBonus = hasElevation ? 1.05 : 0.95;
  const countFactor = points.length >= 500 ? 1 : points.length >= 200 ? 0.9 : Math.min(points.length / 200, 0.5);
  const fidelity = densityScore * gapPenalty * eleBonus * countFactor;
  return { pointCount: points.length, distanceKm, pointsPerKm, maxSegKm, startEndKm, hasElevation, fidelity };
}

function cityExcluded(city) {
  const c = city.toLowerCase().trim();
  if (EXCLUDED_CITY_KEYS.has(c)) return true;
  if (c.includes("new york")) return true;
  return false;
}

async function fetchBuffer(url) {
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "FitnessBattle-RouteAudit/1.0", Accept: "*/*" },
  });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return buf;
}

function gpxFromZip(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gpxzip-"));
  const zipPath = path.join(dir, "archive.zip");
  fs.writeFileSync(zipPath, buf);
  const listing = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" });
  const gpxFile = listing.split("\n").find((line) => line.toLowerCase().endsWith(".gpx"));
  if (!gpxFile) return null;
  return execFileSync("unzip", ["-p", zipPath, gpxFile], { encoding: "utf8" });
}

async function downloadGpx(urls, destPath) {
  for (const url of urls) {
    try {
      const buf = await fetchBuffer(url);
      if (!buf || buf.length < 50) continue;
      if (url.toLowerCase().includes(".zip")) {
        const gpx = gpxFromZip(buf);
        if (!gpx?.includes("<gpx")) continue;
        fs.writeFileSync(destPath, gpx);
        return { ok: true, url, bytes: gpx.length, fromZip: true };
      }
      const text = buf.toString("utf8");
      if (!text.includes("<gpx") && !text.includes("<trkpt") && !text.includes("<rtept")) continue;
      fs.writeFileSync(destPath, text);
      return { ok: true, url, bytes: text.length, fromZip: false };
    } catch {
      /* next */
    }
  }
  return { ok: false, url: null, bytes: 0 };
}

async function discoverImGpx(slug, preferBike = true) {
  const pageUrl = `https://www.ironman.com/races/${slug}/course`;
  try {
    const res = await fetch(pageUrl, { headers: { "User-Agent": "FitnessBattle-RouteAudit/1.0" } });
    if (!res.ok) return [];
    const html = await res.text();
    const links = [...html.matchAll(/href="([^"]+\.gpx[^"]*)"/gi)].map((x) => {
      let u = x[1].replace(/&amp;/g, "&");
      if (u.startsWith("/")) u = `https://www.ironman.com${u}`;
      return u;
    });
    const uniq = [...new Set(links)];
    if (preferBike) {
      const bikeNamed = uniq.filter((u) => /bike/i.test(u));
      if (bikeNamed.length) return bikeNamed;
      const notSwimRun = uniq.filter((u) => !/swim|run/i.test(u));
      return notSwimRun.length ? notSwimRun : uniq;
    }
    const runNamed = uniq.filter((u) => /run/i.test(u));
    if (runNamed.length) return runNamed;
    return uniq.filter((u) => !/swim|bike/i.test(u));
  } catch {
    return [];
  }
}

function dedupeByCountry(list) {
  const byCountry = new Map();
  for (const r of [...list].sort((a, b) => (b.analysis?.fidelity ?? 0) - (a.analysis?.fidelity ?? 0))) {
    if (!byCountry.has(r.country)) byCountry.set(r.country, r);
  }
  return [...byCountry.values()];
}

/** Max routes kept per city within one category (1 primary + 1 duplicate). Running ≠ cycling. */
const MAX_ROUTES_PER_CITY_PER_CATEGORY = 2;

function cityCategoryKey(r) {
  return `${r.country}|${r.city}|${r.category}`.toLowerCase();
}

function dedupeByCity(list) {
  const countByKey = new Map();
  const kept = [];
  for (const r of [...list].sort((a, b) => (b.analysis?.fidelity ?? 0) - (a.analysis?.fidelity ?? 0))) {
    const key = cityCategoryKey(r);
    const n = countByKey.get(key) ?? 0;
    if (n >= MAX_ROUTES_PER_CITY_PER_CATEGORY) continue;
    countByKey.set(key, n + 1);
    kept.push(r);
  }
  return kept;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];

  for (const cand of CANDIDATES) {
    let urls = [...cand.urls];
    if (cand.imDiscover) {
      urls = [...urls, ...(await discoverImGpx(cand.imDiscover, cand.id.includes("bike")))];
    }

    const dest = path.join(OUT_DIR, `${cand.id}.gpx`);
    const dl = urls.length ? await downloadGpx(urls, dest) : { ok: false, url: null, bytes: 0 };

    let analysis = null;
    let status = "download_failed";
    if (dl.ok) {
      const xml = fs.readFileSync(dest, "utf8");
      analysis = analyzePoints(parseGpx(xml));
      status = "downloaded";
    }

    results.push({ ...cand, download: dl, analysis, status });
  }

  const CYCLING_MIN_KM = 100;
  const CYCLING_CLOSED_LOOP_MIN_KM = 75;
  const CLOSED_LOOP_START_END_KM = 2;
  const RUNNING_MIN_KM = 38;
  const RUNNING_MAX_KM = 46.5;

  function runningDistanceFlags(analysis) {
    const d = analysis.distanceKm;
    if (d < RUNNING_MIN_KM || d > RUNNING_MAX_KM) return ["running_distance_implausible"];
    return [];
  }

  function cyclingDistanceFlags(analysis) {
    const closed = analysis.startEndKm < CLOSED_LOOP_START_END_KM;
    if (closed) {
      if (analysis.distanceKm <= CYCLING_CLOSED_LOOP_MIN_KM) return ["cycling_loop_under_75km"];
      return [];
    }
    if (analysis.distanceKm < CYCLING_MIN_KM) return ["cycling_under_100km"];
    return [];
  }

  const annotated = results.map((r) => {
    const flags = [];
    if (cityExcluded(r.city)) flags.push("existing_city");
    if (r.status !== "downloaded") flags.push("no_gpx");
    if (r.analysis) {
      if (r.category === "running") flags.push(...runningDistanceFlags(r.analysis));
      if (r.category === "cycling") flags.push(...cyclingDistanceFlags(r.analysis));
      if (r.analysis.pointCount < 50) flags.push("very_sparse");
      if (r.analysis.maxSegKm > 5) r.geometryNote = "large_segment_gaps";
    }
    return { ...r, flags, keep: flags.length === 0 };
  });

  const remainingRunning = annotated.filter((r) => r.category === "running" && r.keep);
  const remainingCycling = annotated.filter((r) => r.category === "cycling" && r.keep);

  const report = {
    generatedAt: new Date().toISOString(),
    excludedCatalogCities: [...EXCLUDED_CITY_KEYS],
    downloadDir: OUT_DIR,
    filters: {
      cyclingPointToPointMinKm: CYCLING_MIN_KM,
      cyclingClosedLoopMinKm: CYCLING_CLOSED_LOOP_MIN_KM,
      cyclingClosedLoopDefinition: `startEndKm < ${CLOSED_LOOP_START_END_KM}`,
      runningMarathonKm: `${RUNNING_MIN_KM}–${RUNNING_MAX_KM}`,
      objectiveDrops: "pointCount < 50; running distance outside marathon band",
      noRelativeFidelityQuota: true,
      geometryNotes: "large_segment_gaps when maxSegKm > 5 (not dropped)",
      excludeCities: [...EXCLUDED_CITY_KEYS],
      cityDedup: `max ${MAX_ROUTES_PER_CITY_PER_CATEGORY} per city per category; running and cycling are separate buckets`,
    },
    summary: {
      candidatesTotal: CANDIDATES.length,
      downloaded: annotated.filter((r) => r.status === "downloaded").length,
      downloadFailed: annotated.filter((r) => r.status !== "downloaded").map((r) => r.id),
      remainingRunning: remainingRunning.length,
      remainingCycling: remainingCycling.length,
      remainingRunningAfterCityDedup: dedupeByCity(remainingRunning).length,
      remainingCyclingAfterCityDedup: dedupeByCity(remainingCycling).length,
      remainingTotalAfterCityDedup: dedupeByCity([...remainingRunning, ...remainingCycling]).length,
      remainingRunningAfterCountryDedup: dedupeByCountry(remainingRunning).length,
      remainingCyclingAfterCountryDedup: dedupeByCountry(remainingCycling).length,
    },
    remainingRunning: remainingRunning.map(summarizeRow),
    remainingCycling: remainingCycling.map(summarizeRow),
    dropped: annotated.filter((r) => !r.keep).map(summarizeRow),
    downloadedQuality: annotated
      .filter((r) => r.status === "downloaded")
      .map(summarizeRow)
      .sort((a, b) => b.fidelity - a.fidelity),
  };

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.summary, null, 2));
  console.log(`\nFull report: ${REPORT_PATH}`);
}

function summarizeRow(r) {
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    city: r.city,
    country: r.country,
    status: r.status,
    flags: r.flags,
    sourceUrl: r.download?.url,
    pointCount: r.analysis?.pointCount,
    distanceKm: r.analysis?.distanceKm ? Number(r.analysis.distanceKm.toFixed(2)) : null,
    pointsPerKm: r.analysis?.pointsPerKm ? Number(r.analysis.pointsPerKm.toFixed(2)) : null,
    maxSegKm: r.analysis?.maxSegKm ? Number(r.analysis.maxSegKm.toFixed(3)) : null,
    startEndKm: r.analysis?.startEndKm ? Number(r.analysis.startEndKm.toFixed(3)) : null,
    fidelity: r.analysis?.fidelity ? Number(r.analysis.fidelity.toFixed(3)) : null,
    geometryNote: r.geometryNote,
  };
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});