import { describe, expect, it } from "vitest";
import {
  ONBOARDING_FEATURES,
  ONBOARDING_GROWTH,
  ONBOARDING_LOOK_PRESETS,
  ONBOARDING_OVERTAKE_BONUS,
  ONBOARDING_RHYTHMS,
  ONBOARDING_RHYTHM_SUBTITLE,
  ONBOARDING_SETUP_STEPS,
  ONBOARDING_STEPS,
  ONBOARDING_TITLES,
  ONBOARDING_VITALS_METRICS,
  bundledOnboardingCatalog,
  fitOnboardingCanvas,
  guestIntroForAccount,
  hasCompletedOnboardingIntro,
  onboardingCityPhotoQuery,
  onboardingCityPhotoQueries,
  onboardingCountryAndUnitsFromLocale,
  onboardingCalibrationChecklist,
  onboardingCrewGoal,
  onboardingCrewPreview,
  onboardingCrewReplay,
  onboardingCarouselCircularIndex,
  onboardingDiscoveryJoinLabel,
  onboardingGrowthScore,
  onboardingPreviewScore,
  onboardingAccountRecap,
  onboardingAccountSubtitle,
  athleteCardHighlightsFromSyncedRecords,
  isOnboardingHistoryImportLockedError,
  onboardingRecordsFromExistingActivities,
  onboardingSyncedPersonalRecords,
  onboardingWorldCircuitForSport,
  onboardingWorldModel,
  parseGuestIntroDraft,
  parseOnboardingCatalogResponse,
  resolveOnboardingEventsToJoin,
  toggleOnboardingEventSelection,
} from "./onboarding-journey";

const draft = { sport: "walking" as const, name: "Taylor", city: "Boston", countryCode: "US" };

describe("guest profile handoff", () => {
  it("keeps only profile preparation and rejects invalid stored drafts", () => {
    expect(parseGuestIntroDraft(JSON.stringify({ ...draft, score: 2200, onboardingCompleted: true }))).toEqual(draft);
    expect(parseGuestIntroDraft(JSON.stringify({ ...draft, rhythm: "dedicated", lookId: "cyclist", overtookAlex: true }))).toEqual({
      ...draft,
      rhythm: "dedicated",
      lookId: "cyclist",
      overtookAlex: true,
    });
    expect(parseGuestIntroDraft("null")).toBeNull();
    expect(parseGuestIntroDraft("broken")).toBeNull();
    expect(parseGuestIntroDraft(JSON.stringify({ ...draft, sport: "swimming" }))).toBeNull();
    expect(parseGuestIntroDraft(JSON.stringify({ name: "Taylor", city: "", countryCode: "" }))).toEqual({ name: "Taylor", city: "", countryCode: "" });
    expect(parseGuestIntroDraft(JSON.stringify({ ...draft, name: "x".repeat(100), countryCode: "invalid" }))).toEqual({ ...draft, name: "x".repeat(80), countryCode: "" });
  });

  it("imports only for the intended signup account", () => {
    const parsed = parseGuestIntroDraft(JSON.stringify(draft));
    expect(guestIntroForAccount(parsed, " Taylor@EXAMPLE.com ", "taylor@example.com")).toEqual(draft);
    expect(guestIntroForAccount(parsed, "taylor@example.com", "someone@example.com")).toBeNull();
    expect(guestIntroForAccount(parsed, null, "taylor@example.com")).toBeNull();
    expect(guestIntroForAccount(parsed, "taylor@example.com", null)).toBeNull();
  });
});

