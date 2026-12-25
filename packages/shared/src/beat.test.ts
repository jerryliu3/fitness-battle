import { describe, expect, it } from "vitest";
import { Beat, Spare } from "./beat";

describe("Beat", () => {
  it("smooths jittery 60 Hz callbacks into even monotonic steps", () => {
    const beat = new Beat(false);
    const frame = 1000 / 60;
    const jitter = [0, 2.1, -1.8, 1.5, -2.0, 0.9, -1.1, 1.4, -0.8, 0.5];
    const times: number[] = [];

    for (let i = 0; i < jitter.length; i++) {
      const t = beat.at(1000 + i * frame + jitter[i]!);
      expect(t).not.toBeNull();
      times.push(t!);
    }

    for (let i = 1; i < times.length; i++) {
      const dt = times[i]! - times[i - 1]!;
      expect(dt).toBeGreaterThan(15);
      expect(dt).toBeLessThan(18.5);
    }
  });

  it("caps 120 Hz refreshes to ~60 fps when cap=true", () => {
    const beat = new Beat(true);
    const frame120 = 1000 / 120;
    // Warm up refresh-rate estimator to lock onto 120 Hz
    for (let i = 0; i < 80; i++) {
      beat.at(i * frame120);
    }

    let drawn = 0;
    let skipped = 0;
    for (let i = 80; i < 200; i++) {
      const res = beat.at(i * frame120);
      if (res === null) skipped++;
      else drawn++;
    }

    expect(beat.every).toBeLessThan(10);
    expect(skipped).toBeGreaterThanOrEqual(55);
    expect(drawn).toBeGreaterThanOrEqual(55);
    expect(drawn).toBeLessThanOrEqual(65);
  });

  it("resets cleanly after rest() without producing a huge jump", () => {
    const beat = new Beat(false);
    const first = beat.at(1000)!;
    beat.rest();
    const resumed = beat.at(5000)!;
    expect(resumed).toBe(5000);
    expect(resumed).toBeGreaterThan(first);
  });
});

describe("Spare", () => {
  it("adapts budget based on frame draw time and shares remaining headroom", () => {
    const spare = new Spare();
    spare.start();
    let given = 0;
    let clock = 100;
    spare.give(
      (budget) => {
        given = budget;
        clock += 2;
      },
      5,
      () => clock,
    );
    expect(given).toBeGreaterThan(0.7);
    expect(given).toBeLessThanOrEqual(5);

    spare.end(14);
    expect(spare.total).toBeGreaterThanOrEqual(2.5);
    expect(spare.total).toBeLessThanOrEqual(9);
  });
});
