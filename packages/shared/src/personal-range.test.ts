import { describe, expect, it } from "vitest";
import { personalRangeDomain, personalRangeGeometry } from "./personal-range";
import { buildHomeHealthGauge, type HomeHealthMetric } from "./home-health";

describe("personal range geometry", () => {
  it("reserves room on either side of the reference and preserves an outlier's actual value", () => {
    const typical = personalRangeDomain(55, 48, 62)!;
    expect(typical.low).toBeCloseTo(1 / 3);
    expect(typical.high).toBeCloseTo(2 / 3);
    const outlier = personalRangeDomain(300, 48, 62)!;
    expect(outlier.current).toBeLessThan(1);
    expect(outlier.min + outlier.current! * (outlier.max - outlier.min)).toBeCloseTo(300);
    expect(outlier.min + outlier.low * (outlier.max - outlier.min)).toBeCloseTo(48);
  });

  it("handles missing evidence, constant history and invalid inputs without invented markers", () => {
    expect(personalRangeGeometry(61, null, null).marker).toBeNull();
    expect(personalRangeGeometry(null, 48, 62).band).not.toBeNull();
    expect(personalRangeGeometry(null, 48, 62).marker).toBeNull();
    expect(personalRangeGeometry(NaN, 48, 62).marker).toBeNull();
    expect(personalRangeGeometry(52, 52, 52).band).toBeNull();
    expect(personalRangeGeometry(52, 52, 52).marker).not.toBeNull();
    expect(personalRangeDomain(52, 60, 40)).toBeNull();
    expect(personalRangeDomain(52, NaN, 60)).toBeNull();
  });
});

const metric: HomeHealthMetric = {
  id: "hrv", name: "HRV", unit: "ms", value: "300", context: "Today", detail: "",
  history: [900, 800, 700, 600, 500, 400, 300],
  baselineHistory: [48, 50, 52, 54, 56, 60, 62],
};

describe("Home health range", () => {
  it("uses prior reference readings, never today's outlier or the seven-day display range", () => {
    const gauge = buildHomeHealthGauge(metric);
    expect(gauge.rangeLabel).toBe("Typical 48 ms–62 ms");
    expect(gauge.domain!.max).toBeGreaterThan(300);
    expect(gauge.domain!.max).toBeLessThan(900);
    expect(gauge.marker).not.toBeNull();
  });

  it("does not substitute yesterday when today's slot is missing", () => {
    const gauge = buildHomeHealthGauge({ ...metric, history: [60, 61, 62, 63, 64, 65, null] });
    expect(gauge.band).not.toBeNull();
    expect(gauge.marker).toBeNull();
  });

  it("does not derive a typical range from the displayed week when prior coverage is insufficient", () => {
    for (const baselineHistory of [undefined, [48, 50, 52, 54, 56, 60]]) {
      const gauge = buildHomeHealthGauge({ ...metric, baselineHistory });
      expect(gauge.rangeLabel).toBe("Typical range unavailable");
      expect(gauge.band).toBeNull();
      expect(gauge.marker).toBeNull();
    }
  });

  it("treats zero steps as a recorded value rather than missing data", () => {
    const gauge = buildHomeHealthGauge({ ...metric, id: "steps", history: [null, null, null, null, null, null, 0], baselineHistory: [0, 0, 0, 0, 0, 0, 0] });
    expect(gauge.domain!.current).toBe(0.5);
    expect(gauge.marker).not.toBeNull();
  });
});
