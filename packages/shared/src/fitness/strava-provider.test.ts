import { describe, expect, it, vi } from "vitest";

vi.mock("../compete/sports", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../compete/sports")>();
  return { ...actual, isProviderLive: () => true };
});

import {
  createStravaProvider,
  mapSportToCategory,
  mapStravaActivity,
} from "./strava-provider";

describe("strava provider", () => {
  it("maps sports to categories", () => {
    expect(mapSportToCategory("Ride")).toBe("cycling");
    expect(mapSportToCategory("Walk")).toBe("walking");
    expect(mapSportToCategory("WeightTraining")).toBe("strength");
    expect(mapSportToCategory("Workout")).toBe("strength");
    expect(mapSportToCategory("Run")).toBe("running");
    expect(mapSportToCategory("TraditionalStrengthTraining")).toBe("strength");
    expect(mapSportToCategory("FunctionalStrengthTraining")).toBe("strength");
    expect(mapSportToCategory("Swim")).toBeNull();
    expect(mapSportToCategory("Yoga")).toBeNull();
  });

  it("maps raw activities to samples", () => {
    const unsafe = JSON.parse(
      '{"id":9007199254740993,"id_str":"9007199254740993","name":"Big","sport_type":"Run","start_date":"2026-10-01T12:00:00Z","distance":5000,"moving_time":1500}',
    );
    const big = mapStravaActivity(unsafe);
    expect(big?.externalId).toBe("9007199254740993");
    expect(big?.id).toBe("strava-9007199254740993");

    const sample = mapStravaActivity({
      id: 42,
      name: "Tempo",
      sport_type: "Run",
      start_date: "2026-10-01T12:00:00Z",
      distance: 5000,
      moving_time: 1500,
    });
    expect(sample).not.toBeNull();
    expect(sample?.provider).toBe("strava");
    expect(sample?.externalId).toBe("42");
    expect(sample?.categorySlug).toBe("running");
    expect(sample?.metricValue).toBe(5000);
    expect(sample?.movingSec).toBe(1500);
    const swim = mapStravaActivity({
      id: 9,
      name: "Pool",
      sport_type: "Swim",
      start_date: "2026-10-01T12:00:00Z",
      distance: 1500,
      moving_time: 1800,
    });
    expect(swim).not.toBeNull();
    expect(swim?.journalOnly).toBe(true);
    expect(swim?.categorySlug).toBe("strength");
  });

  it("connects as stub without credentials", async () => {
    const provider = createStravaProvider({});
    const result = await provider.connect("user-1");
    expect(result.status).toBe("stub");
    expect(result.authorizeUrl).toBeUndefined();
    const sync = await provider.syncActivities("user-1");
    expect(sync.usedMock).toBe(true);
    expect(sync.activities.length).toBeGreaterThan(0);
  });

  it("exchanges tokens and pulls activities when credentials exist", async () => {
    const calls: string[] = [];
    const http = {
      fetch: async (input: string | URL, _init?: RequestInit) => {
        const url = String(input);
        calls.push(url);
        if (url.includes("/oauth/token")) {
          return new Response(
            JSON.stringify({
              access_token: "access",
              refresh_token: "refresh",
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              athlete: { id: 9, id_str: "9" },
            }),
            { status: 200 },
          );
        }
        if (url.includes("/athlete/activities")) {
          return new Response(
            JSON.stringify([
              {
                id: 7,
                name: "Easy",
                sport_type: "Run",
                start_date: "2026-10-01T10:00:00Z",
                distance: 4000,
                moving_time: 1200,
              },
            ]),
            { status: 200 },
          );
        }
        return new Response("not found", { status: 404 });
      },
    };

    const provider = createStravaProvider(
      {
        clientId: "id",
        clientSecret: "secret",
        redirectUri: "http://localhost/callback",
      },
      { http },
    );

    const auth = await provider.connect("user-2");
    expect(auth.authorizeUrl).toContain("strava.com/oauth/authorize");

    const completed = await provider.completeOAuth("user-2", "code-1");
    expect(completed.status).toBe("connected");

    const sync = await provider.syncActivities("user-2", {
      since: "2026-09-01T00:00:00.000Z",
    });
    expect(sync.usedMock).toBe(false);
    expect(sync.activities).toHaveLength(1);
    expect(calls.some((url) => url.includes("/oauth/token"))).toBe(true);
    expect(calls.some((url) => url.includes("/athlete/activities"))).toBe(true);
  });

  it("extracts explicit distance bestEfforts from Strava streams", async () => {
    const http = {
      fetch: async (input: string | URL) => {
        const url = String(input);
        if (url.includes("/athlete/activities")) {
          return new Response(
            JSON.stringify([
              { id: 88, name: "10K w/ fast 5K", sport_type: "Run", start_date: "2026-10-04T13:01:30Z", distance: 10000, moving_time: 2600 },
            ]),
            { status: 200 },
          );
        }
        if (url.includes("/activities/88/streams")) {
          return new Response(
            JSON.stringify({
              latlng: { data: [[40, -74], [40.02, -74], [40.06, -74], [40.09, -74]] },
              distance: { data: [0, 2000, 7000, 10000] },
              time: { data: [0, 600, 1818, 2600] },
            }),
            { status: 200 },
          );
        }
        return new Response("not found", { status: 404 });
      },
    };
    const store = {
      getConnection: async () => ({ userId: "u1", provider: "strava" as const, connectedAt: "2026-09-01T00:00:00Z", status: "connected" as const }),
      setConnection: async () => {},
      deleteConnection: async () => {},
      getTokens: async () => ({ accessToken: "tok", refreshToken: "ref", expiresAt: Math.floor(Date.now() / 1000) + 3600 }),
      setTokens: async () => {},
      deleteTokens: async () => {},
    };
    const provider = createStravaProvider({ clientId: "id", clientSecret: "sec", redirectUri: "http://cb" }, { http, store });
    const sync = await provider.syncActivities("u1", { since: "2026-10-01T00:00:00Z" });
    expect(sync.activities[0]?.bestEfforts?.["5k"]).toBe(1218);
  });
});
