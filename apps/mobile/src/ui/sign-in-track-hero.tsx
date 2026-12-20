import { memo, useEffect, useId, useMemo } from "react";
import { View, useWindowDimensions } from "react-native";
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { SPLIT_REVEAL_ARROW, SPLIT_REVEAL_CUT_RING } from "@fitness-battle/shared/boot";
import { useAppTheme } from "../theme";
import { AppText } from "./section";
import { useReducedMotion } from "./use-reduced-motion";
import { useSceneActive } from "./use-scene-active";

const LOOP_DURATION_MS = 24000;
const LANE_COUNT = 6;
const LANE_SAMPLES = 44;
const ROTATION_RAD = -0.48;
const COS_ROT = Math.cos(ROTATION_RAD);
const SIN_ROT = Math.sin(ROTATION_RAD);
const START_ANGLE = Math.PI * 0.62;
const SWEEP_ANGLE = Math.PI * 2;
const STAGE_REF_WIDTH = 258;

interface RacerConfig {
  id: string;
  lane: number;
  /** Integer lap count per 24s cycle guarantees a seamless 1 -> 0 wrap. */
  laps: number;
  offset: number;
  gold: boolean;
  radius: number;
  trailCount: number;
}

const RACERS: readonly RacerConfig[] = [
  { id: "pacer-1", lane: 1, laps: 2, offset: 0.14, gold: false, radius: 3.4, trailCount: 4 },
  { id: "pacer-2", lane: 2, laps: 3, offset: 0.38, gold: false, radius: 3.6, trailCount: 4 },
  { id: "overtaker", lane: 3, laps: 5, offset: 0.06, gold: true, radius: 5.4, trailCount: 10 },
  { id: "pacer-3", lane: 4, laps: 2, offset: 0.64, gold: false, radius: 3.2, trailCount: 4 },
];

function sampleStadiumPoint(lane: number, t: number, stageWidth: number) {
  "worklet";
  const scale = stageWidth / STAGE_REF_WIDTH;
  const cx = stageWidth * 0.5;
  const cy = 168 * scale;
  const rx = (74 + lane * 11) * scale;
  const ry = (96 + lane * 12) * scale;
  const angle = START_ANGLE + t * SWEEP_ANGLE;
  const lx = Math.cos(angle) * rx;
  const ly = Math.sin(angle) * ry;
  return {
    x: cx + lx * COS_ROT - ly * SIN_ROT,
    y: cy + lx * SIN_ROT + ly * COS_ROT,
  };
}

