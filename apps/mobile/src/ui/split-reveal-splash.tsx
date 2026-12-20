import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle, Path } from "react-native-svg";
import {
  SPLIT_REVEAL_ARROW,
  SPLIT_REVEAL_CUT_RING,
  SPLIT_REVEAL_END,
  SPLIT_REVEAL_EXIT,
  SPLIT_REVEAL_GOLD,
  SPLIT_REVEAL_HOLD,
  SPLIT_REVEAL_LAUNCH_BREATHE_AFTER_MS,
  SPLIT_REVEAL_LAUNCH_FADE_MS,
  SPLIT_REVEAL_LAUNCH_STRIKE_AT,
  SPLIT_REVEAL_LAUNCH_STRIKE_MS,
} from "@fitness-battle/shared/boot";
import { useAppTheme } from "../appearance";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const RING_BOX = 160;
const RING_HALF = RING_BOX / 2;
const CLIP_W = 400;
const CLIP_H = 200;
const CLIP_HALF_W = CLIP_W / 2;
const CLIP_HALF_H = CLIP_H / 2;
const CLIP_VIEW_BOX = `${-CLIP_HALF_W} ${-CLIP_HALF_H} ${CLIP_W} ${CLIP_H}`;
const ARROW_VIEW_SIZE = 112;
/** Boot splash ring, arrow, and trail — scaled up from the prior default layout scale. */
const BOOT_SPLASH_VISUAL_SCALE = 1.5;

const styles = StyleSheet.create({
  clipBox: {
    position: "absolute",
    left: RING_HALF - CLIP_HALF_W,
    top: RING_HALF - CLIP_HALF_H,
    width: CLIP_W,
    height: CLIP_H,
    overflow: "hidden",
  },
  clipInner: {
    width: CLIP_W,
    height: CLIP_H,
  },
  seam: {
    position: "absolute",
    top: 0,
    bottom: 0,
    backgroundColor: SPLIT_REVEAL_GOLD,
  },
});

function workletPhase(t: number, a: number, b: number) {
  "worklet";
  return Math.max(0, Math.min(1, (t - a) / (b - a)));
}

function workletRamp(t: number, a: number, b: number) {
  "worklet";
  const x = workletPhase(t, a, b);
  return x * x * (3 - 2 * x);
}

function workletCutEdge(t: number) {
  "worklet";
  return Math.min(-205 + (379 / 760) * t, 174) - 12;
}

function workletMotion(t: number) {
  "worklet";
  const roll = (-Math.PI / 4) * workletRamp(t, 1050, 1800);
  const heading = roll - Math.PI / 4;
  const distance = -205 + (379 / 760) * t;
  const p = distance <= -40 ? distance : 15 - 55 * Math.exp(-(distance + 40) / 55);
  return {
    angle: (roll * 180) / Math.PI,
    dx: Math.cos(heading),
    dy: Math.sin(heading),
    distance,
    p,
  };
}

/** Full curtain split — kept for weekly recap; not used on app launch. */
function useCurtainStyle(time: SharedValue<number>, cx: number, side: -1 | 1) {
  return useAnimatedStyle(() => {
    "worklet";
    const t = time.value;
    if (t < SPLIT_REVEAL_EXIT || cx <= 0) {
      return { opacity: 0, transform: [{ translateX: 0 }] };
    }
    const gap = cx * workletRamp(t, SPLIT_REVEAL_EXIT, SPLIT_REVEAL_END);
    return {
      opacity: gap >= cx ? 0 : 1,
      transform: [{ translateX: side * gap }],
    };
  }, [cx, side]);
}

