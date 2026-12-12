import { useLayoutEffect, useRef, useState } from "react";
import type { ArenaSceneLane, RaceCourse } from "@fitness-battle/shared";

const TRANSITION_MS = 110;
const REST_THRESHOLD = 0.001;
const MAX_STEPS_PER_MS = 0.8;

/** The map, trail and markers share one presentation position per athlete. */
export function useCourseReplayMotion(course: RaceCourse, targets: ArenaSceneLane[], enabled: boolean) {
  const [displayed, setDisplayed] = useState(targets);
  const current = useRef({ course, lanes: targets, enabled });
  const target = useRef(targets);
  const running = useRef(false);
  const start = useRef<(() => void) | undefined>(undefined);

  useLayoutEffect(() => { target.current = targets; }, [targets]);

  useLayoutEffect(() => {
    current.current = { course, lanes: target.current, enabled };
    setDisplayed(target.current);
    if (!enabled) return;

    let raf = 0;
    let previousTime: number | undefined;
    const tick = (now: number) => {
      const delta = Math.min(48, Math.max(1, now - (previousTime ?? now - 16)));
      previousTime = now;
      const weight = 1 - Math.exp(-delta / (TRANSITION_MS / 3));
      const previous = new Map(current.current.lanes.map(lane => [lane.id, lane.value]));
      let moving = false;
      const lanes = target.current.map(lane => {
        const value = previous.get(lane.id) ?? lane.value;
        if (Math.abs(lane.value - value) <= REST_THRESHOLD) return lane;
        moving = true;
        const distance = lane.value - value;
        const step = Math.sign(distance) * Math.min(Math.abs(distance) * weight, delta * MAX_STEPS_PER_MS);
        return { ...lane, value: value + step };
      });
      current.current = { course, lanes, enabled: true };
      setDisplayed(lanes);
      if (moving) raf = requestAnimationFrame(tick);
      else {
        running.current = false;
        previousTime = undefined;
      }
    };
    start.current = () => {
      if (running.current) return;
      running.current = true;
      raf = requestAnimationFrame(tick);
    };
    return () => {
      cancelAnimationFrame(raf);
      running.current = false;
      start.current = undefined;
    };
  }, [course, enabled]);

  useLayoutEffect(() => {
    if (enabled) start.current?.();
  }, [enabled, targets]);

  // Returning from a scrub must start at its final position, not the previous playback sample.
  return enabled && current.current.enabled && current.current.course === course ? displayed : targets;
}
