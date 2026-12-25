import { orderedArenaLanes, type AvatarRecipe } from "@fitness-battle/shared";

export interface SceneRunner {
  mystery?: boolean;
  avatarUrl?: string | null;
  avatar?: AvatarRecipe | null;
  id: string;
  name: string;
  initials: string;
  /** Cumulative values. Index 0 is the shared zero origin. */
  series: number[];
  you?: boolean;
  ghost?: boolean;
}

/** Presentation interpolation. Does not score fitness. */
function rawValueAt(
  runner: SceneRunner,
  time: number,
  extra = 0,
): number {
  const values = runner.series;
  if (values.length === 0) return runner.you ? Math.max(0, extra) : 0;
  const max = Math.max(0, values.length - 1);
  const t = Math.max(0, Math.min(max, time));
  const i = Math.min(Math.max(0, max - 1), Math.floor(t));
  const fraction = values.length === 1 ? 0 : t - i;
  const base =
    values.length === 1
      ? values[0]!
      : values[i]! + (values[i + 1]! - values[i]!) * fraction;
  return base + (runner.you ? Math.max(0, extra) : 0);
}

export function valueAt(runner: SceneRunner, time: number, extra = 0): number {
  return Math.round(rawValueAt(runner, time, extra) * 1000) / 1000;
}

export function worldZ(value: number): number {
  return value === 0 ? 0 : -value * 9;
}

export function trackWindow(
  distance: number,
  span: number,
  pan: number | null,
  overviewPeak?: number,
): { min: number; max: number } {
  if (overviewPeak !== undefined) {
    return { min: 0, max: Math.max(5, Math.ceil(overviewPeak / 5) * 5) };
  }
  const min =
    pan === null ? Math.max(0, distance - span * 0.28) : Math.max(0, pan);
  return { min, max: min + span };
}

export function trackY(
  distance: number,
  min: number,
  max: number,
  height: number,
): number {
  const span = Math.max(0.001, max - min);
  return height - 54 - ((distance - min) / span) * (height - 132);
}

/** Lane index is identity, never rank. You stays in the middle. Ghosts out. */
export function stableLanes<
  T extends { id: string; you?: boolean; ghost?: boolean },
>(runners: readonly T[]): T[] {
  return orderedArenaLanes(runners);
}

export function gapLabel(
  runner: SceneRunner,
  you: SceneRunner,
  time: number,
  extra: number,
  unit: string,
): string {
  const gap =
    Math.round((valueAt(runner, time, extra) - valueAt(you, time, extra)) * 1000) /
    1000;
  if (runner.you) return "Your position";
  if (runner.ghost) {
    return `${Math.abs(gap).toFixed(1)} ${unit} ${gap > 0 ? "ahead of you then" : "behind this week"}`;
  }
  if (Math.abs(gap) < 0.001) return "Level with you";
  return `${Math.abs(gap).toFixed(Math.abs(gap) < 1 ? 2 : 1)} ${unit} ${gap > 0 ? "ahead" : "behind"}`;
}

export function placeAt(
  runners: readonly SceneRunner[],
  id: string,
  time: number,
  extra: number,
): number {
  const runner = runners.find((item) => item.id === id);
  if (!runner || runner.ghost) return 0;
  const mine = rawValueAt(runner, time, extra);
  return (
    1 +
    runners.filter(
      (item) => !item.ghost && rawValueAt(item, time, extra) > mine,
    ).length
  );
}
