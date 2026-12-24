/**
 * Refresh bundled onboarding city photos from Unsplash (metadata + hotlink URLs only).
 *
 * Usage (from repo root, requires UNSPLASH_ACCESS_KEY):
 *   set -a && source apps/web/.env.local && set +a
 *   pnpm onboarding:refresh-city-photos
 *
 * CI (.github/workflows/onboarding-city-photos.yml) runs the same command when
 * weekly-race-route-pins.json changes; add UNSPLASH_ACCESS_KEY to repo secrets.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { onboardingCityPhotoQueries } from "../src/onboarding-city-photo-queries.ts";
import type { OnboardingDestinationPhoto } from "../src/onboarding-destination-photo.ts";
import { searchOnboardingCityPhotoOnUnsplash } from "../src/onboarding-unsplash.ts";

type OnboardingCityPhotoFixtureEntry = {
  city: string;
  location: string;
  selectedQuery: string | null;
  photo: OnboardingDestinationPhoto;
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const pinsPath = path.join(repoRoot, "packages/shared/fixtures/weekly-race-route-pins.json");
const outPath = path.join(repoRoot, "packages/shared/fixtures/onboarding-city-photos.json");

function shortCityLabel(location: string): string {
  return location.split(",")[0]?.trim() || location.trim();
}

function loadUniqueHosts(): Array<{ city: string; location: string }> {
  const pins = JSON.parse(readFileSync(pinsPath, "utf8")) as { pins?: Array<{ location: string }> };
  const seen = new Set<string>();
  const hosts: Array<{ city: string; location: string }> = [];
  for (const pin of pins.pins ?? []) {
    if (typeof pin.location !== "string" || !pin.location.trim()) continue;
    const location = pin.location.trim();
    const city = shortCityLabel(location);
    const key = `${city}\0${location}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hosts.push({ city, location });
  }
  return hosts.sort((a, b) => a.location.localeCompare(b.location));
}

function loadExistingEntries(): Map<string, OnboardingCityPhotoFixtureEntry> {
  try {
    const raw = JSON.parse(readFileSync(outPath, "utf8")) as { entries?: OnboardingCityPhotoFixtureEntry[] };
    const map = new Map<string, OnboardingCityPhotoFixtureEntry>();
    for (const entry of raw.entries ?? []) {
      if (typeof entry.city !== "string" || typeof entry.location !== "string") continue;
      map.set(`${entry.city}\0${entry.location}`, entry);
    }
    return map;
  } catch {
    return new Map();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function searchWithRetry(
  queries: readonly string[],
  accessKey: string,
): Promise<{ photo: OnboardingDestinationPhoto | null; selectedQuery: string | null }> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await searchOnboardingCityPhotoOnUnsplash(queries, accessKey, fetch);
    if (result.photo) return { photo: result.photo, selectedQuery: result.selectedQuery };
    if (result.transientError) {
      const waitMs = 800 * 2 ** attempt;
      console.warn(`retry in ${waitMs}ms (${queries[0] ?? "?"})`);
      await sleep(waitMs);
      continue;
    }
    return { photo: null, selectedQuery: null };
  }
  return { photo: null, selectedQuery: null };
}

async function main(): Promise<void> {
  const accessKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
  if (!accessKey) {
    console.error("UNSPLASH_ACCESS_KEY is required (try: source apps/web/.env.local)");
    process.exit(1);
  }

  const hosts = loadUniqueHosts();
  const existing = loadExistingEntries();
  const entriesByKey = new Map(existing);
  const missing: string[] = [];

  for (const host of hosts) {
    const key = `${host.city}\0${host.location}`;
    if (entriesByKey.has(key)) {
      console.log(`keep ${host.location}`);
      continue;
    }
    const result = await searchWithRetry(onboardingCityPhotoQueries(host.city, host.location), accessKey);
    if (result.photo) {
      entriesByKey.set(key, {
        city: host.city,
        location: host.location,
        selectedQuery: result.selectedQuery,
        photo: result.photo,
      });
      console.log(`ok  ${host.location} (${result.selectedQuery})`);
    } else {
      missing.push(host.location);
      console.warn(`miss ${host.location}`);
    }
    await sleep(350);
  }

  const entries = [...entriesByKey.values()].sort((a, b) => a.location.localeCompare(b.location));
  const previousEntries = [...loadExistingEntries().values()].sort((a, b) => a.location.localeCompare(b.location));
  if (JSON.stringify(entries) === JSON.stringify(previousEntries)) {
    console.log("Fixture entries unchanged; keeping existing file.");
    if (missing.length > 0) {
      console.warn("Missing photos for:", missing.join(", "));
      process.exitCode = 1;
    }
    return;
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    entries,
  };
  writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`Wrote ${entries.length}/${hosts.length} entries to ${path.relative(repoRoot, outPath)}`);
  if (missing.length > 0) {
    console.warn("Missing photos for:", missing.join(", "));
    process.exitCode = 1;
  }
}

void main();