import { describe, expect, it } from "vitest";
import {
  stravaAthleteId,
  stravaIdFromWebhookJson,
  stravaObjectId,
} from "./strava-ids";

const UNSAFE_JSON =
  '{"id":9007199254740993,"id_str":"9007199254740993","name":"Big","sport_type":"Run","start_date":"2026-10-01T12:00:00Z","distance":1000,"moving_time":600}';

describe("strava ids", () => {
  it("prefers id_str over rounded numeric id", () => {
    const raw = JSON.parse(UNSAFE_JSON) as { id: number; id_str: string };
    expect(String(raw.id)).toBe("9007199254740992");
    expect(stravaObjectId(raw)).toBe("9007199254740993");
  });

  it("falls back to stringified safe numeric id", () => {
    expect(stravaObjectId({ id: 42 })).toBe("42");
  });

  it("reads athlete id_str from token payloads", () => {
    expect(stravaAthleteId({ id: 1, id_str: "9007199254740993" })).toBe(
      "9007199254740993",
    );
    expect(stravaAthleteId({ id: 55 })).toBe("55");
    expect(stravaAthleteId(null)).toBeUndefined();
  });

  it("extracts owner_id digits from raw webhook JSON without Number rounding", () => {
    const body =
      '{"object_type":"activity","aspect_type":"create","owner_id":9007199254740993}';
    expect(stravaIdFromWebhookJson(body, "owner_id")).toBe("9007199254740993");
    expect(String(JSON.parse(body).owner_id)).toBe("9007199254740992");
  });

  it("prefers owner_id_str when present", () => {
    const body =
      '{"owner_id":1,"owner_id_str":"9007199254740993","object_type":"activity"}';
    expect(stravaIdFromWebhookJson(body, "owner_id")).toBe("9007199254740993");
  });
});