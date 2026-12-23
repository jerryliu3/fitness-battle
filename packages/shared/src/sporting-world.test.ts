import { describe, expect, it } from "vitest";
import { freshState, reduceCompete } from "./compete";
import { createRaceCourse } from "./race-course";
import {
  adaptiveGlobeSpinDegPerSec,
  advanceGlobeSpinLongitude,
  globeSpinCameraTargetLongitude,
  tickGlobeAutoSpin,
  buildSportingWorldModel,
  horizonGlobeFraming,
  normalizeLongitude,
  resolveSportingWorldEventForPin,
  resolveSportingWorldFocusSport,
  resolveSportingWorldTarget,
  selectHorizonSpinPin,
  selectNearestVisiblePin,
  sportingWorldAngularDistanceRad,
  SPORTING_WORLD_ZOOM,
  unwrapLongitudeNear,
  sportingWorldCtaLabel,
  sportingWorldEarthZoom,
} from "./sporting-world";
import { buildSpecialEventPreset, formatCompeteCountdown, type SpecialEventEdition } from "./index";

describe("sporting-world shared model", () => {

  it("highlights the active weekly venue using real catalog coordinates and registration state", () => {
    const now = new Date("2026-10-21T14:00:00.000Z");
    const openState = freshState(now);
    const openModel = buildSportingWorldModel(openState, now);

    expect(openModel.pins.length).toBe(5);
    const activeOpen = openModel.pins.find((p) => p.id === openModel.defaultSelectedId)!;
    expect(activeOpen.activeWeek).toBe(true);
    expect(activeOpen.status).toBe("Open this week");
    expect(activeOpen.registered).toBe(false);

    const joined = reduceCompete(openState, { type: "opt-in", sport: "running", now: "2026-10-21T09:00:00.000Z" });
    const joinedModel = buildSportingWorldModel(joined, now);
    const activeJoined = joinedModel.pins.find((p) => p.id === joinedModel.defaultSelectedId)!;
    expect(activeJoined.registered).toBe(true);
    expect(activeJoined.status).toBe("Registered");
  });

  it("uses loaded course coordinates without leaking rival state", () => {
    const now = new Date("2026-10-21T14:00:00.000Z");
    const state = freshState(now);
    const loaded = createRaceCourse("Custom Lake Loop", [
      [-87.620677, 41.880905],
      [-87.619, 41.885],
    ]);
    const model = buildSportingWorldModel(state, now, loaded);
    const primary = model.pins[0]!;
    expect(primary.title).toBe("Custom Lake Loop");
    expect(primary.location).toBe("Chicago, IL");
    expect(primary.coordinate[0]).toBeCloseTo(-87.620677, 4);

    const boston = createRaceCourse("Boston Marathon 2026", [[-71.51809, 42.2298], [-71.51, 42.23]]);
    const multi = buildSportingWorldModel(state, now, { running: boston, cycling: loaded, walking: boston });
    expect(multi.pins.slice(0, 2).map((p) => p.shortLabel)).toEqual(["Boston", "Chicago"]);
  });

  it("resolves cycling focus sport and active CTA state from registration", () => {
    const now = new Date("2026-10-21T14:00:00.000Z");
    const openModel = buildSportingWorldModel(freshState(now), now);
    expect(sportingWorldCtaLabel(1.5, openModel.pins[0]!)).toBe("Zoom in ›");
    expect(sportingWorldCtaLabel(6.2, openModel.pins[0]!)).toBe("Register ›");

    const cyclingState = reduceCompete(freshState(now), { type: "opt-in", sport: "cycling", now: "2026-10-21T09:00:00.000Z" });
    expect(resolveSportingWorldFocusSport(cyclingState)).toBe("cycling");
    const model = buildSportingWorldModel(cyclingState, now);
    expect(model.focusSport).toBe("cycling");
    expect(model.pins[0]!.registered).toBe(true);
    expect(sportingWorldCtaLabel(6.2, model.pins[0]!)).toBe("Enter ›");
  });

  it("auto-selects nearest visible destination with hysteresis, hemisphere culling, and dateline wrap", () => {
    const now = new Date("2026-10-21T14:00:00.000Z");
    const model = buildSportingWorldModel(freshState(now), now);
    const chicago = {
      ...model.pins[0]!,
      id: "world:chicago",
      shortLabel: "Chicago",
      coordinate: [-87.6298, 41.8781] as [number, number],
    };
    const tokyo = {
      ...model.pins[1]!,
      id: "world:tokyo",
      shortLabel: "Tokyo",
      coordinate: [139.6917, 35.6895] as [number, number],
    };
    const sydney = {
      ...model.pins[1]!,
      id: "world:sydney",
      shortLabel: "Sydney",
      coordinate: [151.2093, -33.8688] as [number, number],
    };
    const pins = [chicago, tokyo, sydney];

    // Dateline crossing: camera at -175 lng should see Tokyo (35° away across 180°) as closer than Chicago.
    expect(sportingWorldAngularDistanceRad([-175, 35], tokyo.coordinate)).toBeLessThan(Math.PI / 3);
    expect(selectNearestVisiblePin(pins, [-175, 35], chicago.id, 0.65)).toBe(tokyo.id);

    // Hysteresis keeps current selection when competitor is nearly equidistant.
    expect(selectNearestVisiblePin([tokyo, sydney], [144, 0], tokyo.id, 0.65)).toBe(tokyo.id);

    // Opposite hemisphere preserves current selection when no eligible pin is visible.
    expect(selectNearestVisiblePin([tokyo], [-40, 0], chicago.id, 0.65)).toBe(chicago.id);
    expect(selectNearestVisiblePin([], [0, 0], chicago.id, 0.65)).toBe(chicago.id);
    expect(SPORTING_WORLD_ZOOM.earth).toBeGreaterThan(1);
    expect(sportingWorldEarthZoom(390)).toBeGreaterThan(sportingWorldEarthZoom(260));
  });

  it("assigns weekly geography and section targets to all events including strength, sleep, and special events", () => {
    const now = new Date("2026-10-21T14:00:00.000Z");
    const joined = reduceCompete(freshState(now), { type: "opt-in", sport: "cycling", now: "2026-10-21T09:00:00.000Z" });
    const boston = createRaceCourse("Boston Marathon 2026", [[-71.51809, 42.2298], [-71.51, 42.23]]);
    const chicago = createRaceCourse("Chicago Loop", [[-87.620677, 41.880905], [-87.619, 41.885]]);
    const special: SpecialEventEdition = {
      ...buildSpecialEventPreset("invited_pairs_2v2", "running"),
      id: "special-1",
      rulesVersion: 1,
      finalizedAt: null,
      settledAt: null,
      startsAt: "2026-10-19T04:00:00.000Z",
      endsAt: "2026-10-26T04:00:00.000Z",
      entrantCount: 4,
      entry: null,
      receipts: [],
    };

    const model = buildSportingWorldModel(
      joined,
      now,
      { running: boston, cycling: chicago, walking: boston },
      { specialEvents: [special] },
    );
    expect(model.events.map((e) => e.id)).toEqual(["running", "cycling", "walking", "strength", "sleep"]);
    expect(model.defaultSelectedEventId).toBe("cycling");

    const cycling = model.events.find((e) => e.id === "cycling")!;
    expect(cycling.registered).toBe(true);
    expect(cycling.geographic).toBe(true);
    expect(cycling.pinId).toBeTruthy();

    const running = model.events.find((e) => e.id === "running")!;
    const walking = model.events.find((e) => e.id === "walking")!;
    expect(running.pinId).not.toBe(walking.pinId);
    expect(running.shortLabel).toBe(walking.shortLabel);
    expect(running.registered).toBe(false);
    expect(running.placeValue).toBeNull();

    const strength = model.events.find((e) => e.id === "strength")!;
    const sleep = model.events.find((e) => e.id === "sleep")!;
    expect(strength.pinId).toBeTruthy();
    expect(strength.location).not.toBe(sleep.location);
    expect(sleep.pinId).toBeTruthy();

    const specialPin = model.pins.find((p) => p.kind === "special")!;
    expect(specialPin.targetSection).toBe("special");
    expect(specialPin.targetKey).toBe("special-1");
    expect(resolveSportingWorldTarget(model.pins, cycling.pinId)).toMatchObject({
      section: "enrolled",
      targetKey: "cycling",
    });
    expect(resolveSportingWorldTarget(model.pins, strength.pinId)).toMatchObject({
      section: "registration",
      targetKey: "strength",
      categoryId: "time",
    });

    expect(resolveSportingWorldEventForPin(model.events, walking.pinId, "walking")).toBe("walking");
    expect(resolveSportingWorldEventForPin(model.events, running.pinId, "cycling")).toBe("running");

    expect(formatCompeteCountdown(2 * 86_400_000 + 5000)).toEqual({ mode: "days", days: 2, label: "2 days left" });
    expect(formatCompeteCountdown(3 * 3_600_000 + 4 * 60_000 + 5_000)).toEqual({
      mode: "clock",
      hours: "03",
      minutes: "04",
      seconds: "05",
      label: "03:04:05",
    });
    expect(formatCompeteCountdown(0)).toEqual({ mode: "ended", label: "Ended" });
  });

  it("computes continuous spin longitude wrapping and upper-viewport horizon framing", () => {
    expect(normalizeLongitude(185)).toBe(-175);
    expect(normalizeLongitude(-185)).toBe(175);
    expect(normalizeLongitude(-180)).toBe(180);

    expect(advanceGlobeSpinLongitude(-178, 1000, -6)).toBe(176);
    expect(advanceGlobeSpinLongitude(10, 0, -6)).toBe(10);
    expect(globeSpinCameraTargetLongitude(179.5, 2.5, 10.5)).toBeCloseTo(182, 5);
    expect(globeSpinCameraTargetLongitude(10, 2.5, 10.5)).toBeCloseTo(12.5, 5);
    expect(globeSpinCameraTargetLongitude(-179.2, 2.5, 10.5)).toBeCloseTo(-176.7, 5);
    expect(unwrapLongitudeNear(190, -170)).toBeCloseTo(190, 5);

    const STEP_MS = 120;
    const SEG_MS = 145;
    let lng = 12;
    let summedDt = 0;
    const capSeg = (22 * SEG_MS) / 1000;
    for (let i = 0; i < 8000; i++) {
      const speed = 22;
      const tick = tickGlobeAutoSpin(lng, STEP_MS, SEG_MS, speed);
      summedDt += tick.dtDeg;
      lng = tick.centerLng;
      const span = Math.abs(normalizeLongitude(tick.cameraLng - tick.centerLng));
      expect(span).toBeLessThanOrEqual(capSeg * 1.35 + 0.05);
    }
    expect(lng).toBeCloseTo(normalizeLongitude(12 + summedDt), 3);

    const nearDatelineA: [number, number] = [-170, 0];
    const nearDatelineB: [number, number] = [170, 0];
    expect(sportingWorldAngularDistanceRad(nearDatelineA, nearDatelineB)).toBeLessThan(0.5);
    const spinNow = new Date("2026-10-21T14:00:00.000Z");
    const spinModel = buildSportingWorldModel(freshState(spinNow), spinNow);
    expect(adaptiveGlobeSpinDegPerSec(spinModel.pins, spinModel.pins[0]!.coordinate)).toBe(10.5);
    expect(adaptiveGlobeSpinDegPerSec(spinModel.pins, [-155, 0])).toBe(22);

    const berlin = { ...spinModel.pins[0]!, id: "world:berlin", coordinate: [13.4, 52.5] as [number, number] };
    const cairo = { ...spinModel.pins[1]!, id: "world:cairo", coordinate: [31.2, 30.0] as [number, number] };
    const tokyo = { ...spinModel.pins[1]!, id: "world:tokyo", coordinate: [139.7, 35.7] as [number, number] };
    // While Berlin is still near center or within min dwell, keep Berlin; once past center and dwelt, select Cairo.
    expect(selectHorizonSpinPin([berlin, cairo], [15.4, 26], berlin.id, 1.3, 3000, 10.5)).toBe(berlin.id);
    expect(selectHorizonSpinPin([berlin, cairo], [19.4, 26], berlin.id, 1.3, 1200, 10.5)).toBe(berlin.id);
    expect(selectHorizonSpinPin([berlin, cairo], [22.5, 26], berlin.id, 1.3, 3000, 10.5)).toBe(cairo.id);
    // Once active pin leaves the visible hemisphere, switch immediately to an approaching city.
    expect(selectHorizonSpinPin([berlin, tokyo], [120, 26], berlin.id, 1.3, 500, 10.5)).toBe(tokyo.id);

    const framing = horizonGlobeFraming(390, 750, 102);
    expect(framing.zoom).toBeGreaterThan(sportingWorldEarthZoom(390 * 0.92));
    expect(framing.paddingTop).toBeGreaterThanOrEqual(0);
    expect(framing.paddingTop).toBeLessThan(Math.round(750 * 0.66));
    expect(horizonGlobeFraming(390, 620, 102).paddingTop).toBeGreaterThan(0);
  });
});
