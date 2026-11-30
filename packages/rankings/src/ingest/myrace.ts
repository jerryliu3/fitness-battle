import type { RoadDistance } from "../fingerprint";
import { isUnder18AgeGroup } from "../opentrack";
import { buildFinish, clocksFromText, sexCode } from "./finish";
import type { ResultsPage } from "./pagination";
import type { IngestedFinish } from "./types";

export const MYRACE_ORIGIN = "https://myrace.ai";

export type MyRaceEventConfig = {
  slug: string;
  sourceSlug: string;
  sourceName: string;
  eventName: string;
  /** MyRace path segment under `/races/<myraceSlug>/results`. */
  myraceSlug: string;
  editionYear: number;
  startsOn: string;
  distance: RoadDistance;
  sourceUrl: string;
  attribution: string;
  reuseNotes: string;
};

export const MYRACE_LONDON_2026: MyRaceEventConfig = {
  slug: "london-marathon-2026-myrace",
  sourceSlug: "myrace_london",
  sourceName: "MyRace (third-party aggregator)",
  eventName: "TCS London Marathon 2026",
  myraceSlug: "london-marathon-mass-2026",
  editionYear: 2026,
  startsOn: "2026-04-26",
  distance: "marathon",
  sourceUrl: "https://myrace.ai/races/london-marathon-mass-2026/results",
  attribution: "Results via MyRace (third-party; not official TCS London Marathon timing)",
  reuseNotes:
    "Third-party aggregated listing. Record operator reuse decision before display. Finishers under 18 are not stored. Official MikaTiming 2026 list returned 403; no checkpoint splits on this source.",
};

export function myRaceResultsUrl(
  config: Pick<MyRaceEventConfig, "myraceSlug">,
  options: { page: number; limit?: number },
): string {
  const url = new URL(`${MYRACE_ORIGIN}/races/${config.myraceSlug}/results`);
  url.searchParams.set("page", String(options.page));
  url.searchParams.set("limit", String(options.limit ?? 100));
  return url.toString();
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function parseGenderFromCell(cell: string): string | null {
  const parts = cell.split("/");
  const token = (parts[1] ?? parts[0] ?? "").trim();
  return token || null;
}

function parseDivisionFromCell(cell: string): string | null {
  const parts = cell.split("/");
  const token = (parts[1] ?? "").trim();
  return token || null;
}

export function parseMyRaceResultsHtml(
  html: string,
  options: {
    config: MyRaceEventConfig;
    pageUrl: string;
    pageSize: number;
  },
): ResultsPage {
  const trMatches = [...html.matchAll(/<tr[^>]*data-slot="table-row"[^>]*>([\s\S]*?)<\/tr>/g)];
  const dataRows = trMatches.filter((m) => m[1].includes("<td"));

  const results: IngestedFinish[] = [];
  const rowKeys: string[] = [];
  let skippedYouth = 0;
  let skippedUnparsed = 0;
  let inputCount = 0;

  for (const match of dataRows) {
    inputCount += 1;
    const tds = [...match[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => stripTags(m[1]));
    const place = tds[0] ?? "";
    const bib = tds[1] ?? "";
    const athleteName = tds[2] ?? "";
    const genderCell = tds[4] ?? "";
    const divisionCell = tds[5] ?? "";
    const timeCell = tds[6] ?? "";

    const externalResultId = `myrace:${options.config.myraceSlug}:${place}:${bib || "nobib"}`;
    rowKeys.push(externalResultId);

    const division = parseDivisionFromCell(divisionCell);
    if (division && isUnder18AgeGroup(division)) {
      skippedYouth += 1;
      continue;
    }

    const clocks = clocksFromText(timeCell || null, null);
    if ("skip" in clocks) {
      skippedUnparsed += 1;
      continue;
    }

    const built = buildFinish({
      externalResultId,
      athleteName,
      bib: bib || null,
      sex: sexCode(parseGenderFromCell(genderCell)),
      distance: options.config.distance,
      ageYears: null,
      chipTimeMs: clocks.chipTimeMs,
      gunTimeMs: clocks.gunTimeMs,
      finishStatus: clocks.finishStatus,
      sourceUrl: options.pageUrl,
    });
    if ("skip" in built) {
      if (built.skip === "youth") skippedYouth += 1;
      else skippedUnparsed += 1;
      continue;
    }
    results.push(built.finish);
  }

  return {
    results,
    inputCount,
    rowKeys,
    skippedYouth,
    skippedUnparsed,
    isExhausted: inputCount === 0 ? true : inputCount < options.pageSize ? true : undefined,
  };
}