describe("10-screen onboarding architecture", () => {
  it("exposes 5 pre-auth steps and 5 post-auth steps plus rhythm & look presets", () => {
    expect(ONBOARDING_STEPS).toEqual(["sport", "rhythm", "look", "overtake", "account"]);
    expect(ONBOARDING_SETUP_STEPS).toEqual(["studio", "wearables", "calibration", "records", "ticket"]);
    expect(ONBOARDING_RHYTHMS.map((r) => r.id)).toEqual(["casual", "regular", "dedicated", "peak"]);
    expect(ONBOARDING_RHYTHMS.find((r) => r.recommended)?.id).toBe("regular");
    expect(ONBOARDING_TITLES.rhythm).toBe("Your weekly target");
    expect(ONBOARDING_RHYTHM_SUBTITLE).not.toMatch(/effort score|watch/i);
    expect(ONBOARDING_LOOK_PRESETS).toHaveLength(5);
    expect(onboardingAccountSubtitle(1)).toBe("Sign in to save your card and confirm your selected event.");
    expect(onboardingAccountSubtitle(3)).toBe("Sign in to save your card and confirm your 3 selected events.");
    const recap = onboardingAccountRecap(["cycling", "running", "cycling"], "walking", new Date("2026-12-22T15:00:00Z"));
    expect(recap.count).toBe(2);
    expect(recap.events.map((e) => e.sport)).toEqual(["cycling", "running"]);
    expect(recap.timeLeftLabel).toMatch(/left$/);
    expect(recap.windowLabel.length).toBeGreaterThan(0);
    expect(onboardingPreviewScore("regular", false)).toBe(1250);
    expect(onboardingPreviewScore("regular", true)).toBe(1250 + ONBOARDING_OVERTAKE_BONUS);
  });

  it("auto-detects country and units from locale hints", () => {
    expect(onboardingCountryAndUnitsFromLocale({ regionCode: "GB", measurementSystem: "metric" })).toEqual({
      countryCode: "GB",
      units: "metric",
    });
    expect(onboardingCountryAndUnitsFromLocale({ languageTag: "en-US" })).toEqual({
      countryCode: "US",
      units: "us",
    });
    expect(onboardingCountryAndUnitsFromLocale({ languageTag: "fr-FR" })).toEqual({
      countryCode: "FR",
      units: "metric",
    });
    expect(onboardingCountryAndUnitsFromLocale({})).toEqual({
      countryCode: "US",
      units: "us",
    });
  });

  it("builds real weekly city circuit and world model for each onboarding sport", () => {
    const model = onboardingWorldModel("cycling", new Date("2026-12-19T12:00:00Z"), ["running", "cycling"]);
    expect(model.focusSport).toBe("cycling");
    expect(model.pins.map((p) => p.sport)).toContain("cycling");
    expect(model.pins.filter((p) => p.registered).map((p) => p.sport).sort()).toEqual(["cycling", "running"]);
    const circuit = onboardingWorldCircuitForSport("running", new Date("2026-12-19T12:00:00Z"));
    expect(circuit.shortLabel.length).toBeGreaterThan(0);
    expect(circuit.sportName).toBe("Running");
  });

  it("toggles multi-event onboarding selections and formats join CTA labels", () => {
    expect(onboardingDiscoveryJoinLabel(0)).toBe("Choose an event");
    expect(onboardingDiscoveryJoinLabel(1)).toBe("Join 1 event");
    expect(onboardingDiscoveryJoinLabel(2)).toBe("Join 2 events");
    expect(onboardingCarouselCircularIndex(0, 170, 4)).toBe(0);
    expect(onboardingCarouselCircularIndex(510, 170, 4)).toBe(3);
    expect(onboardingCarouselCircularIndex(680, 170, 4)).toBe(0);
    expect(onboardingCarouselCircularIndex(-170, 170, 4)).toBe(3);
    const first = toggleOnboardingEventSelection([], "running");
    const second = toggleOnboardingEventSelection(first, "cycling");
    expect(second).toEqual(["running", "cycling"]);
    expect(toggleOnboardingEventSelection(second, "running")).toEqual(["cycling"]);
    expect(parseGuestIntroDraft(JSON.stringify({ ...draft, selectedSports: ["running", "cycling", "running", "invalid"] }))?.selectedSports).toEqual(["running", "cycling"]);
  });
});

describe("onboarding growth", () => {
  it("uses a clearly illustrative growth scale without rank promises", () => {
    expect(ONBOARDING_GROWTH.scores[0]).toBe(500);
    expect(ONBOARDING_GROWTH.scores.at(-1)).toBe(2000);
    expect(ONBOARDING_GROWTH.scores).toEqual([...ONBOARDING_GROWTH.scores].sort((a, b) => a - b));
    expect(ONBOARDING_GROWTH.pointLabels).toHaveLength(ONBOARDING_GROWTH.scores.length);
  });

  it("keeps feature preview definitions intact", () => {
    expect(ONBOARDING_FEATURES.map((feature) => feature.id)).toEqual(["growth", "crews", "vitals"]);
  });
});

