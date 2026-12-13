import { ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Path, Shape, ShapeGeometry } from "three";

/** The stadium model uses metres. Station layout is independent of track geometry. */
export const STRENGTH_TRACK = {
  straight: 84.39,
  innerRadius: 36.5,
  laneWidth: 1.22,
  lanes: 8,
  apron: 3.5,
} as const;

function traceOval(outline: Path, radius: number, clockwise = false) {
  const half = STRENGTH_TRACK.straight / 2;
  const direction = clockwise ? -1 : 1;
  outline.moveTo(-half, -radius * direction);
  outline.lineTo(half, -radius * direction);
  outline.absarc(half, 0, radius, -Math.PI / 2 * direction, Math.PI / 2 * direction, clockwise);
  outline.lineTo(-half, radius * direction);
  outline.absarc(-half, 0, radius, Math.PI / 2 * direction, Math.PI * 1.5 * direction, clockwise);
  outline.closePath();
}

export function stadiumOval(radius: number, innerRadius?: number) {
  const shape = new Shape();
  traceOval(shape, radius);
  if (innerRadius !== undefined) {
    const hole = new Path();
    traceOval(hole, innerRadius, true);
    shape.holes.push(hole);
  }
  return shape;
}

/** Continuous circulation surface under the grandstands and between seating sections. */
export function createStrengthStadiumConcourse() {
  const { innerRadius, laneWidth, lanes, apron } = STRENGTH_TRACK;
  const radius = innerRadius + laneWidth * lanes + apron;
  const concourse = new Mesh(
    new ShapeGeometry(stadiumOval(radius + 21, radius - 0.5), 80),
    new MeshStandardMaterial({ color: 0xaeb9aa, roughness: 0.98 }),
  );
  concourse.rotation.x = -Math.PI / 2;
  concourse.position.y = -0.045;
  concourse.receiveShadow = true;
  return concourse;
}

export function createStrengthStadiumFloor() {
  const stadium = new Group();
  const { straight, innerRadius, laneWidth, lanes, apron } = STRENGTH_TRACK;
  const outerRadius = innerRadius + laneWidth * lanes;
  const trackMaterial = new MeshStandardMaterial({ color: 0xb46b55, roughness: 0.92 });
  const laneMaterial = new MeshStandardMaterial({ color: 0xf8e8d4, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const turf = new MeshStandardMaterial({ color: 0x7c976b, roughness: 1 });

  const slab = new Mesh(
    new ExtrudeGeometry(stadiumOval(outerRadius + apron), {
      depth: 1.2, curveSegments: 80, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 2,
    }),
    new MeshStandardMaterial({ color: 0xc3b9a3, roughness: 0.9 }),
  );
  slab.rotation.x = -Math.PI / 2;
  slab.position.y = -1.62;
  slab.castShadow = true;
  slab.receiveShadow = true;
  stadium.add(slab);

  function surface(shape: Shape, material: MeshStandardMaterial, y: number) {
    const mesh = new Mesh(new ShapeGeometry(shape, 80), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.receiveShadow = true;
    stadium.add(mesh);
  }

  surface(stadiumOval(innerRadius), turf, 0);
  surface(stadiumOval(outerRadius, innerRadius), trackMaterial, 0);
  for (let lane = 0; lane <= lanes; lane++) {
    const radius = innerRadius + laneWidth * lane;
    surface(stadiumOval(radius + 0.07, radius - 0.07), laneMaterial, 0.018);
  }

  // Finish line crosses the home straight, following the same lane boundaries.
  const finish = new Shape();
  const finishX = straight / 2 - 8;
  finish.moveTo(finishX - 0.08, -innerRadius);
  finish.lineTo(finishX + 0.08, -innerRadius);
  finish.lineTo(finishX + 0.08, -outerRadius);
  finish.lineTo(finishX - 0.08, -outerRadius);
  finish.closePath();
  surface(finish, laneMaterial, 0.021);
  return stadium;
}
