import { expect, it } from "vitest";
import { isProviderLive } from "./sports";

it("marks Strava disabled in provider rollout until connect is ready", () => {
  expect(isProviderLive("strava")).toBe(false);
  expect(isProviderLive("garmin")).toBe(true);
  expect(isProviderLive("whoop")).toBe(true);
});