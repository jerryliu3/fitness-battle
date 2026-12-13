import { Group } from "three";
import {
  assignVenueStations,
  computeSharedStrengthScale,
  computeStrengthPlateStack,
  type VenueAthleteInput,
} from "@fitness-battle/shared";
import { createStrengthPlateStack } from "./plate-stack";
import { STRENGTH_TRACK } from "./stadium-floor";

const AVAILABLE_WIDTH = 150;
const AVAILABLE_DEPTH = 64;
const MAX_COLUMN_SPACING = 36;
const MAX_ROW_SPACING = 35;

export function strengthStationLayout(ids: readonly string[], roundSeed: string) {
  const count = ids.length;
  if (!count) return [];
  const columns = Math.min(count, Math.ceil(Math.sqrt(count * 1.65)));
  const rows = Math.ceil(count / columns);
  const columnSpacing = Math.min(MAX_COLUMN_SPACING, AVAILABLE_WIDTH / (columns + 0.5));
  const rowSpacing = Math.min(MAX_ROW_SPACING, AVAILABLE_DEPTH / rows);
  // Plates act as score markers at stadium scale. Keep that magnification uniform across the field.
  const scale = Math.min(19, Math.min(columnSpacing, rowSpacing) / 0.95);
  const stationRadius = 0.30 * scale;
  const usableRadius = STRENGTH_TRACK.innerRadius - stationRadius - 1;
  const slots = Array.from({ length: rows }, (_, row) => {
    const perRow = Math.floor(count / rows) + Number(row < count % rows);
    // Offset adjacent bands so a near station sits between the stations behind it.
    const stagger = rows === 1 ? 0 : (row % 2 === 0 ? -0.25 : 0.25) + (perRow % 2 === columns % 2 ? 0 : -0.5);
    return Array.from({ length: perRow }, (_, column) => {
      const z = (row - (rows - 1) / 2) * rowSpacing
        + (perRow === 1 ? 0 : (column % 2 === 0 ? -0.08 : 0.08) * rowSpacing);
      // Leave clearance inside the curved ends of the infield.
      const xLimit = STRENGTH_TRACK.straight / 2 + Math.sqrt(Math.max(0, usableRadius ** 2 - z ** 2));
      const x = (column - (perRow - 1) / 2 + stagger) * columnSpacing;
      return { x: Math.max(-xLimit, Math.min(xLimit, x)), z };
    });
  }).flat();

  return assignVenueStations(ids, roundSeed).map(({ id, slotIndex }) => ({
    id,
    ...slots[slotIndex]!,
    scale,
  }));
}

/** Composes the existing plate mesh and round-wide score scale at each infield station. */
export function createStrengthStadiumStations(
  athletes: readonly VenueAthleteInput[],
  roundSeed: string,
  selectedId: string | null,
) {
  const group = new Group();
  const { unitPerPlate, maxUnits } = computeSharedStrengthScale(athletes.map(athlete => athlete.value));
  const layout = strengthStationLayout(athletes.map(athlete => athlete.id), roundSeed);
  const stations = athletes.map((athlete, index) => {
    const { x, z, scale } = layout[index]!;
    const stack = computeStrengthPlateStack(athlete.value, unitPerPlate, maxUnits);
    const object = createStrengthPlateStack(stack, athlete.id === selectedId);
    object.position.set(x, 0, z);
    object.scale.setScalar(scale);
    group.add(object);
    return { athlete, object };
  });
  return { group, stations, unitPerPlate };
}