it("only skips the introduction when it was completed for the current account", () => {
  const completed = parseGuestIntroDraft(JSON.stringify({ sport: "running", name: "Taylor", introCompleted: true }));
  expect(hasCompletedOnboardingIntro(completed, "taylor@example.com", "taylor@example.com")).toBe(true);
  expect(hasCompletedOnboardingIntro(completed, "taylor@example.com", "someone@example.com")).toBe(false);
  expect(hasCompletedOnboardingIntro({ ...completed!, introCompleted: false }, "taylor@example.com", "taylor@example.com")).toBe(false);
});

it("retains a bounded JPEG photo without importing arbitrary URLs or oversized data", () => {
  const photo = "data:image/jpeg;base64,/9j/";
  expect(parseGuestIntroDraft(JSON.stringify({ ...draft, photo }))?.photo).toBe(photo);
  for (const invalid of ["javascript:alert(1)", "https://example.com/photo.jpg", "data:image/jpeg;base64," + "a".repeat(1_500_000)]) {
    expect(parseGuestIntroDraft(JSON.stringify({ ...draft, photo: invalid }))?.photo).toBeUndefined();
  }
});

it("keeps the chosen name and photo in the crew preview without account writes", () => {
  const guest = { ...draft, sport: "strength" as const, photo: "data:image/jpeg;base64,/9j/" };
  const crew = onboardingCrewPreview(guest);
  expect(crew.members.find((m) => m.user_id === "you")).toEqual({ user_id: "you", display_name: "Taylor", avatar_url: guest.photo });
  expect(crew.sport).toBe("strength");
  expect(ONBOARDING_VITALS_METRICS.every((m) => m.value.length > 0)).toBe(true);
  expect(guest).not.toHaveProperty("healthRatings");
});

it.each([[320, 480, 640], [320, 488, 900], [375, 589, 640], [390, 760, 1200], [430, 840, 640]])("fits the complete onboarding canvas into %s × %s with content height %s", (width, height, content) => {
  const fitted = fitOnboardingCanvas(width, height, content);
  expect(fitted.width).toBeLessThanOrEqual(width + 1e-6);
  expect(fitted.height).toBeLessThanOrEqual(height + 1e-6);
  expect(fitted.scale).toBeGreaterThan(0);
});

it("replays presentation growth and crew progress without changing the guest draft", () => {
  expect(onboardingGrowthScore(0)).toBe(500);
  expect(onboardingGrowthScore(0.5)).toBe(1120);
  expect(onboardingGrowthScore(1)).toBe(2000);
  const guest = { ...draft, sport: "running" as const };
  expect(onboardingCrewReplay(guest, 0).entries.every((e) => e.distance_m === 0)).toBe(true);
  expect(onboardingCrewReplay(guest, 1).entries).toEqual(onboardingCrewPreview(guest).entries);
  expect(guest).not.toHaveProperty("score");
});

