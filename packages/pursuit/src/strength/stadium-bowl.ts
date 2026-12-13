import {
  BoxGeometry, ExtrudeGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
} from "three";
import { STRENGTH_TRACK, stadiumOval } from "./stadium-floor";

const ROWS = 11;
const ROW_DEPTH = 1.36;
const ROW_RISE = 0.52;
const STRAIGHT_SECTIONS = 4;
const TURN_SECTIONS = 5;
const AISLE_WIDTH = 2.2;
const SEAT_PITCH = 0.86;

/** Continuous tier geometry follows the same straights and turns as the track. */
export function createStrengthStadiumBowl() {
  const bowl = new Group();
  const { innerRadius, laneWidth, lanes, apron } = STRENGTH_TRACK;
  const front = innerRadius + laneWidth * lanes + apron + 2.25;
  const back = front + ROWS * ROW_DEPTH;
  const top = ROWS * ROW_RISE;
  const concrete = new MeshStandardMaterial({ color: 0xc9cdc0, roughness: 0.94 });
  const rail = new MeshStandardMaterial({ color: 0x627971, roughness: 0.75 });
  const seat = new MeshStandardMaterial({ color: 0x56817c, roughness: 0.78 });

  function ring(inner: number, outer: number, y: number, height: number, material: MeshStandardMaterial) {
    const mesh = new Mesh(new ExtrudeGeometry(stadiumOval(outer, inner), {
      depth: height, bevelEnabled: false, curveSegments: 64,
    }), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bowl.add(mesh);
  }

  const transforms: Object3D["matrix"][] = [];
  const placement = new Object3D();
  for (let row = 0; row < ROWS; row++) {
    const inner = front + row * ROW_DEPTH;
    const rise = (row + 1) * ROW_RISE;
    ring(inner, inner + ROW_DEPTH, 0, rise, concrete);

    const radius = inner + ROW_DEPTH * 0.57;
    const path = stadiumOval(radius);
    const straight = STRENGTH_TRACK.straight;
    const turn = Math.PI * radius;
    const perimeter = 2 * (straight + turn);
    const segments = [
      { length: straight, sections: STRAIGHT_SECTIONS },
      { length: turn, sections: TURN_SECTIONS },
      { length: straight, sections: STRAIGHT_SECTIONS },
      { length: turn, sections: TURN_SECTIONS },
    ];
    let segmentStart = 0;
    for (const { length, sections } of segments) {
      const sectionLength = length / sections;
      const seatCount = Math.floor((sectionLength - AISLE_WIDTH) / SEAT_PITCH);
      const inset = (sectionLength - seatCount * SEAT_PITCH) / 2;
      for (let section = 0; section < sections; section++) {
        for (let index = 0; index < seatCount; index++) {
          const distance = segmentStart + section * sectionLength + inset + (index + 0.5) * SEAT_PITCH;
          const u = distance / perimeter;
          const point = path.getPointAt(u);
          const tangent = path.getTangentAt(u);
          placement.position.set(point.x, rise, -point.y);
          placement.rotation.y = Math.atan2(tangent.y, tangent.x);
          placement.updateMatrix();
          transforms.push(placement.matrix.clone());
        }
      }
      segmentStart += length;
    }
  }

  const bases = new InstancedMesh(new BoxGeometry(0.55, 0.13, 0.45).translate(0, 0.16, 0), seat, transforms.length);
  const backs = new InstancedMesh(new BoxGeometry(0.55, 0.36, 0.13).translate(0, 0.31, -0.19), seat, transforms.length);
  transforms.forEach((matrix, index) => {
    bases.setMatrixAt(index, matrix);
    backs.setMatrixAt(index, matrix);
  });
  bases.receiveShadow = true;
  backs.receiveShadow = true;
  bowl.add(bases, backs);

  ring(back, back + 3.0, 0, top, concrete);
  ring(back + 2.7, back + 3.05, top, 0.95, rail);
  ring(front - 0.24, front, 0, 0.8, rail);
  return bowl;
}
