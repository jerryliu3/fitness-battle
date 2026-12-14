import { Mesh } from "three";
import { expect, it } from "vitest";
import { STRENGTH_TRACK } from "./stadium-floor";
import { createStrengthStadiumField, strengthStationLayout } from "./stadium-stations";

it("retains station positions across roster ordering and leaves clearance between plates", () => {
  for (const count of [1, 5, 8, 24]) {
    const ids = Array.from({ length: count }, (_, index) => `athlete-${index}`);
    const layout = strengthStationLayout(ids, "weekly-round");
    expect(strengthStationLayout([...ids].reverse(), "weekly-round").reverse()).toEqual(layout);
    if (count === 8) expect(new Set(layout.map(station => station.x)).size).toBe(count);
    for (const [index, station] of layout.entries()) {
      const beyondStraight = Math.max(0, Math.abs(station.x) - STRENGTH_TRACK.straight / 2);
      expect(Math.hypot(beyondStraight, station.z) + 0.3 * station.scale).toBeLessThan(STRENGTH_TRACK.innerRadius);
      for (const peer of layout.slice(index + 1)) {
        expect(Math.hypot(station.x - peer.x, station.z - peer.z)).toBeGreaterThan(0.3 * (station.scale + peer.scale));
      }
    }
  }
});

it("updates fractional volume in place when the replay cursor moves", () => {
  const field = createStrengthStadiumField();
  try {
    const athlete = { id: "a", name: "Athlete", initials: "A", value: 2.25 };
    const [start] = field.update([athlete], "round", "a", 24);
    const station = start!.object;
    const plates = () => station.children.filter(node =>
      node instanceof Mesh && node.geometry.type === "LatheGeometry" && node.visible,
    );
    // A 24-hour reference uses 3 hours per plate, even in early replay frames.
    expect(plates().map(node => node.scale.y)).toEqual([0.75]);
    const position = station.position.clone();
    expect(field.update([{ ...athlete, value: 4.5 }], "round", "a", 24)[0]?.object).toBe(station);
    expect(station.position.equals(position)).toBe(true);
    expect(plates().map(node => node.scale.y)).toEqual([1, 0.5]);
    field.update([{ ...athlete, value: null }], "round", "a", 24);
    expect(plates()).toHaveLength(0);
  } finally {
    field.dispose();
  }
});