it.each(["running", "cycling", "walking", "strength"] as const)("shows a sport-specific weekly crew goal at 60 percent for %s", async (sport) => {
  const guest = { sport, name: "Taylor", city: "", countryCode: "" };
  const expected = { running: "18/30 km", cycling: "54/90 km", walking: "12,000/20,000 steps", strength: "3/5 hrs" };
  expect(onboardingCrewGoal(guest, 1)).toBe(`Weekly goal: ${expected[sport]}`);
  expect(onboardingCrewGoal(guest, 0)).toMatch(/^Weekly goal: 0\//);
});

describe("onboarding destination catalog", () => {
  it("builds a bundled fallback catalog with no external photos", () => {
    const catalog = bundledOnboardingCatalog(new Date("2026-12-22T15:00:00Z"));
    expect(catalog.photoProviderConfigured).toBe(false);
    expect(catalog.weekId).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(catalog.events.map((e) => e.sport)).toEqual(["running", "cycling", "walking", "strength"]);
    expect(catalog.events.every((e) => e.photo === null && e.city.length > 0)).toBe(true);
    expect(onboardingCityPhotoQuery("Boston", "Boston, Massachusetts")).toBe("Boston Massachusetts city skyline landscape");
    expect(onboardingCityPhotoQueries("Maastricht", "Maastricht, Netherlands")).toEqual([
      "Maastricht Netherlands city skyline landscape",
      "Maastricht Netherlands",
      "Maastricht city",
      "Netherlands city skyline landscape",
    ]);
  });

  it("parses valid Unsplash photos and strips untrusted image or attribution hosts", () => {
    const base = bundledOnboardingCatalog(new Date("2026-12-22T15:00:00Z"));
    const valid = parseOnboardingCatalogResponse({
      ...base,
      photoProviderConfigured: true,
      events: base.events.map((event, idx) =>
        idx === 0
          ? {
              ...event,
              photo: {
                provider: "unsplash",
                imageUrl: "https://images.unsplash.com/photo-1?w=900&fit=crop&auto=format&q=80",
                blurHash: "L6PZfSi_.AyE",
                color: "#1B1E26",
                photographerName: "Alex Artist",
                photographerUrl: "https://unsplash.com/@alex?utm_source=overtaek&utm_medium=referral",
                sourceUrl: "https://unsplash.com/photos/1?utm_source=overtaek&utm_medium=referral",
              },
            }
          : idx === 1
            ? {
                ...event,
                photo: {
                  provider: "unsplash",
                  imageUrl: "https://evil.example.com/photo.jpg",
                  blurHash: null,
                  color: null,
                  photographerName: "Bad Host",
                  photographerUrl: "https://unsplash.com/@bad",
                  sourceUrl: "https://unsplash.com/photos/2",
                },
              }
            : event,
      ),
    });

    expect(valid?.photoProviderConfigured).toBe(true);
    expect(valid?.events[0]?.photo?.photographerName).toBe("Alex Artist");
    expect(valid?.events[1]?.photo).toBeNull();
    expect(parseOnboardingCatalogResponse({ bad: true })).toBeNull();
  });

  it("formats synced personal records from real imported activity samples", () => {
    const records = onboardingSyncedPersonalRecords(
      [
        {
          id: "run-1",
          provider: "apple_health",
          externalId: "w-1",
          categorySlug: "running",
          startedAt: "2026-12-01T12:00:00Z",
          metricValue: 10000,
          movingSec: 2700,
          avgHr: null,
          rawName: "Morning Run",
          bestEfforts: { "5k": 1300 },
        },
      ],
      [],
      "us",
      new Date("2026-12-22T15:00:00Z"),
    );
    expect(records.some((r) => r.label.includes("5K") && r.value === "21:40")).toBe(true);
    const selected = new Set(records.map((r) => r.id));
    const highlights = athleteCardHighlightsFromSyncedRecords(records, selected);
    expect(highlights.length).toBeGreaterThan(0);
    expect(highlights.every((h) => h.kind === "record")).toBe(true);
    const one = records[0]!;
    expect(athleteCardHighlightsFromSyncedRecords(records, new Set())).toEqual([]);
    expect(athleteCardHighlightsFromSyncedRecords(records, new Set([one.id]))[0]?.value).toBe(one.value);
    expect(isOnboardingHistoryImportLockedError("History import is already complete or in progress.")).toBe(true);
    expect(isOnboardingHistoryImportLockedError("error: history_locked")).toBe(true);
    expect(isOnboardingHistoryImportLockedError("Sync is in progress on another device")).toBe(false);
    const recovered = onboardingRecordsFromExistingActivities(
      [
        {
          id: "a1",
          sport: "running",
          startedAt: "2026-12-01T12:00:00Z",
          distanceM: 5000,
          movingSec: 1500,
          avgHr: null,
          verified: true,
          source: "apple_health",
        },
        {
          id: "a2",
          sport: "running",
          startedAt: "2026-12-02T12:00:00Z",
          distanceM: 8000,
          movingSec: 2400,
          avgHr: null,
          verified: true,
          source: "strava",
        },
      ],
      "us",
      { provider: "apple_health" },
    );
    expect(recovered.foundCount).toBe(1);
    expect(recovered.verified).toBe(true);
    expect(records.some((r) => r.label.includes("Longest") && r.value.includes("mi"))).toBe(true);
    expect(onboardingSyncedPersonalRecords([], [], "metric")).toEqual([]);
    expect(resolveOnboardingEventsToJoin("cycling", ["running", "cycling"])).toEqual(["running", "cycling"]);
    expect(resolveOnboardingEventsToJoin("running", ["cycling"])).toEqual(["running", "cycling"]);
    expect(onboardingCalibrationChecklist({
      synced: false,
      scannedCount: 0,
      foundCount: 0,
      personalRecordCount: 0,
      divisionLabel: "Rookie",
      cityLabel: "Toronto",
    })[0]).toEqual(["Applying starting profile", "Done"]);
  });
});
