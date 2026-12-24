import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./onboarding-route-pins", () => ({
  fetchLiveWeeklyRaceRoutePins: vi.fn(async () => null),
}));

import { BUNDLED_ONBOARDING_CITY_PHOTO_COUNT } from "@fitness-battle/shared";
import { clearOnboardingCatalogCache, getOnboardingCatalog } from "./onboarding-catalog";

const sampleSearchPayload = (id: string, name: string) => ({
  results: [
    {
      color: "#1B1E26",
      blur_hash: "L6PZfSi_.AyE",
      urls: { raw: `https://images.unsplash.com/photo-${id}` },
      links: {
        html: `https://unsplash.com/photos/${id}`,
        download_location: `https://api.unsplash.com/photos/${id}/download`,
      },
      user: {
        name,
        links: { html: `https://unsplash.com/@${id}` },
      },
    },
  ],
});

describe("getOnboardingCatalog", () => {
  const fixedNow = new Date("2026-12-22T15:00:00Z");

  beforeEach(() => {
    clearOnboardingCatalogCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("serves bundled city photos without Unsplash when the access key is unset", async () => {
    const fetchMock = vi.fn();
    const catalog = await getOnboardingCatalog({ now: fixedNow, accessKey: "", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(catalog.photoProviderConfigured).toBe(BUNDLED_ONBOARDING_CITY_PHOTO_COUNT > 0);
    expect(catalog.events).toHaveLength(4);
    expect(catalog.events.some((event) => event.photo !== null)).toBe(BUNDLED_ONBOARDING_CITY_PHOTO_COUNT > 0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to Unsplash for cities missing from the bundled fixture", async () => {
    let seq = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://api.unsplash.com/search/photos")) {
        expect(url).toContain("orientation=landscape");
        expect(url).toContain("content_filter=high");
        expect((init?.headers as Record<string, string>)?.Authorization).toBe("Client-ID test-key");
        seq += 1;
        return new Response(JSON.stringify(sampleSearchPayload(`city-${seq}`, `Photographer ${seq}`)), { status: 200 });
      }
      if (url.includes("/download")) {
        expect((init?.headers as Record<string, string>)?.Authorization).toBe("Client-ID test-key");
        return new Response("{}", { status: 200 });
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const catalog = await getOnboardingCatalog({
      now: fixedNow,
      accessKey: "test-key",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(catalog.photoProviderConfigured).toBe(true);
    expect(catalog.events.every((event) => event.photo !== null)).toBe(true);
    expect(catalog.events[0]?.photo?.imageUrl).toContain("images.unsplash.com");
    const livePhoto = catalog.events.find((event) => event.photo?.photographerName?.startsWith("Photographer"));
    if (livePhoto) {
      expect(livePhoto.photo?.imageUrl).toContain("w=900");
      expect(livePhoto.photo?.photographerUrl).toContain("utm_source=overtaek");
      expect(livePhoto.photo?.sourceUrl).toContain("utm_medium=referral");
      expect(fetchMock.mock.calls.some((call) => String(call[0]).includes("/download"))).toBe(true);
    } else {
      expect(fetchMock).not.toHaveBeenCalled();
    }
  });

  it("retains bundled photos when live Unsplash search fails", async () => {
    const fetchMock = vi.fn(async () => new Response("rate limited", { status: 429 }));
    const catalog = await getOnboardingCatalog({
      now: fixedNow,
      accessKey: "test-key",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(catalog.photoProviderConfigured).toBe(true);
    expect(catalog.events).toHaveLength(4);
    if (BUNDLED_ONBOARDING_CITY_PHOTO_COUNT > 0) {
      expect(catalog.events.some((event) => event.photo !== null)).toBe(true);
    }
  });
});
