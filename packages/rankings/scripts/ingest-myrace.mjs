import { register } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

register("./ts-resolve.mjs", import.meta.url);

const {
  MYRACE_LONDON_2026,
  editionImportSql,
  myRaceResultsUrl,
  parseMyRaceResultsHtml,
  readResultPages,
  snapshotIdentity,
} = await import("../src/index.ts");

const root = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(root, "..");
const importDir = join(packageRoot, "imports");

const argv = process.argv.slice(2);
const EVENTS = {
  "london-marathon-2026-myrace": MYRACE_LONDON_2026,
};

function flag(name) {
  const index = argv.indexOf(name);
  if (index === -1) return null;
  return argv[index + 1] ?? null;
}

const slug = flag("--slug") ?? MYRACE_LONDON_2026.slug;
const limitPages = Number(flag("--max-pages") ?? "0");
const pageSize = Number(flag("--page-size") ?? "100");
const concurrency = Math.max(1, Number(flag("--concurrency") ?? "6"));
const delayMs = Number(flag("--delay-ms") ?? "50");
const apply = argv.includes("--apply");

const config = EVENTS[slug];
if (!config) {
  console.error(`Unknown slug ${slug}. Known: ${Object.keys(EVENTS).join(", ")}`);
  process.exit(1);
}

const USER_AGENT =
  "Mozilla/5.0 (compatible; OvertaekRankings/1.0; +https://github.com/jerryliu3/fitness-battle)";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchPageHtml(page) {
  const url = myRaceResultsUrl(config, { page, limit: pageSize });
  let lastError = new Error(`No response for ${url}`);
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { "user-agent": USER_AGENT, accept: "text/html" },
        signal: AbortSignal.timeout(60_000),
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`${response.status} ${url}`);
        await sleep(2000 * attempt);
        continue;
      }
      if (!response.ok) throw new Error(`${response.status} ${url}`);
      return { url, html: await response.text() };
    } catch (error) {
      lastError = error;
      if (attempt < 6) {
        await sleep(2000 * attempt);
        continue;
      }
    }
  }
  throw lastError;
}

const maxPages = limitPages > 0 ? limitPages : Math.ceil(80_000 / pageSize) + 5;
const pageMap = new Map();
let nextPage = 1;
let exhaustedPage = Infinity;
let completed = 0;
let totalRows = 0;

async function worker() {
  while (true) {
    const pageIndex = nextPage++;
    if (pageIndex > maxPages || pageIndex >= exhaustedPage) return;
    if (delayMs > 0) await sleep(delayMs);
    const { url, html } = await fetchPageHtml(pageIndex);
    const parsed = parseMyRaceResultsHtml(html, { config, pageUrl: url, pageSize });
    pageMap.set(pageIndex, parsed);
    completed += 1;
    totalRows += parsed.results.length;
    if (parsed.inputCount === 0 || parsed.inputCount < pageSize) {
      exhaustedPage = Math.min(exhaustedPage, pageIndex + (parsed.inputCount === 0 ? 0 : 1));
    }
    process.stdout.write(`\r${slug} pages=${completed} rows=${totalRows} (latest p${pageIndex})`);
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()));
process.stdout.write("\n");

const sortedPageNumbers = [...pageMap.keys()].sort((a, b) => a - b);
const pages = sortedPageNumbers.map((n) => pageMap.get(n));

// Dedupe across pages by externalResultId while preserving order
const deduped = [];
const emitted = new Set();
for (const page of pages) {
  for (const row of page.results) {
    if (emitted.has(row.externalResultId)) continue;
    emitted.add(row.externalResultId);
    deduped.push(row);
  }
}

const edition = {
  sourceSlug: config.sourceSlug,
  sourceName: config.sourceName,
  accessMethod: "MyRace public HTML results list (myrace.ai)",
  reuseNotes: config.reuseNotes,
  attribution: config.attribution,
  displayAllowed: false,
  externalEventId: `myrace:${config.myraceSlug}:${config.editionYear}`,
  eventName: config.eventName,
  editionYear: config.editionYear,
  startsOn: config.startsOn,
  sourceUrl: config.sourceUrl,
  results: deduped,
  skippedYouth: pages.reduce((sum, page) => sum + page.skippedYouth, 0),
  skippedUnparsed: pages.reduce((sum, page) => sum + page.skippedUnparsed, 0),
};

await mkdir(importDir, { recursive: true });
const jsonlPath = join(importDir, `${slug}.jsonl`);
const jsonl = `${edition.results.map((row) => JSON.stringify(row)).join("\n")}\n`;
await writeFile(jsonlPath, jsonl);
const snapshot = snapshotIdentity(jsonl, jsonlPath);
const sqlPath = join(importDir, `${slug}.import.sql`);
await writeFile(sqlPath, editionImportSql(edition, snapshot, { stageOnly: true }));

console.log(
  `Wrote ${edition.results.length} finishers (skippedYouth=${edition.skippedYouth}, skippedUnparsed=${edition.skippedUnparsed}) to ${jsonlPath}`,
);
console.log(`SQL: ${sqlPath}`);

if (apply) {
  const { loadRankingsRepoEnv, psqlFile, requireDatabaseUrl } = await import("./psql-util.mjs");
  loadRankingsRepoEnv();
  await psqlFile(requireDatabaseUrl(), sqlPath);
  console.log("Applied import SQL (staged edition).");
} else {
  console.log("Pass --apply with RANKINGS_DATABASE_URL or linked rankings-db to stage the edition.");
}
