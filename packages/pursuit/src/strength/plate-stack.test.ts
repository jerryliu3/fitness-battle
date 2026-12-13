import { Box3, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { computeSharedStrengthScale, computeStrengthPlateStack } from "@fitness-battle/shared";
import { createStrengthPlateStack } from "./plate-stack";

describe("Strength plate stack", () => {
  it("keeps the same plate footprint and scales only the fractional plate's thickness", () => {
    const scale = computeSharedStrengthScale([2.25, 5]);
    const station = createStrengthPlateStack(computeStrengthPlateStack(2.25, scale.unitPerPlate, scale.maxUnits), true);
    const plates = station.children.filter((node): node is Mesh => node instanceof Mesh && node.geometry.type === "LatheGeometry");
    expect(plates).toHaveLength(3);
    const [first, second, partial] = plates;
    const size = (mesh: Mesh) => new Box3().setFromObject(mesh).getSize(new Vector3());
    expect(size(second!).y).toBeCloseTo(size(first!).y);
    expect(size(partial!).y).toBeCloseTo(size(first!).y * 0.25);
    expect(size(partial!).x).toBeCloseTo(size(first!).x);
    expect(size(partial!).z).toBeCloseTo(size(first!).z);
  });
});
