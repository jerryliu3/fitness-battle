import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { SvgXml } from "react-native-svg";
import {
  splitRevealSvg,
  SPLIT_REVEAL_LAUNCH_BREATHE_AFTER_MS,
  SPLIT_REVEAL_LAUNCH_FADE_MS,
  SPLIT_REVEAL_LAUNCH_LOCKUP_MS,
  SPLIT_REVEAL_LAUNCH_STRIKE_AT,
  SPLIT_REVEAL_LAUNCH_STRIKE_MS,
} from "@fitness-battle/shared/boot";
import { useAppTheme } from "../appearance";

const SPLASH_SVG_ID = "overtaek-boot-splash";

export function SplitRevealSplash({ ready, onComplete }: { ready: boolean; onComplete: () => void }) {
  const { mode, colors } = useAppTheme();
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width ?? 0, height: window.height ?? 0 });
  const [breathe, setBreathe] = useState(false);
  const time = useSharedValue(0);
  const shellOpacity = useSharedValue(1);
  const pulse = useSharedValue(0);
  const [frame, setFrame] = useState({ time: 0, pulse: 0 });
  const latest = useRef({ ready, onComplete });
  latest.current = { ready, onComplete };
  const controls = useRef<{ resumeExit: () => void }>({ resumeExit: () => {} });

  useAnimatedReaction(
    () => ({ time: time.value, pulse: pulse.value }),
    (next, prev) => {
      if (prev && next.time === prev.time && next.pulse === prev.pulse) return;
      scheduleOnRN(setFrame, next);
    },
  );

  useEffect(() => {
    let disposed = false;
    let running = false;
    let completed = false;
    let reduced = false;
    let preferenceChanged = false;
    let phase: "strike" | "wait" | "fade" = "strike";
    let strikeDone = false;
    let progressMs = 0;
    let activeSince: number | null = null;
    const mountedAt = Date.now();
    let breatheTimer: ReturnType<typeof setTimeout> | null = null;
    let lockupTimer: ReturnType<typeof setTimeout> | null = null;

    function finish() {
      cancelAnimation(time);
      cancelAnimation(shellOpacity);
      cancelAnimation(pulse);
      running = false;
      activeSince = null;
      if (breatheTimer) clearTimeout(breatheTimer);
      if (lockupTimer) clearTimeout(lockupTimer);
      if (!disposed && !completed) {
        completed = true;
        latest.current.onComplete();
      }
    }

    function beginFade() {
      if (disposed || completed || !strikeDone || phase === "fade") return;
      phase = "fade";
      setBreathe(false);
      if (breatheTimer) clearTimeout(breatheTimer);
      cancelAnimation(pulse);
      pulse.value = 0;
      shellOpacity.value = withTiming(
        0,
        { duration: SPLIT_REVEAL_LAUNCH_FADE_MS, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never },
        (finished) => {
          "worklet";
          if (finished) scheduleOnRN(finish);
        },
      );
    }

    function beginWait() {
      if (disposed || completed) return;
      phase = "wait";
      const elapsed = Date.now() - mountedAt;
      const delay = Math.max(0, SPLIT_REVEAL_LAUNCH_BREATHE_AFTER_MS - elapsed);
      if (breatheTimer) clearTimeout(breatheTimer);
      breatheTimer = setTimeout(() => {
        if (!disposed && phase === "wait" && !latest.current.ready) setBreathe(true);
      }, delay);
      if (latest.current.ready) beginFade();
    }

    function afterLockup() {
      lockupTimer = null;
      if (disposed || completed) return;
      if (latest.current.ready) beginFade();
      else beginWait();
    }

    function onStrikeDone() {
      running = false;
      activeSince = null;
      strikeDone = true;
      progressMs = SPLIT_REVEAL_LAUNCH_STRIKE_AT;
      time.value = SPLIT_REVEAL_LAUNCH_STRIKE_AT;
      if (disposed || completed) return;
      if (lockupTimer) clearTimeout(lockupTimer);
      lockupTimer = setTimeout(afterLockup, SPLIT_REVEAL_LAUNCH_LOCKUP_MS);
    }

    function startStrike() {
      if (disposed || completed) return;
      if (reduced) {
        cancelAnimation(time);
        strikeDone = true;
        progressMs = SPLIT_REVEAL_LAUNCH_STRIKE_AT;
        time.value = SPLIT_REVEAL_LAUNCH_STRIKE_AT;
        if (latest.current.ready) beginFade();
        else beginWait();
        return;
      }
      if (running || AppState.currentState !== "active") return;
      const remaining = Math.max(0, SPLIT_REVEAL_LAUNCH_STRIKE_AT - progressMs);
      if (remaining === 0) {
        onStrikeDone();
        return;
      }
      running = true;
      activeSince = Date.now();
      const duration =
        progressMs === 0
          ? SPLIT_REVEAL_LAUNCH_STRIKE_MS
          : (remaining / SPLIT_REVEAL_LAUNCH_STRIKE_AT) * SPLIT_REVEAL_LAUNCH_STRIKE_MS;
      time.value = withTiming(
        SPLIT_REVEAL_LAUNCH_STRIKE_AT,
        { duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
        (finished) => {
          "worklet";
          if (finished) scheduleOnRN(onStrikeDone);
        },
      );
    }

    controls.current.resumeExit = () => {
      if (disposed || completed) return;
      if (reduced) {
        finish();
        return;
      }
      if (!strikeDone) return;
      beginFade();
    };

    function pause() {
      if (activeSince !== null) {
        progressMs = Math.min(SPLIT_REVEAL_LAUNCH_STRIKE_AT, progressMs + Math.max(0, Date.now() - activeSince));
        activeSince = null;
      }
      if (running) {
        running = false;
        cancelAnimation(time);
      }
      time.value = progressMs;
    }

    function handleAppState() {
      if (AppState.currentState !== "active") {
        pause();
        return;
      }
      if (phase === "strike") startStrike();
      else if (phase === "fade") beginFade();
    }

    startStrike();

    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (disposed || preferenceChanged) return;
        reduced = value;
        if (reduced) startStrike();
      })
      .catch(() => {});

    const preference = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      preferenceChanged = true;
      reduced = value;
      startStrike();
    });
    const app = AppState.addEventListener("change", handleAppState);

    return () => {
      disposed = true;
      running = false;
      activeSince = null;
      if (breatheTimer) clearTimeout(breatheTimer);
      if (lockupTimer) clearTimeout(lockupTimer);
      cancelAnimation(time);
      cancelAnimation(shellOpacity);
      cancelAnimation(pulse);
      preference.remove();
      app.remove();
    };
  }, [time, shellOpacity, pulse]);

  useEffect(() => {
    if (breathe) {
      pulse.value = withRepeat(
        withTiming(1, { duration: 2000, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    } else {
      cancelAnimation(pulse);
      pulse.value = 0;
    }
  }, [breathe, pulse]);

  useEffect(() => {
    if (ready) controls.current.resumeExit();
  }, [ready]);

  const { width, height } = size;
  const shellStyle = useAnimatedStyle(() => ({
    opacity: shellOpacity.value,
  }));
  const surface = mode === "dark" ? colors.paper : "#fff";
  const scene =
    width > 0 && height > 0
      ? splitRevealSvg(width, height, frame.time, frame.pulse, SPLASH_SVG_ID, mode)
      : null;

  return (
    <View
      style={StyleSheet.absoluteFill}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading Overtaek"
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}
    >
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: surface }, shellStyle]}
      >
        {scene ? (
          <SvgXml xml={scene} width={width} height={height} accessible={false} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: surface }]} />
        )}
      </Animated.View>
    </View>
  );
}