import { Group } from "three";
import {
  assignVenueStations,
  computeSharedStrengthScale,
  computeStrengthPlateStack,
  type VenueAthleteInput,
} from "@fitness-battle/shared";
import { createStrengthPlateStation } from "./plate-stack";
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

/** Keeps athlete meshes mounted while the replay changes their values. */
export function createStrengthStadiumField() {
  const group = new Group();
  const stations = new Map<string, ReturnType<typeof createStrengthPlateStation>>();

  function update(
    athletes: readonly VenueAthleteInput[],
    roundSeed: string,
    selectedId: string | null,
    referenceMax = 0,
  ) {
    const { unitPerPlate, maxUnits } = computeSharedStrengthScale([referenceMax, ...athletes.map(athlete => athlete.value)]);
    const layout = strengthStationLayout(athletes.map(athlete => athlete.id), roundSeed);
    const ids = new Set(athletes.map(athlete => athlete.id));
    for (const [id, station] of stations) {
      if (ids.has(id)) continue;
      group.remove(station.object);
      station.dispose();
      stations.delete(id);
    }
    return athletes.map((athlete, index) => {
      const { x, z, scale } = layout[index]!;
      let station = stations.get(athlete.id);
      if (!station) {
        station = createStrengthPlateStation();
        group.add(station.object);
        stations.set(athlete.id, station);
      }
      station.object.position.set(x, 0, z);
      station.object.scale.setScalar(scale);
      station.update(computeStrengthPlateStack(athlete.value, unitPerPlate, maxUnits), athlete.id === selectedId);
      return { athlete, object: station.object };
    });
  }

  function dispose() {
    stations.forEach(station => station.dispose());
    stations.clear();
    group.clear();
  }
  return { group, update, dispose };
}
