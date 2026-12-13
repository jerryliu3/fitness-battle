export type VenueKind = "stadium" | "recovery";

export interface VenueAthleteInput {
  id: string;
  name: string;
  initials: string;
  avatarUrl?: string | null;
  you?: boolean;
  mystery?: boolean;
  /** Numeric score when shared/available; null when missing or private. */
  value: number | null;
}

export const STADIUM_LIGHTNING_PATH = "M 2 -11 L -7 1 L 0 1 L -2 11 L 7 -1 L 0 -1 Z";

export function venuePointsAttr(pts: readonly { sx: number; sy: number }[]): string {
  return pts.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(" ");
}

export function venueOvalPolygonPoints(
  rx: number,
  rz: number,
  y: number,
  camera: VenueCameraState,
  viewport: { width: number; height: number },
  segments = 48,
): string {
  const pts: { sx: number; sy: number }[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(projectVenuePoint(Math.cos(a) * rx, y, Math.sin(a) * rz, camera, viewport));
  }
  return venuePointsAttr(pts);
}

export interface VenueCameraState {
  /** Horizontal orbit angle in radians (-0.85 .. 0.85). */
  yaw: number;
  /** Elevation pitch in radians (0.32 .. 1.05). */
  pitch: number;
  /** Zoom multiplier (0.72 .. 2.2). */
  zoom: number;
  /** World-space pan X / Z offsets. */
  panX: number;
  panZ: number;
}

export const DEFAULT_VENUE_CAMERA: VenueCameraState = {
  yaw: 0.1,
  pitch: 0.62,
  zoom: 1,
  panX: 0,
  panZ: 0,
};

export interface VenueStation {
  id: string;
  slotIndex: number;
  /** Normalized venue coordinates inside the infield/hall rectangle (-1 .. 1). */
  worldX: number;
  worldZ: number;
}

export interface ProjectedVenuePoint {
  sx: number;
  sy: number;
  scale: number;
  depth: number;
}

export interface PlateStackGeometry {
  fullPlates: number;
  partialFraction: number;
  totalUnits: number;
  maxUnits: number;
  heightFraction: number;
}

function hashFnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Staggered diagonal slot coordinates keeping every station inside the green infield or hall floor. */
function generateSlotGrid(count: number): Array<{ worldX: number; worldZ: number }> {
  const cols = count === 1 ? 1 : count <= 4 ? 2 : count <= 9 ? 4 : Math.ceil(Math.sqrt(count * 1.6));
  const rows = Math.max(1, Math.ceil(count / cols));
  const slots: Array<{ worldX: number; worldZ: number }> = [];
  for (let row = 0; row < rows; row++) {
    const zNorm = rows === 1 ? 0 : -0.56 + (row / (rows - 1)) * 1.12;
    const rowShift = rows === 1 ? 0 : row % 2 === 1 ? 0.14 : -0.14;
    for (let col = 0; col < cols; col++) {
      if (slots.length >= count) break;
      const xNorm = cols === 1 ? 0 : -0.72 + (col / (cols - 1)) * 1.44 + rowShift;
      slots.push({
        worldX: Math.max(-0.88, Math.min(0.88, xNorm)),
        worldZ: Math.max(-0.7, Math.min(0.7, zNorm)),
      });
    }
  }
  return slots;
}

/**
 * Deterministic, rank-independent seeded station assignment for every athlete.
 * Preserves existing slots if roster order changes and never moves athletes by rank.
 */
export function assignVenueStations(
  athleteIds: readonly string[],
  roundSeed: string,
): VenueStation[] {
  if (!athleteIds.length) return [];
  const slots = generateSlotGrid(athleteIds.length);
  const slotOrder = slots.map((_, index) => index);
  let state = hashFnv1a(roundSeed || "venue-round") || 1;
  for (let i = slotOrder.length - 1; i > 0; i--) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = slotOrder[i]!;
    slotOrder[i] = slotOrder[j]!;
    slotOrder[j] = tmp;
  }
  const sortedIds = [...athleteIds].sort();
  const slotById = new Map<string, VenueStation>();
  sortedIds.forEach((id, rankIdx) => {
    const slotIndex = slotOrder[rankIdx]!;
    const coords = slots[slotIndex]!;
    slotById.set(id, {
      id,
      slotIndex,
      worldX: coords.worldX,
      worldZ: coords.worldZ,
    });
  });
  return athleteIds.map((id) => slotById.get(id)!);
}

export function clampVenueCamera(camera: Partial<VenueCameraState>): VenueCameraState {
  return {
    yaw: Math.max(-0.85, Math.min(0.85, camera.yaw ?? DEFAULT_VENUE_CAMERA.yaw)),
    pitch: Math.max(0.32, Math.min(1.05, camera.pitch ?? DEFAULT_VENUE_CAMERA.pitch)),
    zoom: Math.max(0.72, Math.min(2.2, camera.zoom ?? DEFAULT_VENUE_CAMERA.zoom)),
    panX: Math.max(-1.2, Math.min(1.2, camera.panX ?? DEFAULT_VENUE_CAMERA.panX)),
    panZ: Math.max(-1.0, Math.min(1.0, camera.panZ ?? DEFAULT_VENUE_CAMERA.panZ)),
  };
}

