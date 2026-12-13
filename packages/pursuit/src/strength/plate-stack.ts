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

/** Build one athlete's station using the same scale as the rest of the field. */
export function createStrengthPlateStack(stack: PlateStackGeometry | null, selected: boolean) {
  const station = new Group();
  const base = new Mesh(
    new CylinderGeometry(0.29, 0.30, 0.055, 64),
    new MeshStandardMaterial({ color: 0x394749, roughness: 0.82 }),
  );
  base.position.y = 0.0275;
  base.castShadow = true;
  base.receiveShadow = true;
  station.add(base);
  if (!stack || stack.totalUnits === 0) return station;

  const plateMaterial = new MeshStandardMaterial({
    color: selected ? 0xd5ad4d : 0x829397,
    roughness: 0.86,
  });
  let top = 0.055;
  const geometry = plateGeometry();
  const addPlate = (fraction: number) => {
    const plate = new Mesh(geometry, plateMaterial);
    plate.position.y = top;
    plate.scale.y = fraction;
    plate.castShadow = true;
    plate.receiveShadow = false;
    station.add(plate);
    top += PLATE_PITCH * fraction;
  };
  for (let i = 0; i < stack.fullPlates; i++) addPlate(1);
  if (stack.partialFraction > 0) addPlate(stack.partialFraction);

  const pinHeight = top - 0.055 + 0.018;
  const pin = new Mesh(
    new CylinderGeometry(0.023, 0.023, pinHeight, 32),
    new MeshStandardMaterial({ color: 0x737d82, metalness: 0.65, roughness: 0.32 }),
  );
  pin.position.y = 0.055 + pinHeight / 2;
  pin.castShadow = true;
  station.add(pin);
  return station;
}