export function SplitRevealSplash({ ready, onComplete }: { ready: boolean; onComplete: () => void }) {
  const { mode, colors } = useAppTheme();
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width ?? 0, height: window.height ?? 0 });
  const [breathe, setBreathe] = useState(false);
  const time = useSharedValue(0);
  const shellOpacity = useSharedValue(1);
  const breathePhase = useSharedValue(0);
  const latest = useRef({ ready, onComplete });
  latest.current = { ready, onComplete };
  const controls = useRef<{ resumeExit: () => void }>({ resumeExit: () => {} });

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

    function finish() {
      cancelAnimation(time);
      cancelAnimation(shellOpacity);
      cancelAnimation(breathePhase);
      running = false;
      activeSince = null;
      if (breatheTimer) clearTimeout(breatheTimer);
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
      cancelAnimation(breathePhase);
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

    function onStrikeDone() {
      running = false;
      activeSince = null;
      strikeDone = true;
      progressMs = SPLIT_REVEAL_LAUNCH_STRIKE_AT;
      time.value = SPLIT_REVEAL_LAUNCH_STRIKE_AT;
      if (disposed || completed) return;
      if (latest.current.ready) beginFade();
      else beginWait();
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
      cancelAnimation(time);
      cancelAnimation(shellOpacity);
      cancelAnimation(breathePhase);
      preference.remove();
      app.remove();
    };
  }, [time, shellOpacity, breathePhase]);

  useEffect(() => {
    if (breathe) {
      breathePhase.value = withRepeat(
        withTiming(1, { duration: 2000, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    } else {
      cancelAnimation(breathePhase);
      breathePhase.value = 0;
    }
  }, [breathe, breathePhase]);

  useEffect(() => {
    if (ready) controls.current.resumeExit();
  }, [ready]);

  const { width, height } = size;
  const cx = width / 2;
  const cy = height / 2;
  const scale =
    (width > 0 && height > 0 ? Math.min(1.35, width / 270, height / 440) : 1) * BOOT_SPLASH_VISUAL_SCALE;
  const arrowBox = ARROW_VIEW_SIZE * 0.62 * scale;
  const background = mode === "dark" ? colors.paper : "#fff";
  const mark = mode === "dark" ? colors.ink : "#000";

  const shellStyle = useAnimatedStyle(() => ({
    opacity: shellOpacity.value,
  }));

  const breatheStyle = useAnimatedStyle(() => {
    "worklet";
    const pulse = breathePhase.value;
    const glow = 0.96 + pulse * 0.04;
    return { opacity: glow, transform: [{ scale: 0.985 + pulse * 0.03 }] };
  });

  const leftCurtainStyle = useCurtainStyle(time, cx, -1);
  const rightCurtainStyle = useCurtainStyle(time, cx, 1);

  const trailProps = useAnimatedProps(() => {
    "worklet";
    const t = time.value;
    if (t <= 1650 || t >= SPLIT_REVEAL_EXIT || width <= 0 || height <= 0) {
      return { d: "M0 0", strokeOpacity: 0 };
    }
    const growth = workletRamp(t, 1650, SPLIT_REVEAL_HOLD);
    const { dx, dy, p } = workletMotion(t);
    const exit = workletPhase(t, SPLIT_REVEAL_HOLD, SPLIT_REVEAL_EXIT);
    const x = cx + p * dx * scale;
    const y = cy + p * dy * scale - (cy + 52 * scale) * exit * exit;
    const tailX = x - 13 * dx * scale;
    const tailY = y - 13 * dy * scale;
    const controlX = tailX - 52 * dx * scale;
    const controlY = tailY - 52 * dy * scale;
    const firstX = tailX + (controlX - tailX) * growth;
    const firstY = tailY + (controlY - tailY) * growth;
    const secondX = controlX + (cx - controlX) * growth;
    const secondY = controlY + (height + 12 - controlY) * growth;
    const endX = firstX + (secondX - firstX) * growth;
    const endY = firstY + (secondY - firstY) * growth;
    return {
      d: `M${tailX} ${tailY}Q${firstX} ${firstY} ${endX} ${endY}`,
      strokeOpacity: workletRamp(t, 1650, 1880),
    };
  }, [width, height, cx, cy, scale]);

  const ringBoxStyle = useAnimatedStyle(() => {
    "worklet";
    const t = Math.min(time.value, 1480);
    const opacity = 1 - workletRamp(t, 1110, 1480);
    const { angle, distance, p } = workletMotion(t);
    const lead = distance - p;
    return {
      opacity,
      transform: [
        { scale },
        { rotate: `${angle}deg` },
        { translateX: -lead * Math.SQRT1_2 },
        { translateY: lead * Math.SQRT1_2 },
      ],
    };
  }, [scale]);

  const uncutOuterStyle = useAnimatedStyle(() => {
    "worklet";
    return { transform: [{ rotate: "-45deg" }, { translateX: CLIP_HALF_W + workletCutEdge(time.value) }] };
  });

  const uncutInnerStyle = useAnimatedStyle(() => {
    "worklet";
    return { transform: [{ translateX: -(CLIP_HALF_W + workletCutEdge(time.value)) }, { rotate: "45deg" }] };
  });

  const cutOuterStyle = useAnimatedStyle(() => {
    "worklet";
    return { transform: [{ rotate: "-45deg" }, { translateX: -(CLIP_HALF_W - workletCutEdge(time.value)) }] };
  });

  const cutInnerStyle = useAnimatedStyle(() => {
    "worklet";
    return { transform: [{ translateX: CLIP_HALF_W - workletCutEdge(time.value) }, { rotate: "45deg" }] };
  });

  const arrowStyle = useAnimatedStyle(() => {
    "worklet";
    const t = time.value;
    if (t >= SPLIT_REVEAL_EXIT) {
      return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: "-45deg" }] };
    }
    const { angle, dx, dy, p } = workletMotion(t);
    const exit = workletPhase(t, SPLIT_REVEAL_HOLD, SPLIT_REVEAL_EXIT);
    const x = cx + p * dx * scale;
    const y = cy + p * dy * scale - (cy + 52 * scale) * exit * exit;
    return {
      opacity: workletRamp(t, 40, 230),
      transform: [
        { translateX: x + 0.95 * dy * scale },
        { translateY: y - 0.95 * dx * scale },
        { rotate: `${angle}deg` },
      ],
    };
  }, [cx, cy, scale]);

  const seamWidth = 4.5 * scale;

  return (
    <View
      style={StyleSheet.absoluteFill}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading Overtaek"
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}
    >
      {width > 0 && height > 0 ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: background }, shellStyle]}
          >
            <Svg width={width} height={height} style={StyleSheet.absoluteFill} accessible={false}>
              <AnimatedPath
                animatedProps={trailProps}
                fill="none"
                stroke={SPLIT_REVEAL_GOLD}
                strokeWidth={seamWidth}
                strokeLinecap="round"
              />
            </Svg>

            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  left: cx - RING_HALF,
                  top: cy - RING_HALF,
                  width: RING_BOX,
                  height: RING_BOX,
                  overflow: "visible",
                },
                ringBoxStyle,
                breatheStyle,
              ]}
            >
              <Animated.View style={[styles.clipBox, uncutOuterStyle]}>
                <Animated.View style={[styles.clipInner, uncutInnerStyle]}>
                  <Svg width={CLIP_W} height={CLIP_H} viewBox={CLIP_VIEW_BOX} accessible={false}>
                    <Circle cx={0} cy={0} r={43} fill="none" stroke={mark} strokeWidth={15} />
                  </Svg>
                </Animated.View>
              </Animated.View>

              <Animated.View style={[styles.clipBox, cutOuterStyle]}>
                <Animated.View style={[styles.clipInner, cutInnerStyle]}>
                  <Svg width={CLIP_W} height={CLIP_H} viewBox={CLIP_VIEW_BOX} accessible={false}>
                    <Path d={SPLIT_REVEAL_CUT_RING} fill={mark} transform="scale(0.62) translate(-95 -95)" />
                  </Svg>
                </Animated.View>
              </Animated.View>
            </Animated.View>

            <Animated.View
              pointerEvents="none"
              style={[
                { position: "absolute", left: -arrowBox / 2, top: -arrowBox / 2, width: arrowBox, height: arrowBox },
                arrowStyle,
                breatheStyle,
              ]}
            >
              <Svg width={arrowBox} height={arrowBox} viewBox="124 -49 112 112" accessible={false}>
                <Path d={SPLIT_REVEAL_ARROW} fill={SPLIT_REVEAL_GOLD} />
              </Svg>
            </Animated.View>
          </Animated.View>

          {/* Curtain split retained for weekly recap reuse — never entered during launch timing. */}
          <Animated.View
            pointerEvents="none"
            style={[
              { position: "absolute", left: 0, top: 0, width: cx, height, backgroundColor: background },
              leftCurtainStyle,
            ]}
          >
            <View style={[styles.seam, { right: -seamWidth / 2, width: seamWidth }]} />
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[
              { position: "absolute", left: cx, top: 0, width: width - cx, height, backgroundColor: background },
              rightCurtainStyle,
            ]}
          >
            <View style={[styles.seam, { left: -seamWidth / 2, width: seamWidth }]} />
          </Animated.View>
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: background }]} />
      )}
    </View>
  );
}