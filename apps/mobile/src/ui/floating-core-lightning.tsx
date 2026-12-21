import { useEffect, useId, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Path, Polygon, RadialGradient, Stop } from "react-native-svg";
import {
  DIRECT_SHOTS_SPEC,
  directShotPalette,
  evalQuadBezier,
  evalQuadBezierAngle,
  getLightningBoltPolygon,
  teslaArcStrokes,
  type DirectShotProjectile,
  type DirectShotRipple,
  type TeslaArcGeometry,
} from "@fitness-battle/shared";
import { useAppTheme } from "../theme";

const UNIT_BOLT_POLY = getLightningBoltPolygon(DIRECT_SHOTS_SPEC.boltHeadSizePx * 0.55);

export interface FloatingCoreVfxSnapshot {
  teslaArc: TeslaArcGeometry | null;
  projectiles: readonly DirectShotProjectile[];
  ripples: readonly DirectShotRipple[];
}

function boltHeadPoints(cx: number, cy: number, angleRad: number): string {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  return UNIT_BOLT_POLY.map((p) => {
    const rx = cx + p.x * cos - p.y * sin;
    const ry = cy + p.x * sin + p.y * cos;
    return `${rx.toFixed(1)},${ry.toFixed(1)}`;
  }).join(" ");
}

/**
 * Reusable, touch-transparent SVG overlay rendering either:
 * - `tesla_zap`: 3-pass amber-cased procedural primary + secondary arcs and branching micro-forks
 * - `direct_shots`: rapid-fire tapered comet lightning bolts and impact ripple rings
 */
export function FloatingCoreLightning({
  vfx,
  width,
  height,
  active,
  reduced,
}: {
  vfx: FloatingCoreVfxSnapshot | null;
  width: number;
  height: number;
  active: boolean;
  reduced: boolean;
}) {
  const { mode } = useAppTheme();
  const rawId = useId();
  const glowId = `fcGlow${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  if (!active || reduced || !vfx || width <= 0 || height <= 0) {
    return null;
  }

  const hasTesla = vfx.teslaArc !== null;
  const hasShots = vfx.projectiles.length > 0 || vfx.ripples.length > 0;
  if (!hasTesla && !hasShots) return null;

  const arcStrokes = teslaArcStrokes(mode);
  const shotColors = directShotPalette(mode);
  const arc = vfx.teslaArc;

  return (
    <View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} pointerEvents="none">
        {arc ? (
          <>
            <Defs>
              <RadialGradient id={glowId} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#fffbe1" stopOpacity={1} />
                <Stop offset="0.36" stopColor="#ffed72" stopOpacity={mode === "light" ? 0.92 : 0.88} />
                <Stop offset="0.62" stopColor="#f59e0b" stopOpacity={0.52} />
                <Stop offset="1" stopColor="#ea580c" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle
              cx={arc.anchorX}
              cy={arc.anchorY}
              r={arc.glowRadius}
              fill={`url(#${glowId})`}
            />
            {/* Secondary offset arc (0.55x width) */}
            {arcStrokes.map((stroke, idx) => (
              <Path
                key={`s${idx}`}
                d={arc.secondaryPath}
                stroke={stroke.color}
                strokeWidth={stroke.width * 0.55}
                strokeOpacity={stroke.opacity * 0.72}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
            {/* Primary high-voltage arc (3-pass amber-cased contrast) */}
            {arcStrokes.map((stroke, idx) => (
              <Path
                key={`p${idx}`}
                d={arc.primaryPath}
                stroke={stroke.color}
                strokeWidth={stroke.width}
                strokeOpacity={stroke.opacity}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
            {/* Branching micro-forks */}
            {arc.forkPaths.map((fork, idx) => (
              <Path
                key={`f${idx}`}
                d={fork}
                stroke={arcStrokes[2]!.color}
                strokeWidth={2}
                strokeOpacity={0.9}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
          </>
        ) : null}

        {/* Direct Shots tier: tapered comet tails + 6-point lightning heads */}
        {vfx.projectiles.map((shot) => {
          const p0 = { x: shot.startX, y: shot.startY };
          const p1 = { x: shot.controlX, y: shot.controlY };
          const p2 = { x: shot.targetX, y: shot.targetY };
          const head = evalQuadBezier(p0, p1, p2, shot.t);
          const tailT = Math.max(0, shot.t - 0.24);
          const tail = evalQuadBezier(p0, p1, p2, tailT);
          const angle = evalQuadBezierAngle(p0, p1, p2, shot.t);
          const tailPath = `M${tail.x.toFixed(1)} ${tail.y.toFixed(1)} L${head.x.toFixed(1)} ${head.y.toFixed(1)}`;
          const poly = boltHeadPoints(head.x, head.y, angle);
          return (
            <PathOrHead
              key={shot.id}
              tailPath={tailPath}
              poly={poly}
              casing={shotColors.casing}
              body={shotColors.body}
              core={shotColors.core}
            />
          );
        })}

        {/* Direct Shots impact ripple rings */}
        {vfx.ripples.map((ripple) => (
          <Circle
            key={`r${ripple.id}`}
            cx={ripple.x}
            cy={ripple.y}
            r={Math.max(4, ripple.maxRadius * ripple.t)}
            stroke={shotColors.impactRing}
            strokeWidth={3 * (1 - ripple.t) + 0.8}
            strokeOpacity={Math.max(0, (1 - ripple.t) * 0.85)}
            fill="none"
          />
        ))}
      </Svg>
    </View>
  );
}

function PathOrHead({
  tailPath,
  poly,
  casing,
  body,
  core,
}: {
  tailPath: string;
  poly: string;
  casing: string;
  body: string;
  core: string;
}) {
  return (
    <>
      <Path d={tailPath} stroke={casing} strokeWidth={8} strokeOpacity={0.45} strokeLinecap="round" fill="none" />
      <Path d={tailPath} stroke={body} strokeWidth={4} strokeOpacity={0.92} strokeLinecap="round" fill="none" />
      <Path d={tailPath} stroke={core} strokeWidth={1.6} strokeOpacity={1} strokeLinecap="round" fill="none" />
      <Polygon points={poly} fill={body} stroke={casing} strokeWidth={1.2} strokeLinejoin="round" />
    </>
  );
}

/** One brief expanding gold ring on overtake crossing or arrival (skipped under reduced motion). */
export function FloatingCoreArrivalPulse({
  x,
  y,
  radius,
  trigger,
  reduced,
}: {
  x: number;
  y: number;
  radius: number;
  trigger: number;
  reduced: boolean;
}) {
  const { mode } = useAppTheme();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced || trigger <= 0) return;
    progress.setValue(0);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 680,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [trigger, reduced, progress]);

  if (reduced || trigger <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }

  const size = Math.max(48, Math.round(radius * 2.4));
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 2.9] });
  const opacity = progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.95, 0.8, 0] });

  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute",
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 4,
        borderColor: mode === "light" ? "#d97706" : "#ffd43b",
        opacity,
        transform: [{ scale }],
      }}
    />
  );
}