function buildLanePath(lane: number, stageWidth: number): string {
  let d = "";
  for (let i = 0; i <= LANE_SAMPLES; i++) {
    const pt = sampleStadiumPoint(lane, i / LANE_SAMPLES, stageWidth);
    d += `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
  }
  return `${d} Z`;
}

function RacerBead({
  clock,
  lane,
  laps,
  offset,
  lag,
  radius,
  baseOpacity,
  color,
  borderColor,
  borderWidth = 0,
  stageWidth,
}: {
  clock: SharedValue<number>;
  lane: number;
  laps: number;
  offset: number;
  lag: number;
  radius: number;
  baseOpacity: number;
  color: string;
  borderColor?: string;
  borderWidth?: number;
  stageWidth: SharedValue<number>;
}) {
  const diameter = radius * 2;
  const animatedStyle = useAnimatedStyle(() => {
    "worklet";
    const raw = offset + laps * clock.value - lag;
    const t = raw - Math.floor(raw);
    const pt = sampleStadiumPoint(lane, t, stageWidth.value);
    return {
      opacity: baseOpacity,
      transform: [
        { translateX: pt.x - radius },
        { translateY: pt.y - radius },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: 0,
          top: 0,
          width: diameter,
          height: diameter,
          borderRadius: radius,
          backgroundColor: color,
          borderWidth,
          borderColor,
        },
        animatedStyle,
      ]}
    />
  );
}

/** Full-bleed upper stadium track backdrop with warm radial tint and overtaking gold racer. */
export const SignInTrackBackdrop = memo(function SignInTrackBackdrop({ active: suppliedActive = true }: { active?: boolean } = {}) {
  const { mode, colors } = useAppTheme();
  const reduced = useReducedMotion();
  const active = useSceneActive() && suppliedActive;
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { width, height: windowHeight } = useWindowDimensions();
  const stageWidth = Math.max(320, width);
  const stageHeight = Math.round(Math.min(500, Math.max(360, windowHeight * 0.54)));
  const isDark = mode === "dark";

  const clock = useSharedValue(0.22);
  const stageWidthValue = useSharedValue(stageWidth);

  useEffect(() => {
    stageWidthValue.value = stageWidth;
  }, [stageWidth, stageWidthValue]);

  const animating = active && !reduced;
  useEffect(() => {
    cancelAnimation(clock);
    if (!animating) {
      clock.value = 0.22;
      return;
    }
    clock.value = 0;
    clock.value = withRepeat(
      withTiming(1, { duration: LOOP_DURATION_MS, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(clock);
  }, [animating, clock]);

  const lanePaths = useMemo(
    () => Array.from({ length: LANE_COUNT }, (_, lane) => buildLanePath(lane, stageWidth)),
    [stageWidth],
  );

  const laneStroke = isDark ? "rgba(215, 227, 236, 0.13)" : "rgba(20, 43, 59, 0.088)";
  const rivalColor = isDark ? "#9ba3b4" : "#79838d";
  const scrimTop = Math.round(stageHeight * 0.62);

  return (
    <View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: stageHeight,
        overflow: "hidden",
      }}
    >
      {/* Warm gold radial stadium tint + angled 6-lane curves */}
      <Svg width={stageWidth} height={stageHeight} viewBox={`0 0 ${stageWidth} ${stageHeight}`} style={{ position: "absolute", inset: 0 }}>
        <Defs>
          <RadialGradient id={`${rawId}glow`} cx="50%" cy="42%" rx="68%" ry="56%">
            <Stop offset="0%" stopColor={colors.tennis} stopOpacity={isDark ? 0.18 : 0.2} />
            <Stop offset="62%" stopColor={colors.tennis} stopOpacity={isDark ? 0.05 : 0.06} />
            <Stop offset="100%" stopColor={colors.tennis} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={stageWidth} height={stageHeight} fill={`url(#${rawId}glow)`} />
        {lanePaths.map((d, lane) => (
          <Path
            key={lane}
            d={d}
            fill="none"
            stroke={laneStroke}
            strokeWidth={1.6}
            strokeDasharray={lane % 2 === 1 ? `${Math.round(6 * (stageWidth / STAGE_REF_WIDTH))} ${Math.round(9 * (stageWidth / STAGE_REF_WIDTH))}` : undefined}
          />
        ))}
      </Svg>

      {/* 120fps UI-thread racers & gold overtake wake */}
      {RACERS.map((racer) => {
        const dotColor = racer.gold ? colors.tennis : rivalColor;
        const trailStep = racer.gold ? 0.0085 : 0.009;
        return (
          <View key={racer.id} pointerEvents="none" style={{ position: "absolute", inset: 0 }}>
            {Array.from({ length: racer.trailCount }, (_, idx) => {
              const k = racer.trailCount - idx;
              const fade = 1 - k / (racer.trailCount + 1);
              return (
                <RacerBead
                  key={k}
                  clock={clock}
                  lane={racer.lane}
                  laps={racer.laps}
                  offset={racer.offset}
                  lag={k * trailStep}
                  radius={Math.max(1.4, racer.radius * (1 - k / (racer.trailCount * 1.45)))}
                  baseOpacity={fade * (racer.gold ? 0.52 : 0.18)}
                  color={dotColor}
                  stageWidth={stageWidthValue}
                />
              );
            })}
            {racer.gold ? (
              <RacerBead
                clock={clock}
                lane={racer.lane}
                laps={racer.laps}
                offset={racer.offset}
                lag={0}
                radius={racer.radius * 2.35}
                baseOpacity={0.26}
                color={colors.tennis}
                stageWidth={stageWidthValue}
              />
            ) : null}
            <RacerBead
              clock={clock}
              lane={racer.lane}
              laps={racer.laps}
              offset={racer.offset}
              lag={0}
              radius={racer.radius}
              baseOpacity={1}
              color={dotColor}
              borderColor={racer.gold ? colors.paper : undefined}
              borderWidth={racer.gold ? 1.8 : 0}
              stageWidth={stageWidthValue}
            />
          </View>
        );
      })}

      {/* Smooth bottom paper fade so auth text & buttons stay crisp */}
      <Svg
        width={stageWidth}
        height={stageHeight - scrimTop}
        viewBox={`0 0 ${stageWidth} ${stageHeight - scrimTop}`}
        style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
      >
        <Defs>
          <LinearGradient id={`${rawId}scrim`} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={colors.paper} stopOpacity={0} />
            <Stop offset="68%" stopColor={colors.paper} stopOpacity={0.82} />
            <Stop offset="100%" stopColor={colors.paper} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={stageWidth} height={stageHeight - scrimTop} fill={`url(#${rawId}scrim)`} />
      </Svg>
    </View>
  );
});

/** Center crest tile + subtle pulsing status pill anchored inside the upper hero space. */
export const SignInTrackHero = memo(function SignInTrackHero() {
  const { mode, colors } = useAppTheme();
  const reduced = useReducedMotion();
  const active = useSceneActive();
  const isDark = mode === "dark";
  const pulse = useSharedValue(0);

  const animating = active && !reduced;
  useEffect(() => {
    cancelAnimation(pulse);
    if (!animating) {
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(
      withTiming(1, { duration: 1900, easing: Easing.out(Easing.cubic) }),
      -1,
      false,
    );
    return () => cancelAnimation(pulse);
  }, [animating, pulse]);

  const pulseRingStyle = useAnimatedStyle(() => {
    "worklet";
    return {
      opacity: (1 - pulse.value) * 0.65,
      transform: [{ scale: 1 + pulse.value * 1.35 }],
    };
  });

  return (
    <View
      style={{
        minHeight: 168,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 12,
        gap: 14,
      }}
    >
      {/* Infinite-resolution Overtaek O-Arrow Crest Badge (no redundant wordmark text) */}
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel="Overtaek"
        style={{
          width: 72,
          height: 72,
          borderRadius: 22,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.line,
          alignItems: "center",
          justifyContent: "center",
          shadowColor: colors.shadow,
          shadowOpacity: isDark ? 0.36 : 0.08,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
          elevation: 4,
        }}
      >
        <Svg width={44} height={44} viewBox="6 4 180 180" accessible={false}>
          <Path d={SPLIT_REVEAL_CUT_RING} fill={colors.ink} />
          <Path d={SPLIT_REVEAL_ARROW} fill={colors.tennis} />
        </Svg>
      </View>

      {/* Subtle pulsing indicator pill */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 13,
          paddingVertical: 6,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: isDark ? "rgba(21, 23, 29, 0.88)" : "rgba(255, 255, 255, 0.9)",
        }}
      >
        <View style={{ width: 10, height: 10, alignItems: "center", justifyContent: "center" }}>
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: colors.tennis,
              },
              pulseRingStyle,
            ]}
          />
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 3.5,
              backgroundColor: colors.tennis,
            }}
          />
        </View>
        <AppText role="caption">
          Compete on effort
        </AppText>
      </View>
    </View>
  );
});
