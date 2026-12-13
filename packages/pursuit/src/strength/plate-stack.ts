import {
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Vector2,
} from "three";
import type { PlateStackGeometry } from "@fitness-battle/shared";

const RADIUS = 0.23;
const BORE = 0.033;
const PLATE_THICKNESS = 0.078;
const PLATE_PITCH = PLATE_THICKNESS / 0.94;

/** A flat, beveled bumper plate with an open center bore. Dimensions are in metres. */
function plateGeometry() {
  const thickness = PLATE_THICKNESS;
  const edge = 0.008;
  return new LatheGeometry([
    new Vector2(BORE + edge, 0),
    new Vector2(RADIUS - edge, 0),
    new Vector2(RADIUS, edge),
    new Vector2(RADIUS, thickness - edge),
    new Vector2(RADIUS - edge, thickness),
    new Vector2(BORE + edge, thickness),
    new Vector2(BORE, thickness - edge),
    new Vector2(BORE, edge),
    new Vector2(BORE + edge, 0),
  ], 64);
}

/** Owns one station's meshes and reuses them as the replay cursor changes. */
export function createStrengthPlateStation() {
  const object = new Group();
  const baseHeight = 0.055;
  const base = new Mesh(
    new CylinderGeometry(0.29, 0.30, baseHeight, 64),
    new MeshStandardMaterial({ color: 0x394749, roughness: 0.82 }),
  );
  base.position.y = baseHeight / 2;
  base.castShadow = true;
  base.receiveShadow = true;
  object.add(base);

  const geometry = plateGeometry();
  const material = new MeshStandardMaterial({ roughness: 0.86 });
  const plates: Mesh[] = [];
  const pin = new Mesh(
    new CylinderGeometry(0.023, 0.023, 1, 32),
    new MeshStandardMaterial({ color: 0x737d82, metalness: 0.65, roughness: 0.32 }),
  );
  pin.castShadow = true;
  let activePlates = 0;

  function update(stack: PlateStackGeometry | null, selected: boolean) {
    material.color.setHex(selected ? 0xd5ad4d : 0x829397);
    const full = stack?.fullPlates ?? 0;
    const remainder = stack?.partialFraction ?? 0;
    const count = full + Number(remainder > 0);
    for (let i = 0; i < count; i++) {
      let plate = plates[i];
      if (!plate) {
        plate = new Mesh(geometry, material);
        plate.castShadow = true;
        plates.push(plate);
        object.add(plate);
      }
      plate.position.y = baseHeight + i * PLATE_PITCH;
      plate.scale.y = i < full ? 1 : remainder;
      plate.visible = true;
    }
    for (let i = count; i < activePlates; i++) plates[i]!.visible = false;
    activePlates = count;
    if (count && pin.parent !== object) object.add(pin);
    const pinHeight = (full + remainder) * PLATE_PITCH + 0.018;
    pin.visible = count > 0;
    pin.scale.y = pinHeight;
    pin.position.y = baseHeight + pinHeight / 2;
  }

  function dispose() {
    base.geometry.dispose();
    base.material.dispose();
    geometry.dispose();
    material.dispose();
    pin.geometry.dispose();
    pin.material.dispose();
  }
  return { object, update, dispose };
}

export function createStrengthPlateStack(stack: PlateStackGeometry | null, selected: boolean) {
  const station = createStrengthPlateStation();
  station.update(stack, selected);
  return station.object;
}
