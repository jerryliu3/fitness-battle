import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { advanceSplitReveal, splitRevealSvg, SPLIT_REVEAL_END, SPLIT_REVEAL_HOLD } from "@fitness-battle/shared/boot";
import { useAppearanceMode } from "@/theme/appearance-provider";

export function SplitRevealSplash({ ready, onComplete }: { ready: boolean; onComplete: () => void }) {
  const mode = useAppearanceMode();
  const reduced = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const id = "split" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [frame, setFrame] = useState({ time: 0, pulse: 0 });
  const time = useRef(0);
  const latest = useRef({ ready, onComplete });
  latest.current = { ready, onComplete };

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let animation = 0;
    let previous: number | undefined;
    let held = 0;
    const tick = (now: number) => {
      const delta = previous === undefined ? 0 : Math.min(now-previous, 32);
      previous = now;
      if (reduced && latest.current.ready) {
        latest.current.onComplete();
        return;
      }
      time.current = reduced ? SPLIT_REVEAL_HOLD : advanceSplitReveal(time.current, delta, latest.current.ready);
      if (time.current >= SPLIT_REVEAL_END) {
        latest.current.onComplete();
        return;
      }
      held = time.current === SPLIT_REVEAL_HOLD && !reduced ? held + delta : 0;
      const pulse = (1-Math.cos(held*Math.PI/700))/2;
      const next = { time: time.current, pulse };
      setFrame(previous => previous.time === next.time && previous.pulse === next.pulse ? previous : next);
      animation = requestAnimationFrame(tick);
    };
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [reduced]);

  const { width, height } = size;
  const placeholderBg = mode === "dark" ? "#0b0c10" : "#fff";
  return <div ref={root} role="status" aria-label="Loading Overtaek" style={{ position: "absolute", inset: 0, background: width && height ? undefined : placeholderBg }}
    dangerouslySetInnerHTML={width && height ? { __html: splitRevealSvg(width, height, frame.time, frame.pulse, id, mode) } : undefined} />;
}
