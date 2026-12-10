import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, AppState, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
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
} from "@fitness-battle/shared/boot";
import { useAppTheme } from "../appearance";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const RING_BOX = 160;
const RING_HALF = RING_BOX / 2;
const CLIP_W = 240;
const CLIP_H = 200;
const CLIP_HALF_W = CLIP_W / 2;
const CLIP_HALF_H = CLIP_H / 2;
const ARROW_VIEW_SIZE = 112;

export function SplitRevealSplash({ ready, onComplete }: { ready: boolean; onComplete: () => void }) {
  const { mode, colors } = useAppTheme();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [waiting, setWaiting] = useState(false);
  const time = useSharedValue(0);
  const latest = useRef({ ready, onComplete });
  latest.current = { ready, onComplete };
  const controls = useRef<{ resumeExit: () => void }>({ resumeExit: () => {} });

  useEffect(() => {
    let disposed = false;
    let running = false;
    let completed = false;
    let reduced = false;
    let preferenceChanged = false;
    let holdReached = false;
    let exiting = false;
    let currentTarget = SPLIT_REVEAL_HOLD;
    let progressMs = 0;
    let activeSince: number | null = null;

    function finish() {
      cancelAnimation(time);
      running = false;
      activeSince = null;
      progressMs = SPLIT_REVEAL_END;
      time.value = SPLIT_REVEAL_END;
      if (!disposed && !completed) {
        completed = true;
        latest.current.onComplete();
      }
    }

    function onSegmentDone(target: number) {
      running = false;
      activeSince = null;
      progressMs = target;
      if (disposed || completed) return;
      if (target === SPLIT_REVEAL_HOLD) {
        holdReached = true;
        if (latest.current.ready) {
          exiting = true;
          setWaiting(false);
          startTo(SPLIT_REVEAL_END);
        } else {
          setWaiting(true);
        }
        return;
      }
      finish();
    }

    function startTo(target: number) {
      if (disposed || running || completed) return;
      currentTarget = target;
      if (reduced) {
        cancelAnimation(time);
        activeSince = null;
        progressMs = SPLIT_REVEAL_HOLD;
        time.value = SPLIT_REVEAL_HOLD;
        holdReached = true;
        if (latest.current.ready) finish();
        else setWaiting(true);
        return;
      }
      if (AppState.currentState !== "active") return;
      const remaining = Math.max(0, target - progressMs);
      if (remaining === 0) {
        onSegmentDone(target);
        return;
      }
      running = true;
      activeSince = Date.now();
      time.value = withTiming(
        target,
        { duration: remaining, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
        (finished) => {
          "worklet";
          if (finished) scheduleOnRN(onSegmentDone, target);
        },
      );
    }

    controls.current.resumeExit = () => {
      if (disposed || completed || !holdReached) return;
      if (reduced) {
        finish();
        return;
      }
      if (!exiting) {
        exiting = true;
        setWaiting(false);
        startTo(SPLIT_REVEAL_END);
      }
    };

    function pause() {
      if (activeSince !== null) {
        progressMs = Math.min(currentTarget, progressMs + Math.max(0, Date.now() - activeSince));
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
      if (exiting) startTo(SPLIT_REVEAL_END);
      else if (!holdReached) startTo(SPLIT_REVEAL_HOLD);
    }

    // Start the UI-thread animation immediately without waiting for async bridge latency.
    startTo(SPLIT_REVEAL_HOLD);

    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (disposed || preferenceChanged) return;
        reduced = value;
        if (reduced) startTo(SPLIT_REVEAL_HOLD);
      })
      .catch(() => {});

    const preference = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      preferenceChanged = true;
      reduced = value;
      if (reduced) startTo(SPLIT_REVEAL_HOLD);
      else if (exiting) startTo(SPLIT_REVEAL_END);
      else if (!holdReached) startTo(SPLIT_REVEAL_HOLD);
    });
    const app = AppState.addEventListener("change", handleAppState);

    return () => {
      disposed = true;
      running = false;
      activeSince = null;
      cancelAnimation(time);
      preference.remove();
      app.remove();
    };
  }, [time]);

  useEffect(() => {
    if (ready) controls.current.resumeExit();
  }, [ready]);

  const { width, height } = size;
  const cx = width / 2;
  const cy = height / 2;
  const scale = width > 0 && height > 0 ? Math.min(1.35, width / 270, height / 440) : 1;
  const arrowBox = ARROW_VIEW_SIZE * 0.62 * scale;
  const background = mode === "dark" ? colors.paper : "#fff";
  const mark = mode === "dark" ? colors.ink : "#000";

  const preSplitStyle = useAnimatedStyle(() => {
    "worklet";
    return { opacity: time.value >= SPLIT_REVEAL_EXIT ? 0 : 1 };
  });

  const leftCurtainStyle = useAnimatedStyle(() => {
    "worklet";
    const t = time.value;
    if (t < SPLIT_REVEAL_EXIT || cx <= 0) {
      return { opacity: 0, transform: [{ translateX: 0 }] };
    }
    const x = Math.max(0, Math.min(1, (t - SPLIT_REVEAL_EXIT) / (SPLIT_REVEAL_END - SPLIT_REVEAL_EXIT)));
    const gap = cx * x * x * (3 - 2 * x);
    return {
      opacity: gap >= cx ? 0 : 1,
      transform: [{ translateX: -gap }],
    };
  }, [cx]);

  const rightCurtainStyle = useAnimatedStyle(() => {
    "worklet";
    const t = time.value;
    if (t < SPLIT_REVEAL_EXIT || cx <= 0) {
      return { opacity: 0, transform: [{ translateX: 0 }] };
    }
    const x = Math.max(0, Math.min(1, (t - SPLIT_REVEAL_EXIT) / (SPLIT_REVEAL_END - SPLIT_REVEAL_EXIT)));
    const gap = cx * x * x * (3 - 2 * x);
    return {
      opacity: gap >= cx ? 0 : 1,
      transform: [{ translateX: gap }],
    };
  }, [cx]);

  const trailProps = useAnimatedProps(() => {
    "worklet";
    const t = time.value;
    if (t <= 1650 || t >= SPLIT_REVEAL_EXIT || width <= 0 || height <= 0) {
      return { d: "M0 0", strokeOpacity: 0 };
    }
    const gx = Math.max(0, Math.min(1, (t - 1650) / (SPLIT_REVEAL_HOLD - 1650)));
    const growth = gx * gx * (3 - 2 * gx);
    const lx = Math.max(0, Math.min(1, (t - 1050) / (1800 - 1050)));
    const lift = lx * lx * (3 - 2 * lx);
    const roll = (-Math.PI / 4) * lift;
    const heading = roll - Math.PI / 4;
    const dx = Math.cos(heading);
    const dy = Math.sin(heading);
    const distance = -205 + (379 / 760) * t;
    const p = distance <= -40 ? distance : 15 - 55 * Math.exp(-(distance + 40) / 55);
    const exit = Math.max(0, Math.min(1, (t - SPLIT_REVEAL_HOLD) / (SPLIT_REVEAL_EXIT - SPLIT_REVEAL_HOLD)));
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
    const ox = Math.max(0, Math.min(1, (t - 1650) / (1880 - 1650)));
    const strokeOpacity = ox * ox * (3 - 2 * ox);
    return {
      d: `M${tailX} ${tailY}Q${firstX} ${firstY} ${endX} ${endY}`,
      strokeOpacity,
    };
  }, [width, height, cx, cy, scale]);

  const ringBoxStyle = useAnimatedStyle(() => {
    "worklet";
    const t = time.value;
    const rx = Math.max(0, Math.min(1, (t - 1110) / (1480 - 1110)));
    const opacity = 1 - rx * rx * (3 - 2 * rx);
    if (opacity <= 0) {
      return { opacity: 0, transform: [{ scale: 1 }] };
    }
    const lx = Math.max(0, Math.min(1, (t - 1050) / (1800 - 1050)));
    const lift = lx * lx * (3 - 2 * lx);
    const roll = (-Math.PI / 4) * lift;
    const angle = (roll * 180) / Math.PI;
    const distance = -205 + (379 / 760) * t;
    const p = distance <= -40 ? distance : 15 - 55 * Math.exp(-(distance + 40) / 55);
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
    const distance = -205 + (379 / 760) * time.value;
    const edge = Math.min(distance, 174) - 12;
    return { transform: [{ rotate: "-45deg" }, { translateX: CLIP_HALF_W + edge }] };
  });

  const uncutInnerStyle = useAnimatedStyle(() => {
    "worklet";
    const distance = -205 + (379 / 760) * time.value;
    const edge = Math.min(distance, 174) - 12;
    return { transform: [{ translateX: -(CLIP_HALF_W + edge) }, { rotate: "45deg" }] };
  });

  const cutOuterStyle = useAnimatedStyle(() => {
    "worklet";
    const distance = -205 + (379 / 760) * time.value;
    const edge = Math.min(distance, 174) - 12;
    return { transform: [{ rotate: "-45deg" }, { translateX: -(CLIP_HALF_W - edge) }] };
  });

  const cutInnerStyle = useAnimatedStyle(() => {
    "worklet";
    const distance = -205 + (379 / 760) * time.value;
    const edge = Math.min(distance, 174) - 12;
    return { transform: [{ translateX: CLIP_HALF_W - edge }, { rotate: "45deg" }] };
  });

  const arrowStyle = useAnimatedStyle(() => {
    "worklet";
    const t = time.value;
    if (t >= SPLIT_REVEAL_EXIT) {
      return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }] };
    }
    const ox = Math.max(0, Math.min(1, (t - 40) / (230 - 40)));
    const opacity = ox * ox * (3 - 2 * ox);
    const lx = Math.max(0, Math.min(1, (t - 1050) / (1800 - 1050)));
    const lift = lx * lx * (3 - 2 * lx);
    const roll = (-Math.PI / 4) * lift;
    const heading = roll - Math.PI / 4;
    const dx = Math.cos(heading);
    const dy = Math.sin(heading);
    const distance = -205 + (379 / 760) * t;
    const p = distance <= -40 ? distance : 15 - 55 * Math.exp(-(distance + 40) / 55);
    const exit = Math.max(0, Math.min(1, (t - SPLIT_REVEAL_HOLD) / (SPLIT_REVEAL_EXIT - SPLIT_REVEAL_HOLD)));
    const x = cx + p * dx * scale;
    const y = cy + p * dy * scale - (cy + 52 * scale) * exit * exit;
    const angle = (roll * 180) / Math.PI;
    return {
      opacity,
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
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: background }, preSplitStyle]}>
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
                { position: "absolute", left: cx - RING_HALF, top: cy - RING_HALF, width: RING_BOX, height: RING_BOX },
                ringBoxStyle,
              ]}
            >
              <Animated.View
                style={[
                  { position: "absolute", left: RING_HALF - CLIP_HALF_W, top: RING_HALF - CLIP_HALF_H, width: CLIP_W, height: CLIP_H, overflow: "hidden" },
                  uncutOuterStyle,
                ]}
              >
                <Animated.View style={[{ width: CLIP_W, height: CLIP_H }, uncutInnerStyle]}>
                  <Svg width={CLIP_W} height={CLIP_H} viewBox={`${-CLIP_HALF_W} ${-CLIP_HALF_H} ${CLIP_W} ${CLIP_H}`} accessible={false}>
                    <Circle cx={0} cy={0} r={43} fill="none" stroke={mark} strokeWidth={15} />
                  </Svg>
                </Animated.View>
              </Animated.View>

              <Animated.View
                style={[
                  { position: "absolute", left: RING_HALF - CLIP_HALF_W, top: RING_HALF - CLIP_HALF_H, width: CLIP_W, height: CLIP_H, overflow: "hidden" },
                  cutOuterStyle,
                ]}
              >
                <Animated.View style={[{ width: CLIP_W, height: CLIP_H }, cutInnerStyle]}>
                  <Svg width={CLIP_W} height={CLIP_H} viewBox={`${-CLIP_HALF_W} ${-CLIP_HALF_H} ${CLIP_W} ${CLIP_H}`} accessible={false}>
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
              ]}
            >
              <Svg width={arrowBox} height={arrowBox} viewBox="124 -49 112 112" accessible={false}>
                <Path d={SPLIT_REVEAL_ARROW} fill={SPLIT_REVEAL_GOLD} />
              </Svg>
            </Animated.View>
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[
              { position: "absolute", left: 0, top: 0, width: cx, height, backgroundColor: background },
              leftCurtainStyle,
            ]}
          >
            <View style={{ position: "absolute", right: -seamWidth / 2, top: 0, bottom: 0, width: seamWidth, backgroundColor: SPLIT_REVEAL_GOLD }} />
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[
              { position: "absolute", left: cx, top: 0, width: width - cx, height, backgroundColor: background },
              rightCurtainStyle,
            ]}
          >
            <View style={{ position: "absolute", left: -seamWidth / 2, top: 0, bottom: 0, width: seamWidth, backgroundColor: SPLIT_REVEAL_GOLD }} />
          </Animated.View>
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: background }]} />
      )}

      {waiting && !ready && width > 0 && height > 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: Math.max(24, cy - 88 * scale),
            alignItems: "center",
          }}
        >
          <ActivityIndicator size="small" color={colors.ink} accessibilityLabel="Loading your data" />
        </View>
      ) : null}
    </View>
  );
}
