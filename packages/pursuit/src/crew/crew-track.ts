import { Color, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Path, Shape, ShapeGeometry, Vector3 } from "three";

const HALF_X = 5.31;
const HALF_Z = 3.65;
const CORNER = 1.18;
const START = 0.10;
const TRACK_LENGTH = 0.88;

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

function band(outer: number, inner: number, from = 0, to = 1) {
  if (from === 0 && to === 1) {
    const shape = perimeter(outer);
    const hole = new Path();
    trace(hole, HALF_X + inner, HALF_Z + inner, CORNER + inner);
    shape.holes.push(hole);
    return shape;
  }
  const shape = new Shape();
  const sections = Math.max(3, Math.ceil((to - from) * 120));
  const outside = perimeter(outer);
  const inside = perimeter(inner);
  for (let i = 0; i <= sections; i++) {
    const point = outside.getPointAt(from + (to - from) * i / sections);
    if (i === 0) shape.moveTo(point.x, point.y);
    else shape.lineTo(point.x, point.y);
  }
  for (let i = sections; i >= 0; i--) {
    const point = inside.getPointAt(from + (to - from) * i / sections);
    shape.lineTo(point.x, point.y);
  }
  shape.closePath();
  return shape;
}

export function crewTrackPoint(fraction: number, offset = 0) {
  const point = perimeter(offset).getPointAt(1 - START - Math.min(1 - START, Math.max(0, fraction * TRACK_LENGTH)));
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
  surface(world, band(0.35, -0.48), 0x82978d, 0.018);
  surface(world, band(0.375, 0.34), 0xcbd3bd, 0.022);
  surface(world, band(-0.47, -0.505), 0xcbd3bd, 0.022);
  return world;
}

function surface(world: Group, shape: Shape, color: number, y: number) {
  const mesh = new Mesh(new ShapeGeometry(shape, 24), new MeshStandardMaterial({ color, roughness: 0.93 }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  world.add(mesh);
}

export function createCrewTrack(progress: number, lanes: readonly number[], finish: number | null, blend: number) {
  const world = new Group();
  function paint(fraction: number, outer: number, inner: number, color: number, y: number) {
    if (fraction > 0) surface(world, band(outer, inner, Math.max(0, 1 - START - fraction * TRACK_LENGTH), 1 - START), color, y);
  }
  if (blend < 1) {
    const width = 0.43 * (1 - blend);
    paint(progress, -0.075 + width / 2, -0.075 - width / 2, 0xe5ae42, 0.032);
  }
  if (blend > 0) {
    const width = 0.78 / Math.max(1, lanes.length);
    lanes.forEach((fraction, index) => {
      const edge = -0.075 + (0.3 - index * width + 0.075) * blend;
      if (index) surface(world, band(edge + 0.006, edge - 0.006), 0xb2c1b3, 0.028);
      const color = new Color(0x82978d).lerp(new Color(index === 0 ? 0xe5ae42 : 0xb2c9b7), blend).getHex();
      paint(fraction, edge - 0.015 * blend, edge - (width - 0.018) * blend, color, 0.034);
    });
  }
  for (const fraction of finish == null ? [0] : [0, finish]) {
    const angle = 1 - START - Math.min(1 - START, fraction * TRACK_LENGTH);
    surface(world, band(0.35, -0.48, Math.max(0, angle - 0.0025), Math.min(1, angle + 0.0025)), fraction === 0 ? 0xf2f5e8 : 0x304d44, 0.04);
  }
  return world;
}
