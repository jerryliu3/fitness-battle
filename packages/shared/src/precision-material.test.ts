import { expect, it } from "vitest";
import { dayInstrumentPaths, precisionMaterial } from "./precision-material";

it("retains upper gold atmosphere in both appearances", () => {
  expect(precisionMaterial("light").goldOpacity).toBeGreaterThan(0.3);
  expect(precisionMaterial("dark").goldOpacity).toBeGreaterThan(0.2);
});

it("draws a full day with two arcs and excludes invalid intervals", () => {
  const paths = dayInstrumentPaths([{ start: 0, end: 1 }, { start: -0.1, end: 0.5 }, { start: 0.4, end: 0.2 }, { start: NaN, end: 0.8 }]);
  expect(paths).toHaveLength(1);
  expect(paths[0].match(/A110,110/g)).toHaveLength(2);
});
