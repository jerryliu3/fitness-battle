import { expect, it } from "vitest";
import { STRENGTH_TRACK } from "./stadium-floor";
import { strengthStationLayout } from "./stadium-stations";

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
