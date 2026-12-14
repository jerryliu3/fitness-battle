import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const renderer = readFileSync(new URL("../../../studio-host/renderer.js", import.meta.url), "utf8");
const positions = runInNewContext(`${renderer}
  const camera = Object.create(window.LiveStudio.prototype);
  camera.setFocus([0,0]);
  const wide = studioPoints.map(point => project(camera.vp, point));
  studioPoints.map((point, index) => {
    const pose = focusPose(index, wide);
    camera.setFocus(pose);
    const [x, y] = project(camera.vp, point);
    const [, , scale, dx] = pose;
    const fallbackX = (wide[index][0] - 50) * scale + 50 + dx;
    const left = -40 + dx + (1 - scale) * 90;
    return { x, y, fallbackX, left, right: left + 180 * scale, dolly: pose[1], scale };
  });
`, { window: {} }) as {
  x: number; y: number; fallbackX: number; left: number; right: number; dolly: number; scale: number;
}[];

describe("v22 scene projection", () => {
  it.each(positions)("centers each projected object in live and overscan rendering", position => {
    expect(position.x).toBeCloseTo(50, 6);
    expect(position.fallbackX).toBeCloseTo(50, 6);
    expect(position.y).toBeGreaterThan(3);
    expect(position.y).toBeLessThan(81);
    expect(position.left).toBeLessThanOrEqual(0);
    expect(position.right).toBeGreaterThanOrEqual(100);
  });

  it("uses the stronger v22 focus without zooming the close-up clock as far", () => {
    expect(positions[0]).toMatchObject({ dolly: .82, scale: 1.17 });
    for (const position of positions.slice(1)) {
      expect(position).toMatchObject({ dolly: 1.95, scale: 1.42 });
    }
  });
});
