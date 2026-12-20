import { markLaunch } from "../lib/launch-timing";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, useWindowDimensions } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from "react-native-svg";
import {
  SPLIT_REVEAL_ARROW,
  SPLIT_REVEAL_CUT_RING,
  SPLIT_REVEAL_GOLD,
} from "@fitness-battle/shared/boot";
import { useAppTheme } from "../appearance";
import { useReducedMotionPreference } from "./use-reduced-motion";

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const STRIKE_MS = 450;
const FADE_MS = 200;
const ARTBOARD_SIZE = 320;
const VIEW_BOX = "-160 -160 320 320";

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
});

export function SplitRevealSplash({ ready, onComplete }: { ready: boolean; onComplete: () => void }) {
  const { mode, colors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const launchReducedMotion = useReducedMotion();
  const reduced = useReducedMotionPreference() ?? launchReducedMotion;
  const [foreground, setForeground] = useState(() => AppState.currentState === "active" || AppState.currentState == null);
  const [revealed, setRevealed] = useState(false);
  const elapsed = useSharedValue(0);
  const exit = useSharedValue(0);
  const exiting = useRef(false);
  const completed = useRef(false);
  const complete = useRef(onComplete);
  complete.current = onComplete;

  useEffect(() => {
    markLaunch("splash-mounted");
    const subscription = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);

  const revealClock = useFrameCallback(useCallback(({ timeSincePreviousFrame }) => {
    "worklet";
    if (elapsed.value >= STRIKE_MS) return;
    // Preserve the strike if a startup frame stalls while the destination mounts.
    elapsed.value = Math.min(STRIKE_MS, elapsed.value + Math.min(timeSincePreviousFrame ?? 0, 1000 / 30));
    if (elapsed.value >= STRIKE_MS) scheduleOnRN(setRevealed, true);
  }, [elapsed]), false);

  useEffect(() => {
    if (revealed) {
      markLaunch("strike-finished");
      return;
    }
    if (reduced) {
      elapsed.value = STRIKE_MS;
      setRevealed(true);
      return;
    }
    if (!foreground) return;
    revealClock.setActive(true);
    return () => revealClock.setActive(false);
  }, [elapsed, foreground, reduced, revealClock, revealed]);

  useEffect(() => {
    if (!foreground || !revealed || completed.current || (!ready && !exiting.current)) return;
    exiting.current = true;
    markLaunch("fade-started");
    function finish() {
      if (completed.current) return;
      completed.current = true;
      complete.current();
    }
    if (reduced) {
      finish();
      return;
    }
    exit.value = withTiming(
      1,
      { duration: FADE_MS * (1 - exit.value), easing: Easing.linear, reduceMotion: ReduceMotion.Never },
      (finished) => {
        if (finished) scheduleOnRN(finish);
      },
    );
    return () => cancelAnimation(exit);
  }, [exit, foreground, ready, reduced, revealed]);

  const size = Math.min(265, width * 0.65, height * 0.65);
  const surface = mode === "dark" ? colors.paper : "#fff";
  const mark = mode === "dark" ? colors.ink : "#000";

  const flight = useDerivedValue(() => {
    const t = Math.max(0, Math.min(1, elapsed.value / STRIKE_MS));
    // Ease both ends of the diagonal flight. At rest both paths use the original logo coordinates.
    return { offset: -164 * (1 - t * t * (3 - 2 * t)), opacity: Math.min(1, t * 6) };
  });
  const cutEdge = useDerivedValue(() => {
    // Project the arrow tip (179, 8) onto the strike axis in the centered view box.
    return (179 - 8 + 2 * flight.value.offset) * Math.SQRT1_2 - 12;
  });
  const uncutClip = useAnimatedProps(() => ({ x: cutEdge.value }));
  const cutClip = useAnimatedProps(() => ({ width: 240 + cutEdge.value }));
  const arrowStyle = useAnimatedStyle(() => {
    const translation = flight.value.offset * size / ARTBOARD_SIZE;
    return {
      opacity: flight.value.opacity,
      transform: [{ translateX: translation }, { translateY: -translation }],
    };
  });
  const coverStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.value * exit.value * (3 - 2 * exit.value) }));

  return (
    <Animated.View
      style={[styles.cover, { backgroundColor: surface }, coverStyle]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading Overtaek"
    >
      <Svg width={size} height={size} viewBox={VIEW_BOX} accessible={false}>
        <Defs>
          <ClipPath id="launch-uncut">
            <AnimatedRect x={-123} y={-100} width={350} height={200} transform="rotate(-45)" animatedProps={uncutClip} />
          </ClipPath>
          <ClipPath id="launch-cut">
            <AnimatedRect x={-240} y={-100} width={117} height={200} transform="rotate(-45)" animatedProps={cutClip} />
          </ClipPath>
        </Defs>
        <Circle r={69.35} fill="none" stroke={mark} strokeWidth={24.2} clipPath="url(#launch-uncut)" />
        <G clipPath="url(#launch-cut)">
          <Path d={SPLIT_REVEAL_CUT_RING} fill={mark} transform="translate(-95 -95)" />
        </G>
      </Svg>
      <Animated.View pointerEvents="none" style={[styles.cover, arrowStyle]}>
        <Svg width={size} height={size} viewBox={VIEW_BOX} accessible={false}>
          <Path d={SPLIT_REVEAL_ARROW} fill={SPLIT_REVEAL_GOLD} transform="translate(-95 -95)" />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}