/** Project a world-space point (x, y up, z forward toward viewer) onto viewport SVG coordinates. */
export function projectVenuePoint(
  worldX: number,
  worldY: number,
  worldZ: number,
  camera: VenueCameraState,
  viewport: { width: number; height: number },
): ProjectedVenuePoint {
  const cosY = Math.cos(camera.yaw);
  const sinY = Math.sin(camera.yaw);
  const x1 = (worldX - camera.panX) * 94;
  const z1 = (worldZ - camera.panZ) * 76;
  const rx = x1 * cosY - z1 * sinY;
  const rz = x1 * sinY + z1 * cosY;

  const cosP = Math.cos(camera.pitch);
  const sinP = Math.sin(camera.pitch);
  const ry = worldY * 100;
  const camY = -ry * cosP + rz * sinP;
  const camDepth = rz * cosP + ry * sinP;

  const focal = 620;
  const dist = Math.max(220, focal + camDepth);
  const persp = (focal / dist) * camera.zoom * Math.min(viewport.width / 380, 1.35);

  return {
    sx: viewport.width / 2 + rx * persp,
    sy: viewport.height * 0.56 + camY * persp,
    scale: persp,
    depth: dist,
  };
}

/** Choose a single shared unit scale across all Strength athletes so tall rounds never clip. */
export function computeSharedStrengthScale(
  values: readonly (number | null)[],
  unitPerPlate = 1,
): { unitPerPlate: number; maxUnits: number } {
  const baseUnit = Number.isFinite(unitPerPlate) && unitPerPlate > 0 ? unitPerPlate : 1;
  const positive = values.filter((v): v is number => v !== null && Number.isFinite(v) && v > 0);
  const maxVal = positive.length ? Math.max(...positive) : 0;
  const units = maxVal / baseUnit;
  // Step up cleanly only for high weekly volumes while preserving uniform ratio across every station.
  const stepUnit = units > 16 ? baseUnit * Math.ceil(units / 10) : baseUnit;
  const maxUnits = Math.max(1, maxVal / stepUnit);
  return { unitPerPlate: stepUnit, maxUnits };
}

/** Exact Olympic plate stack decomposition: floor(S/U) full plates + fractional partial top plate, zero at S=0. */
export function computeStrengthPlateStack(
  score: number | null,
  unitPerPlate: number,
  sharedMaxUnits: number,
): PlateStackGeometry | null {
  const clampedMaxUnits = Number.isFinite(sharedMaxUnits) ? Math.max(1, sharedMaxUnits) : 1;
  if (score === null || !Number.isFinite(score) || score <= 0) {
    return score === 0
      ? { fullPlates: 0, partialFraction: 0, totalUnits: 0, maxUnits: clampedMaxUnits, heightFraction: 0 }
      : null;
  }
  const safeUnit = Number.isFinite(unitPerPlate) && unitPerPlate > 0 ? unitPerPlate : 1;
  const totalUnits = score / safeUnit;
  const fullPlates = Math.floor(totalUnits);
  const partialFraction = Math.max(0, totalUnits - fullPlates);
  return {
    fullPlates,
    partialFraction,
    totalUnits,
    maxUnits: clampedMaxUnits,
    heightFraction: Math.max(0, Math.min(1, totalUnits / clampedMaxUnits)),
  };
}

/** Common recovery battery fill fraction without caps when values are cumulative or > 100. */
export function computeRecoveryFillFraction(
  score: number | null,
  sharedCeiling: number,
): number | null {
  if (score === null || !Number.isFinite(score)) return null;
  if (score <= 0) return 0;
  const ceiling = Number.isFinite(sharedCeiling) ? Math.max(100, sharedCeiling) : 100;
  return Math.max(0, Math.min(1, score / ceiling));
}

export function buildSleepVenueRanked(
  sleepView: {
    nightsLogged: number;
    rows: readonly { id: string; name: string; you?: boolean; score: number; nights?: number }[];
  } | null,
  sleepFrame: { athletes: readonly { id: string; valueAtCursor: number | null }[] } | null,
  timelineFraction: number | null | undefined,
  formatInitials: (name: string) => string,
) {
  if (!sleepView) return [];
  const base = sleepView.rows.map((row) => {
    const scrubbedEntry = sleepFrame?.athletes.find((a) => a.id === row.id);
    const missingSelf = Boolean(row.you && sleepView.nightsLogged === 0);
    const missingPeer = row.nights === 0;
    const rawValue =
      timelineFraction != null && scrubbedEntry
        ? (missingSelf || missingPeer ? null : scrubbedEntry.valueAtCursor)
        : (missingSelf || missingPeer ? null : row.score);
    const value = rawValue !== null && Number.isFinite(rawValue) ? rawValue : null;
    return {
      id: row.id,
      name: row.name,
      initials: formatInitials(row.name),
      you: row.you,
      value: value ?? 0,
      nullableValue: value,
    };
  });
  return [...base].sort((a, b) => b.value - a.value);
}
