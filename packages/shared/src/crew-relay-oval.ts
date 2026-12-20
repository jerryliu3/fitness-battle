import type { CrewRelayModel } from "./compete/crew-relay";
import { crewVenueRouteProgress } from "./compete/crew-relay";

export const OVAL_VIEWBOX_WIDTH = 320;
export const OVAL_VIEWBOX_HEIGHT = 176;
const CX = 160;
const CY = 84;
const TILT_RAD = -0.18;
const COS_T = Math.cos(TILT_RAD);
const SIN_T = Math.sin(TILT_RAD);
const START_ANGLE = -Math.PI * 0.66;

export interface OvalPoint {
  x: number;
  y: number;
}

export interface OvalPin {
  id: string;
  name: string;
  value: number;
  x: number;
  y: number;
  fraction: number;
  color: string;
}

export function ovalTrackPoint(t: number, rx = 114, ry = 50, dy = 0): OvalPoint {
  const angle = START_ANGLE + t * Math.PI * 2;
  const lx = Math.cos(angle) * rx;
  const ly = Math.sin(angle) * ry;
  return {
    x: Number((CX + lx * COS_T - ly * SIN_T).toFixed(1)),
    y: Number((CY + lx * SIN_T + ly * COS_T + dy).toFixed(1)),
  };
}

export function ovalClosedPath(rx: number, ry: number, dy = 0, steps = 64): string {
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const pt = ovalTrackPoint(i / steps, rx, ry, dy);
    pts.push(`${i === 0 ? "M" : "L"}${pt.x} ${pt.y}`);
  }
  return `${pts.join(" ")} Z`;
}

export function ovalArcPath(
  startFraction: number,
  endFraction: number,
  rx = 114,
  ry = 50,
  steps = 40,
): string {
  const a = Math.max(0, Math.min(1, startFraction));
  const b = Math.max(a, Math.min(1, endFraction));
  if (b - a <= 0.002) return "";
  const count = Math.max(4, Math.ceil((b - a) * steps));
  const pts: string[] = [];
  for (let i = 0; i <= count; i++) {
    const t = a + ((b - a) * i) / count;
    const pt = ovalTrackPoint(t, rx, ry, 0);
    pts.push(`${i === 0 ? "M" : "L"}${pt.x} ${pt.y}`);
  }
  return pts.join(" ");
}

export interface CrewOvalTrackScene {
  outerDeckShadowPath: string;
  outerDeckPath: string;
  laneMidPath: string;
  innerCutoutPath: string;
  progressFraction: number;
  progressPath: string;
  finishInner: OvalPoint;
  finishOuter: OvalPoint;
  pins: OvalPin[];
}

export function buildCrewOvalScene(
  model: CrewRelayModel,
  target: number | null,
): CrewOvalTrackScene {
  const progressFraction =
    target != null && target > 0
      ? crewVenueRouteProgress({ ...model, target })
      : model.total > 0
        ? Math.min(0.82, 0.12 + Math.log10(1 + model.total) * 0.14)
        : 0;

  const progressPath = ovalArcPath(0, progressFraction, 114, 50);

  // Place pins along cumulative progress, preserving small minimum separation on zero/tied members
  const rawCount = model.segments.length;
  const activeSegments = model.segments.filter((s) => s.value > 0);
  const scale = target && target > 0 ? target : Math.max(1, model.total * 1.25);

  let cumulative = 0;
  const sortedForTrack = [...model.segments].sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
  const rawPositions = new Map<string, number>();

  for (const seg of sortedForTrack) {
    if (seg.value > 0) {
      cumulative += seg.value;
      const t = Math.min(0.95, Math.max(0.04, cumulative / scale));
      rawPositions.set(seg.id, t);
    }
  }

  // Spread inactive or overlapping pins cleanly near start apron / ahead of 0
  let fallbackIndex = 0;
  const usedPositions: number[] = [];
  const pins: OvalPin[] = sortedForTrack.map((seg) => {
    let t = rawPositions.get(seg.id);
    if (t === undefined) {
      const slot = (fallbackIndex + 1) / Math.max(2, rawCount - activeSegments.length + 1);
      t = 0.88 - slot * 0.22;
      fallbackIndex += 1;
    } else {
      for (const prev of usedPositions) {
        if (Math.abs(t - prev) < 0.055) {
          t = Math.min(0.96, prev + 0.055);
        }
      }
    }
    usedPositions.push(t);
    const pt = ovalTrackPoint(t, 114, 50, 0);
    return {
      id: seg.id,
      name: seg.name,
      value: seg.value,
      x: pt.x,
      y: pt.y,
      fraction: t,
      color: seg.color,
    };
  });

  return {
    outerDeckShadowPath: ovalClosedPath(136, 63, 9),
    outerDeckPath: ovalClosedPath(136, 63, 0),
    laneMidPath: ovalClosedPath(114, 50, 0),
    innerCutoutPath: ovalClosedPath(92, 37, 0),
    progressFraction,
    progressPath,
    finishInner: ovalTrackPoint(0, 92, 37, 0),
    finishOuter: ovalTrackPoint(0, 136, 63, 0),
    pins,
  };
}
