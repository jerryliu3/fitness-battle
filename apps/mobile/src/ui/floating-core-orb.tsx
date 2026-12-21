import { useId } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import { APP_ICON_PATHS, type EnergyTransferTier } from "@fitness-battle/shared";
import { useAppTheme, useThemeColors } from "../theme";
import { textStyle } from "./section";

const RING_STROKE = 5;

/**
 * Floating bottom-center circular charge orb styled with Overtaek's theme tokens.
 * Features a gold progress ring, warm dual-theme center, lightning glyph, remaining
 * Training XP/charge readout, and a separate accessible tap-to-play/pause pill underneath.
 */
export function FloatingCoreOrb({
  size,
  progress,
  remainingCharge,
  tier = "tesla_zap",
  active,
  holding,
  bottomOffset,
  onPressIn,
  onPressOut,
  onTogglePlay,
  onSkip,
  onOrbCenterLayout,
}: {
  size: number;
  progress: number;
  remainingCharge: number;
  tier?: EnergyTransferTier;
  active: boolean;
  holding: boolean;
  bottomOffset: number;
  onPressIn: () => void;
  onPressOut: () => void;
  onTogglePlay: () => void;
  onSkip?: () => void;
  onOrbCenterLayout?: (centerYFromBottom: number) => void;
}) {
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const rawId = useId();
  const fillId = `orbFill${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const isDark = mode === "dark";
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const remaining = Math.max(0, 1 - clamped);
  const outer = size;
  const ringRadius = (outer - RING_STROKE - 2) / 2;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - remaining);
  const innerSize = outer - (RING_STROKE + 5) * 2;
  const boltSize = Math.round(size * 0.2);

  // Dual-theme orb surface while preserving Overtaek navy ink & Medal Gold ring.
  const innerTopColor = isDark ? "#4a4128" : "#ffe178";
  const innerBottomColor = isDark ? c.card : "#fff8df";
  const orbTextColor = isDark ? c.white : c.ink;
  const glyphColor = isDark ? c.tennis : "#9a5d00";
  const trackColor = isDark ? c.line : "#eef0ec";
  const outerRingBorder = isDark ? c.line : c.white;

  const quickLabel = active
    ? holding
      ? "Release to pause"
      : "Ⅱ  Pause"
    : clamped > 0
      ? "Hold to resume  ·  ▶"
      : "Hold to move  ·  ▶";
  const quickA11yLabel = active ? "Pause" : clamped > 0 ? "Resume automatically" : "Play automatically";

  return (
    <View
      pointerEvents="box-none"
      style={[styles.container, { bottom: bottomOffset }]}
      onLayout={(event) => {
        if (!onOrbCenterLayout) return;
        const totalHeight = event.nativeEvent.layout.height;
        onOrbCenterLayout(bottomOffset + totalHeight - outer / 2);
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Hold to move, ${remainingCharge} charge remaining`}
        accessibilityHint="Press and hold to advance along the course. Release to pause."
        accessibilityState={{ busy: active }}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={({ pressed }) => [
          styles.orbOuter,
          {
            width: outer,
            height: outer,
            borderRadius: outer / 2,
            borderColor: outerRingBorder,
            backgroundColor: trackColor,
            transform: [{ scale: pressed ? 0.96 : 1 }],
          },
          active
            ? tier === "tesla_zap"
              ? styles.orbTeslaBoost
              : styles.orbDirectBoost
            : styles.orbResting,
        ]}
      >
        <Svg width={outer} height={outer} viewBox={`0 0 ${outer} ${outer}`} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id={fillId} cx="50%" cy="18%" r="82%">
              <Stop offset="0" stopColor={innerTopColor} />
              <Stop offset="0.9" stopColor={innerBottomColor} />
              <Stop offset="1" stopColor={innerBottomColor} />
            </RadialGradient>
          </Defs>
          <Circle
            cx={outer / 2}
            cy={outer / 2}
            r={ringRadius}
            fill="none"
            stroke={trackColor}
            strokeWidth={RING_STROKE}
          />
          <Circle
            cx={outer / 2}
            cy={outer / 2}
            r={ringRadius}
            fill="none"
            stroke={c.tennis}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={dashOffset}
            rotation={-90}
            origin={`${outer / 2},${outer / 2}`}
          />
          <Circle
            cx={outer / 2}
            cy={outer / 2}
            r={innerSize / 2}
            fill={`url(#${fillId})`}
            stroke={outerRingBorder}
            strokeWidth={2}
          />
        </Svg>
        <View pointerEvents="none" style={[styles.orbContent, { width: innerSize, height: innerSize }]}>
          <Svg width={boltSize} height={boltSize} viewBox="0 0 24 24" accessible={false}>
            <Path d={APP_ICON_PATHS.bolt} fill={glyphColor} />
          </Svg>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[
              styles.chargeValue,
              {
                color: orbTextColor,
                fontSize: Math.round(size * 0.21),
                lineHeight: Math.round(size * 0.24),
              },
            ]}
          >
            {remainingCharge}
          </Text>
          <Text style={[styles.chargeLabel, { color: orbTextColor }]}>Charge</Text>
        </View>
      </Pressable>

      <View style={styles.pillRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={quickA11yLabel}
          accessibilityState={{ selected: active }}
          hitSlop={8}
          onPress={onTogglePlay}
          style={({ pressed }) => [
            styles.quickPill,
            { backgroundColor: c.surfaceInverse, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[textStyle("label"), styles.quickText, { color: c.textOnInverse }]}>
            {quickLabel}
          </Text>
        </Pressable>
        {onSkip ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip animation"
            hitSlop={8}
            onPress={onSkip}
            style={({ pressed }) => [
              styles.skipPill,
              { backgroundColor: c.card, borderColor: c.line, opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <Text style={[textStyle("label"), { color: c.ink }]}>Skip</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    gap: 12,
    zIndex: 18,
  },
  orbOuter: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3.5,
  },
  orbResting: {
    ...Platform.select({
      ios: {
        shadowColor: "#142b3b",
        shadowOpacity: 0.28,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      },
      android: { elevation: 8 },
      default: {},
    }),
  },
  orbDirectBoost: {
    ...Platform.select({
      ios: {
        shadowColor: "#e7b52e",
        shadowOpacity: 0.5,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 0 },
      },
      android: { elevation: 10 },
      default: {},
    }),
  },
  orbTeslaBoost: {
    ...Platform.select({
      ios: {
        shadowColor: "#f59e0b",
        shadowOpacity: 0.72,
        shadowRadius: 20,
        shadowOffset: { width: 0, height: 0 },
      },
      android: { elevation: 14 },
      default: {},
    }),
  },
  orbContent: {
    alignItems: "center",
    justifyContent: "center",
    gap: 0,
  },
  chargeValue: {
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  chargeLabel: {
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 13,
    opacity: 0.78,
  },
  pillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  quickPill: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      ios: {
        shadowColor: "#142b3b",
        shadowOpacity: 0.22,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
      },
      android: { elevation: 5 },
      default: {},
    }),
  },
  skipPill: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({
      ios: {
        shadowColor: "#142b3b",
        shadowOpacity: 0.14,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
  quickText: {
    fontVariant: ["tabular-nums"],
  },
});
