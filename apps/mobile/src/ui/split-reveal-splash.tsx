import { markLaunch } from "../lib/launch-timing";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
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

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const STRIKE_MS = 800;
const RING_DRAW_MS = 350;
const RING_RADIUS = 69.35;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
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

export function SplitRevealSplash({
  fadeOut,
  onComplete,
}: {
  fadeOut: boolean;
  onComplete: () => void;
}) {
  const { mode, colors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const launchReducedMotion = useReducedMotion();
  const reduced = useReducedMotionPreference() ?? launchReducedMotion;
  const [revealed, setRevealed] = useState(reduced);
  const elapsed = useSharedValue(reduced ? STRIKE_MS : 0);
  const exit = useSharedValue(0);
  const exiting = useRef(false);
  const frameCount = useSharedValue(0);
  const completed = useRef(false);
  const complete = useRef(onComplete);
  complete.current = onComplete;

  useEffect(() => {
    markLaunch("splash-mounted");
  }, []);

  const finish = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    complete.current();
  }, []);

  const revealClock = useFrameCallback(
    useCallback(({ timeSincePreviousFrame }) => {
      "worklet";
      if (elapsed.value >= STRIKE_MS) return;
      frameCount.value += 1;
      const delta = timeSincePreviousFrame ?? (elapsed.value === 0 ? 1000 / 60 : 0);
      elapsed.value = Math.min(STRIKE_MS, elapsed.value + Math.min(delta, 1000 / 30));
      if (elapsed.value >= STRIKE_MS) scheduleOnRN(setRevealed, true);
    }, [elapsed, frameCount]),
    false,
  );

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
    let seenFrames = frameCount.value;
    revealClock.setActive(true);
    // Only advance on the JS timer if the UI-thread frame callback has stalled.
    const fallback = setInterval(() => {
      if (frameCount.value !== seenFrames) {
        seenFrames = frameCount.value;
        return;
      }
      elapsed.value = Math.min(STRIKE_MS, elapsed.value + 100);
      if (elapsed.value >= STRIKE_MS) {
        setRevealed(true);
        clearInterval(fallback);
      }
    }, 100);
    return () => {
      revealClock.setActive(false);
      clearInterval(fallback);
    };
  }, [elapsed, frameCount, reduced, revealClock, revealed]);

  useEffect(() => {
    if (!revealed || completed.current || (!fadeOut && !exiting.current)) return;
    exiting.current = true;
    markLaunch("fade-started");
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
    const fadeFallback = setTimeout(finish, FADE_MS + 100);
    return () => {
      cancelAnimation(exit);
      clearTimeout(fadeFallback);
    };
  }, [exit, fadeOut, finish, reduced, revealed]);

  const size = Math.min(265, width * 0.65, height * 0.65);
  const surface = mode === "dark" ? colors.paper : "#fff";
  const mark = mode === "dark" ? colors.ink : "#000";

  const scale = size / ARTBOARD_SIZE || 1;
  const startOffset = -Math.min(width / (2 * scale) + 84, height / (2 * scale) + 87) - 8;
  const flightOffset = useDerivedValue(() => {
    const t = Math.max(0, Math.min(1, (elapsed.value - RING_DRAW_MS) / (STRIKE_MS - RING_DRAW_MS)));
    return startOffset * (1 - t) ** 2;
  });
  const cutEdge = useDerivedValue(() =>
    Math.max(-240, (179 - 8 + 2 * flightOffset.value) * Math.SQRT1_2 - 12),
  );
  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_LENGTH * (1 - Math.min(1, elapsed.value / RING_DRAW_MS)),
    strokeOpacity: elapsed.value > 0 ? 1 : 0,
  }));
  const uncutClip = useAnimatedProps(() => ({ x: cutEdge.value }));
  const cutClip = useAnimatedProps(() => ({ width: 240 + cutEdge.value }));
  const arrowStyle = useAnimatedStyle(() => {
    const translation = flightOffset.value * scale;
    return {
      opacity: elapsed.value > RING_DRAW_MS ? 1 : 0,
      transform: [{ translateX: translation }, { translateY: -translation }],
    };
  });
  const coverStyle = useAnimatedStyle(() => ({
    opacity: 1 - exit.value * exit.value * (3 - 2 * exit.value),
  }));

  return (
    <Animated.View
      style={[styles.cover, { backgroundColor: surface }, coverStyle]}
      pointerEvents="auto"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading Overtaek"
    >
      <Svg width={size} height={size} viewBox={VIEW_BOX} accessible={false}>
        <Defs>
          <ClipPath id="launch-uncut">
            <AnimatedRect x={-240} y={-100} width={350} height={200} transform="rotate(-45)" animatedProps={uncutClip} />
          </ClipPath>
          <ClipPath id="launch-cut">
            <AnimatedRect x={-240} y={-100} width={0} height={200} transform="rotate(-45)" animatedProps={cutClip} />
          </ClipPath>
        </Defs>
        <G clipPath="url(#launch-uncut)">
          <AnimatedCircle
            r={RING_RADIUS}
            fill="none"
            stroke={mark}
            strokeWidth={24.2}
            strokeDasharray={[RING_LENGTH, RING_LENGTH]}
            rotation={-90}
            animatedProps={ringProps}
          />
        </G>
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