import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./onboarding-route-pins", () => ({
  fetchLiveWeeklyRaceRoutePins: vi.fn(async () => null),
}));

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

  it("returns bundled fallback with no network calls when UNSPLASH_ACCESS_KEY is unset", async () => {
    const fetchMock = vi.fn();
    const catalog = await getOnboardingCatalog({ now: fixedNow, accessKey: "", fetchImpl: fetchMock as unknown as typeof fetch });
    expect(catalog.photoProviderConfigured).toBe(false);
    expect(catalog.events).toHaveLength(4);
    expect(catalog.events.every((event) => event.photo === null)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("queries Unsplash landscape photos, appends UTM referral params, and triggers download ping", async () => {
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
    expect(catalog.events[0]?.photo?.imageUrl).toContain("images.unsplash.com/photo-");
    expect(catalog.events[0]?.photo?.imageUrl).toContain("w=900");
    expect(catalog.events[0]?.photo?.photographerUrl).toContain("utm_source=overtaek");
    expect(catalog.events[0]?.photo?.sourceUrl).toContain("utm_medium=referral");
    expect(fetchMock).toHaveBeenCalled();
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes("/download"))).toBe(true);
  });

  it("falls back cleanly to null photos when Unsplash returns an error", async () => {
    const fetchMock = vi.fn(async () => new Response("rate limited", { status: 429 }));
    const catalog = await getOnboardingCatalog({
      now: fixedNow,
      accessKey: "test-key",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(catalog.photoProviderConfigured).toBe(true);
    expect(catalog.events).toHaveLength(4);
    expect(catalog.events.every((event) => event.photo === null)).toBe(true);
  });
});
