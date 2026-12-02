import { useEffect, useId, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { advanceSplitReveal, splitRevealSvg, SPLIT_REVEAL_END, SPLIT_REVEAL_HOLD } from "@fitness-battle/shared/boot";
import { useReducedMotionPreference } from "./use-reduced-motion";

export function SplitRevealSplash({ ready, onComplete }: { ready: boolean; onComplete: () => void }) {
  const reduced = useReducedMotionPreference();
  const id = "split" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [frame, setFrame] = useState({ time: 0, pulse: 0 });
  const time = useRef(0);
  const latest = useRef({ ready, onComplete });
  latest.current = { ready, onComplete };

  useEffect(() => {
    if (reduced && ready) latest.current.onComplete();
  }, [reduced, ready]);

  useEffect(() => {
    if (reduced !== false) return;
    let previous: number | undefined;
    let held = 0;
    let animation = 0;
    const tick = (now: number) => {
      const delta = previous === undefined ? 0 : now-previous;
      if (previous !== undefined && delta < 24) {
        animation = requestAnimationFrame(tick);
        return;
      }
      previous = now;
      time.current = advanceSplitReveal(time.current, Math.min(delta, 50), latest.current.ready);
      if (time.current >= SPLIT_REVEAL_END) {
        latest.current.onComplete();
        return;
      }
      held = time.current === SPLIT_REVEAL_HOLD ? held + delta : 0;
      setFrame({ time: time.current, pulse: (1-Math.cos(held*Math.PI/700))/2 });
      animation = requestAnimationFrame(tick);
    };
    const sync = (state: string | null) => {
      cancelAnimationFrame(animation);
      previous = undefined;
      if (state === "active" || state === null) animation = requestAnimationFrame(tick);
    };
    const subscription = AppState.addEventListener("change", sync);
    sync(AppState.currentState ?? null);
    return () => { subscription.remove(); cancelAnimationFrame(animation); };
  }, [reduced]);

  const { width, height } = size;
  return <View style={StyleSheet.absoluteFill} accessible accessibilityRole="progressbar" accessibilityLabel="Loading Overtaek"
    onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
    {width > 0 && height > 0
      ? <SvgXml xml={splitRevealSvg(width, height, reduced ? SPLIT_REVEAL_HOLD : frame.time, frame.pulse, id)} />
      : <View style={[StyleSheet.absoluteFill, { backgroundColor: "#fff" }]} />}
  </View>;
}
