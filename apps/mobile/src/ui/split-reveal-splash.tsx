import { useEffect, useId, useRef, useState } from "react";
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { advanceSplitReveal, splitRevealSvg, SPLIT_REVEAL_END, SPLIT_REVEAL_HOLD } from "@fitness-battle/shared/boot";
import { useAppTheme } from "../appearance";
import { useReducedMotionPreference } from "./use-reduced-motion";

export function SplitRevealSplash({ ready, onComplete }: { ready: boolean; onComplete: () => void }) {
  const { mode, colors } = useAppTheme();
  const reduced = useReducedMotionPreference();
  const id = "split" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [time, setTime] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const timeRef = useRef(0);
  const latest = useRef({ ready, onComplete });
  latest.current = { ready, onComplete };

  useEffect(() => {
    if (reduced && ready) latest.current.onComplete();
  }, [reduced, ready]);

  useEffect(() => {
    if (reduced !== false) return;
    if (timeRef.current === SPLIT_REVEAL_HOLD && !ready) return;
    setWaiting(false);
    let previous: number | undefined;
    let animation = 0;
    const tick = (now: number) => {
      const delta = previous === undefined ? 0 : now - previous;
      if (previous !== undefined && delta < 24) {
        animation = requestAnimationFrame(tick);
        return;
      }
      previous = now;
      const nextTime = advanceSplitReveal(timeRef.current, Math.min(delta, 50), latest.current.ready);
      timeRef.current = nextTime;
      if (nextTime >= SPLIT_REVEAL_END) {
        latest.current.onComplete();
        return;
      }
      setTime(nextTime);
      if (nextTime === SPLIT_REVEAL_HOLD && !latest.current.ready) {
        // Pause JS-thread SVG updates while waiting so background hydration finishes faster.
        setWaiting(true);
        return;
      }
      animation = requestAnimationFrame(tick);
    };
    const sync = (state: string | null) => {
      cancelAnimationFrame(animation);
      previous = undefined;
      if ((state === "active" || state === null) && !(timeRef.current === SPLIT_REVEAL_HOLD && !latest.current.ready)) {
        animation = requestAnimationFrame(tick);
      }
    };
    const subscription = AppState.addEventListener("change", sync);
    sync(AppState.currentState ?? null);
    return () => { subscription.remove(); cancelAnimationFrame(animation); };
  }, [reduced, ready]);

  const { width, height } = size;
  const scale = width > 0 && height > 0 ? Math.min(1.35, width / 270, height / 440) : 1;
  const displayTime = reduced ? SPLIT_REVEAL_HOLD : time;
  const showSpinner = Boolean((waiting && !ready) || (reduced && !ready));
  const placeholderBg = mode === "dark" ? colors.paper : "#fff";

  return <View style={StyleSheet.absoluteFill} accessible accessibilityRole="progressbar" accessibilityLabel="Loading Overtaek"
    onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
    {width > 0 && height > 0
      ? <SvgXml width={width} height={height} xml={splitRevealSvg(width, height, displayTime, 0, id, mode)} />
      : <View style={[StyleSheet.absoluteFill, { backgroundColor: placeholderBg }]} />}
    {showSpinner && width > 0 && height > 0 ? (
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: Math.max(24, height / 2 - 88 * scale),
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="small" color={colors.ink} accessibilityLabel="Loading your data" />
      </View>
    ) : null}
  </View>;
}
