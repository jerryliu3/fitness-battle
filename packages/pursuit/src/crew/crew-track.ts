import { Color, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Path, Shape, ShapeGeometry, Vector3 } from "three";

const HALF_X = 5.31;
const HALF_Z = 3.65;
const CORNER = 1.18;
const FRONT_GATE_X = 0;
export const CREW_TRACK_SURFACE = "crew-track-surface";

function trace(path: Path, x: number, z: number, r: number) {
  path.moveTo(-x + r, -z);
  path.lineTo(x - r, -z);
  path.absarc(x - r, -z + r, r, -Math.PI / 2, 0, false);
  path.lineTo(x, z - r);
  path.absarc(x - r, z - r, r, 0, Math.PI / 2, false);
  path.lineTo(-x + r, z);
  path.absarc(-x + r, z - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(-x, -z + r);
  path.absarc(-x + r, -z + r, r, Math.PI, 1.5 * Math.PI, false);
  path.closePath();
}

function perimeter(offset: number) {
  const shape = new Shape();
  trace(shape, HALF_X + offset, HALF_Z + offset, CORNER + offset);
  return shape;
}

function band(outer: number, inner: number, fraction = 1) {
  if (fraction >= 1) {
    const shape = perimeter(outer);
    const hole = new Path();
    trace(hole, HALF_X + inner, HALF_Z + inner, CORNER + inner);
    shape.holes.push(hole);
    return shape;
  }
  const shape = new Shape();
  const sections = Math.max(3, Math.ceil(fraction * 120));
  const outside = perimeter(outer);
  const inside = perimeter(inner);
  const outerGate = frontGate(outside);
  const innerGate = frontGate(inside);
  for (let i = 0; i <= sections; i++) {
    const point = outside.getPointAt((outerGate + fraction * i / sections) % 1);
    if (i === 0) shape.moveTo(point.x, point.y);
    else shape.lineTo(point.x, point.y);
  }
  for (let i = sections; i >= 0; i--) {
    const point = inside.getPointAt((innerGate + fraction * i / sections) % 1);
    shape.lineTo(point.x, point.y);
  }
  shape.closePath();
  return shape;
}

function bandArc(outer: number, inner: number, start: number, span: number) {
  if (span <= 0) return new Shape();
  if (span >= 1) return band(outer, inner, 1);
  const shape = new Shape();
  const sections = Math.max(3, Math.ceil(span * 120));
  const outside = perimeter(outer);
  const inside = perimeter(inner);
  const outerGate = frontGate(outside);
  const innerGate = frontGate(inside);
  for (let i = 0; i <= sections; i++) {
    const point = outside.getPointAt((outerGate + start + span * i / sections) % 1);
    if (i === 0) shape.moveTo(point.x, point.y);
    else shape.lineTo(point.x, point.y);
  }
  for (let i = sections; i >= 0; i--) {
    const point = inside.getPointAt((innerGate + start + span * i / sections) % 1);
    shape.lineTo(point.x, point.y);
  }
  shape.closePath();
  return shape;
}

function frontGate(path: Shape) {
  return (HALF_X - CORNER + FRONT_GATE_X) / path.getLength();
}

export function crewTrackPoint(fraction: number, offset = 0) {
  const path = perimeter(offset);
  const point = path.getPointAt((frontGate(path) + fraction) % 1);
  return new Vector3(point.x, 0.055, -point.y);
}

export function createCrewTrackBase() {
  const world = new Group();
  const material = (color: number) => new MeshStandardMaterial({ color, roughness: 0.93 });
  const raised = new Mesh(new ExtrudeGeometry(perimeter(0.54), { depth: 0.26, bevelEnabled: true, bevelSegments: 2, bevelThickness: 0.065, bevelSize: 0.07, curveSegments: 16 }), material(0x78906f));
  raised.rotation.x = -Math.PI / 2;
  raised.position.y = -0.32;
  raised.castShadow = true;
  raised.receiveShadow = true;
  world.add(raised);

  surface(world, perimeter(0.49), 0xa2ae8b, 0.008);
  surface(world, perimeter(-0.52), 0xbfc5b3, 0.013);
  surface(world, band(0.35, -0.48), 0x82978d, 0.018).name = CREW_TRACK_SURFACE;
  surface(world, band(0.375, 0.34), 0xcbd3bd, 0.022);
  surface(world, band(-0.47, -0.505), 0xcbd3bd, 0.022);
  surface(world, stripe(FRONT_GATE_X + 0.025, -0.48, 0.35, 0.085), 0xf3f5ed, 0.045);
  const checks: [Shape[], Shape[]] = [[], []];
  for (let column = 0; column < 2; column++) {
    for (let row = 0; row < 8; row++) {
      checks[(row + column) % 2]!.push(stripe(FRONT_GATE_X - 0.275 + column * 0.10, -0.48 + row * 0.104, -0.48 + (row + 1) * 0.104, 0.10));
    }
  }
  surface(world, checks[0], 0xf3f5ed, 0.045);
  surface(world, checks[1], 0x304a41, 0.045);
  return world;
}

function stripe(x: number, inner: number, outer: number, width: number) {
  const shape = new Shape();
  shape.moveTo(x, -HALF_Z - inner);
  shape.lineTo(x + width, -HALF_Z - inner);
  shape.lineTo(x + width, -HALF_Z - outer);
  shape.lineTo(x, -HALF_Z - outer);
  shape.closePath();
  return shape;
}

function surface(world: Group, shape: Shape | Shape[], color: number, y: number) {
  const mesh = new Mesh(new ShapeGeometry(shape, 24), new MeshStandardMaterial({ color, roughness: 0.93 }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  world.add(mesh);
  return mesh;
}

export type CrewTrackPaintSegment = {
  id: string;
  start: number;
  fraction: number;
  color: string;
};

function trackColor(hex: string, fallback = 0xe5ae42) {
  try {
    return new Color(hex.startsWith("#") ? hex : `#${hex}`).getHex();
  } catch {
    return fallback;
  }
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function createCrewTrack(
  progress: number,
  lanes: readonly number[],
  blend: number,
  paintOptions?: {
    segments: readonly CrewTrackPaintSegment[];
    highlightId: string | null;
    memberIds: readonly string[];
  },
) {
  const world = new Group();
  const routeProgress = clamp01(progress);
  const laneProgress = lanes.map(lane => clamp01(lane));
  const paintBand = (fraction: number, outer: number, inner: number, color: number, y: number) => {
    const span = clamp01(fraction);
    if (span > 0) surface(world, band(outer, inner, span), color, y);
  };
  const paintArc = (start: number, span: number, outer: number, inner: number, color: number, y: number) => {
    const arcStart = clamp01(start);
    const arcSpan = clamp01(span);
    if (arcSpan > 0) surface(world, bandArc(outer, inner, arcStart, arcSpan), color, y);
  };
  const highlightId = paintOptions?.highlightId ?? null;
  const segments = paintOptions?.segments ?? [];
  const individual = blend >= 0.999;
  const groupLane = blend < 0.001;

  if (blend < 1 && routeProgress > 0) {
    const width = 0.43 * (1 - blend);
    const outer = -0.075 + width / 2;
    const inner = -0.075 - width / 2;
    const dimGold = 0xa89458;
    const progressGold = 0xe5ae42;
    const trackGrey = 0x82978d;
    paintBand(routeProgress, outer, inner, highlightId ? dimGold : progressGold, highlightId ? 0.031 : 0.030);
    for (const segment of segments) {
      const segStart = clamp01(segment.start);
      const segSpan = clamp01(segment.fraction);
      if (segSpan <= 0) continue;
      const arcEnd = Math.min(routeProgress, segStart + segSpan);
      const arcSpan = clamp01(arcEnd - segStart);
      if (arcSpan <= 0) continue;
      const memberColor = trackColor(segment.color);
      const emphasized = !highlightId || segment.id === highlightId;
      const tone = groupLane || emphasized
        ? memberColor
        : new Color(memberColor).lerp(new Color(trackGrey), 0.58).getHex();
      const y = groupLane && highlightId && segment.id === highlightId ? 0.036 : emphasized ? 0.035 : 0.033;
      paintArc(segStart, arcSpan, outer, inner, tone, y);
    }
  }

  if (blend > 0) {
    const width = 0.78 / Math.max(1, laneProgress.length);
    laneProgress.forEach((fraction, index) => {
      const memberId = paintOptions?.memberIds[index];
      const edge = -0.075 + (0.3 - index * width + 0.075) * blend;
      if (index) surface(world, band(edge + 0.006, edge - 0.006), 0xb2c1b3, 0.028);
      const segment = segments.find(row => row.id === memberId);
      const memberColor = trackColor(segment?.color ?? "", index === 0 ? 0xe5ae42 : 0xb2c9b7);
      const emphasized = individual || !highlightId || memberId === highlightId;
      const color = individual
        ? memberColor
        : emphasized
          ? new Color(0x82978d).lerp(new Color(memberColor), blend).getHex()
          : new Color(memberColor).lerp(new Color(0x82978d), 0.72).getHex();
      const laneSpan = clamp01(fraction);
      if (laneSpan <= 0) return;
      paintBand(laneSpan, edge - 0.015 * blend, edge - (width - 0.018) * blend, color, 0.034);
    });
  }
  return world;
}
