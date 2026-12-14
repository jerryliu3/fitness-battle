import {
  BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry,
} from "three";

function mat(color: number, roughness = 0.86) {
  return new MeshStandardMaterial({ color, roughness });
}

const unitBox = new BoxGeometry();

function box(parent: Group, material: MeshStandardMaterial, width: number, height: number, depth: number, x: number, y: number, z: number) {
  const mesh = new Mesh(unitBox, material);
  mesh.scale.set(width, height, depth);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Low clubhouse pavilion facing the shared track. */
export function createCrewClubhouse() {
  const pavilion = new Group();
  const concrete = mat(0xc1c4b1);
  const plaster = mat(0xe0e3d5);
  const zinc = mat(0xb3c0b6);
  const seams = mat(0x899a91);
  const frame = mat(0x566a62);
  const glass = mat(0x628783, 0.38);
  const shadow = mat(0x3a514c);
  const timber = mat(0xa88e68);

  box(pavilion, concrete, 6.95, 0.22, 3.58, 0, 0.11, 0);
  box(pavilion, plaster, 6.52, 1.68, 3.13, 0, 1.05, -0.04);
  box(pavilion, glass, 6.19, 1.15, 0.04, 0, 1.1, 1.54);
  box(pavilion, glass, 0.04, 1.04, 2.48, -3.27, 1.12, -0.1);
  box(pavilion, glass, 0.04, 1.04, 2.48, 3.27, 1.12, -0.1);
  box(pavilion, shadow, 1.24, 1.35, 0.055, 0, 0.97, 1.574);
  box(pavilion, glass, 1.03, 1.16, 0.035, 0, 1.02, 1.61);
  box(pavilion, timber, 0.025, 0.32, 0.035, 0.25, 0.98, 1.64);

  for (const x of [-3.12, -2.11, -1.05, -0.55, 0.55, 1.05, 2.11, 3.12]) {
    box(pavilion, frame, 0.075, 1.22, 0.075, x, 1.1, 1.57);
  }
  for (const x of [-3.28, 3.28]) {
    for (const z of [-1.34, -0.52, 0.31, 1.15]) box(pavilion, frame, 0.075, 1.11, 0.075, x, 1.12, z);
  }
  box(pavilion, plaster, 6.72, 0.13, 3.2, 0, 1.71, 0);
  box(pavilion, frame, 6.68, 0.07, 0.08, 0, 0.52, 1.58);

  // A shallow standing-seam roof with deep eaves and two stepped volumes.
  const roof = new Group();
  roof.position.set(0, 1.95, 0);
  roof.rotation.x = -0.1;
  box(roof, zinc, 7.24, 0.19, 3.69, 0, 0, 0);
  box(roof, plaster, 7.29, 0.07, 0.065, 0, 0.015, 1.83);
  for (let i = -6; i <= 6; i++) box(roof, seams, 0.025, 0.023, 3.55, i * 0.51, 0.104, 0);
  pavilion.add(roof);
  box(pavilion, zinc, 5.9, 0.14, 1.75, 0.31, 2.12, -0.85);
  box(pavilion, frame, 1.35, 0.035, 0.65, -1.62, 2.197, -0.81);
  box(pavilion, concrete, 3.2, 0.09, 0.64, 0, 0.05, 1.98);
  return pavilion;
}

/** Landscape modules sit outside the member path rather than obscuring it. */
export function createCrewLandscape() {
  const landscape = new Group();
  const wood = mat(0xa08057);
  const steel = mat(0x55645c);
  const bark = mat(0x7d7358);
  const leaves = [mat(0x7b976a), mat(0x8da476), mat(0x648868)];
  for (const x of [-2.8, 2.75]) {
    box(landscape, wood, 1.1, 0.09, 0.32, x, 0.27, 2.42);
    box(landscape, wood, 1.1, 0.25, 0.07, x, 0.46, 2.29);
    for (const dx of [-0.4, 0.4]) box(landscape, steel, 0.07, 0.27, 0.27, x + dx, 0.13, 2.43);
  }
  const trunk = new CylinderGeometry(0.07, 0.09, 0.88, 10);
  const canopy = new SphereGeometry(0.45, 14, 10);
  const plantings = [[-4.1, -2.5], [-4.2, 1.3], [3.96, -2.24], [4.15, 0.82], [2.42, -2.85]];
  plantings.forEach(([x, z], index) => {
    const stem = new Mesh(trunk, bark);
    stem.position.set(x!, 0.44, z!);
    stem.castShadow = true;
    landscape.add(stem);
    const crown = new Mesh(canopy, leaves[index % leaves.length]);
    crown.scale.setScalar(index % 2 === 0 ? 1.12 : 0.88);
    crown.scale.y *= 1.25;
    crown.position.set(x!, 1.1, z!);
    crown.castShadow = true;
    landscape.add(crown);
  });
  return landscape;
}
