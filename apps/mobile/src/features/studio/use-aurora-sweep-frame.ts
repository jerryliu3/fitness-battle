import {
  type AuroraSweepFrame,
  homeRhythmAuroraSweepFrame,
} from "@fitness-battle/shared";
import { useEffect, useState } from "react";

const IDLE: AuroraSweepFrame = { u: 0, opacity: 0, active: false };

export function useAuroraSweepFrame(active: boolean): AuroraSweepFrame {
  const [frame, setFrame] = useState<AuroraSweepFrame>(IDLE);

  useEffect(() => {
    if (!active) {
      setFrame(IDLE);
      return;
    }
    const t0 = performance.now();
    let id = 0;
    const tick = () => {
      setFrame(homeRhythmAuroraSweepFrame(performance.now() - t0));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [active]);

  return frame;
}