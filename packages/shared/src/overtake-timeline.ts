import {
  COURSE_PASS_METRE_APPROACH_M,
  COURSE_PASS_METRE_RECOVERY_M,
} from "./course-pass-lateral";
import { easeMotionProgress } from "./liquid-surge-math";
import { type OvertakePlayback, OVERTAKE_PLAYBACK } from "./overtake-playback";

const STEP_MS = 1000 / 120;
const PASS_PEAK_LEAD_METRES = 24;

export type OvertakeKeyframe = [timeMs: number, progress: number, zoom: number];

/** Author the motion once. Both display clocks sample this same curve. */
export function overtakeTimeline(
  metres: number,
  passes: readonly number[],
  playback: OvertakePlayback = OVERTAKE_PLAYBACK,
): OvertakeKeyframe[] {
  const duration = Math.max(1500, 1000 * metres / playback.metresPerSecond);
  const emphasis = (progress: number) =>
    passes.reduce((focus, pass) => {
      const offset = progress * metres - pass + PASS_PEAK_LEAD_METRES;
      const width = offset < 0 ? COURSE_PASS_METRE_APPROACH_M : COURSE_PASS_METRE_RECOVERY_M;
      return Math.max(focus, Math.exp(-((offset / width) ** 2)));
    }, 0);
  const zoomAt = (progress: number) => {
    const focus = emphasis(progress);
    return focus > 0.001 ? focus * playback.zoomBoost : 0;
  };
  const frames: OvertakeKeyframe[] = [[0, 0, zoomAt(0)]];
  let clock = 0;
  let time = 0;
  while (clock < 1) {
    clock = Math.min(
      1,
      clock + STEP_MS / duration / (1 + playback.slowdownWeight * emphasis(easeMotionProgress(clock))),
    );
    time += STEP_MS;
    if (clock >= 1 || Math.round(time / STEP_MS) % 4 === 0) {
      const progress = easeMotionProgress(clock);
      frames.push([time, progress, clock >= 1 ? 0 : zoomAt(progress)]);
    }
  }
  return frames;
}

export function sampleOvertakeTimeline(
  frames: readonly OvertakeKeyframe[],
  value: number,
  axis: 0 | 1 = 0,
): OvertakeKeyframe {
  let lo = 0;
  let hi = frames.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid][axis] <= value) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const distance = b[axis] - a[axis];
  const t = distance > 0 ? Math.max(0, Math.min(1, (value - a[axis]) / distance)) : 0;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}