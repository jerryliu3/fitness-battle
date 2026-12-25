import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { REPLAY_LIGHT_PRESET_DWELL_MS } from "@fitness-battle/shared";
import { useReplayLightPreset } from "./use-replay-light-preset";

let renderer: ReactTestRenderer;

function Harness(props: Parameters<typeof useReplayLightPreset>[0]) {
  return createElement("light", { value: useReplayLightPreset(props) });
}

const current = () => renderer.root.findByType("light" as never).props.value;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("returns undefined when live, updates live while scrubbing, debounces fast playback, and settles on pause", async () => {
  const tz = "America/New_York";
  const morning = Date.parse("2026-10-21T16:00:00Z"); // 12:00 PM EDT -> day
  const dusk = Date.parse("2026-10-21T22:00:00Z"); // 6:00 PM EDT -> dusk
  const night = Date.parse("2026-10-22T02:00:00Z"); // 10:00 PM EDT -> night

  await act(async () => {
    renderer = create(createElement(Harness, { active: false, timeMs: morning, timeZone: tz, scrubbing: false, playing: false }));
  });
  expect(current()).toBeUndefined();

  // Entering historical mode immediately reflects the scrubbed time of day.
  await act(async () => {
    renderer.update(createElement(Harness, { active: true, timeMs: morning, timeZone: tz, scrubbing: true, playing: false }));
  });
  expect(current()).toBe("day");

  // Scrubbing updates the sky brightness immediately as time crosses lighting buckets.
  await act(async () => {
    renderer.update(createElement(Harness, { active: true, timeMs: dusk, timeZone: tz, scrubbing: true, playing: false }));
  });
  expect(current()).toBe("dusk");

  await act(async () => {
    renderer.update(createElement(Harness, { active: true, timeMs: night, timeZone: tz, scrubbing: true, playing: false }));
  });
  expect(current()).toBe("night");

  // Automated fast playback still debounces rapid bucket transitions before dwell elapses.
  await act(async () => {
    renderer.update(createElement(Harness, { active: true, timeMs: morning, timeZone: tz, scrubbing: false, playing: true }));
    vi.advanceTimersByTime(150);
  });
  expect(current()).toBe("night");

  await act(async () => {
    vi.advanceTimersByTime(REPLAY_LIGHT_PRESET_DWELL_MS);
  });
  expect(current()).toBe("day");

  // Pausing immediately settles to the exact target preset.
  await act(async () => {
    renderer.update(createElement(Harness, { active: true, timeMs: dusk, timeZone: tz, scrubbing: false, playing: false }));
  });
  expect(current()).toBe("dusk");

  // Returning to live clears the override.
  await act(async () => {
    renderer.update(createElement(Harness, { active: false, timeMs: dusk, timeZone: tz, scrubbing: false, playing: false }));
  });
  expect(current()).toBeUndefined();
});
