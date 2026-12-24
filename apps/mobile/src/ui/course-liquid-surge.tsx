import { useMemo, type ComponentProps } from "react";
import { View } from "react-native";
import { LineLayer, ShapeSource } from "@rnmapbox/maps";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { interpolateColor } from "react-native-reanimated";
import {
  LIQUID_SURGE_CONFIG,
  courseLiquidPaintedTrim,
  courseLiquidWakeTrim,
  evaluateGroundCushion,
  evaluateLiquidSurgeSegment,
  raceCourseRacerPosition,
  type RaceCourse,
} from "@fitness-battle/shared";
import { UserAvatar } from "./user-avatar";
import { courseLiquidPaintedTrimField, courseLiquidWakeLayerFields } from "./course-liquid-wake-styles";

export type CourseLiquidSurgeFrame = {
  power: number;
  flowPhase: number;
  overtakePulse: number;
  arrived: boolean;
};

type RoutePosition = ReturnType<typeof raceCourseRacerPosition>;

function projectedY(latitude: number) {
  return Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360)) * 180 / Math.PI;
}

export function courseLiquidTrimDistances(course: RaceCourse) {
  const offsets = [0];
  for (let i = 1; i < course.coordinates.length; i++) {
    const [x, y] = course.coordinates[i];
    const [previousX, previousY] = course.coordinates[i - 1];
    offsets.push(offsets[i - 1] + Math.hypot(((x - previousX + 540) % 360) - 180, projectedY(y) - projectedY(previousY)));
  }
  const total = offsets.at(-1) ?? 0;
  return offsets.map(offset => total ? offset / total : 0);
}

export function CourseLiquidRoute({ course, position, surge, scrimColor, trimDistances, nativeClock, simpleWake }: {
  course: RaceCourse;
  position: RoutePosition;
  surge: CourseLiquidSurgeFrame;
  scrimColor: string;
  trimDistances: number[];
  nativeClock: boolean;
  simpleWake: boolean;
}) {
  const shape = useMemo(() => ({
    type: "Feature" as const,
    properties: {},
    geometry: { type: "LineString" as const, coordinates: course.coordinates },
  }), [course]);
  const width = LIQUID_SURGE_CONFIG.baseRibbonWidthPx;
  const { segment, routeMetres, returning } = position;
  const t = (routeMetres - course.metres[segment]) / (course.metres[segment + 1] - course.metres[segment]);
  const tip = trimDistances[segment] + t * (trimDistances[segment + 1] - trimDistances[segment]);
  const wake = evaluateLiquidSurgeSegment({ ...surge, u: 1, power: surge.arrived ? 0 : surge.power });
  const wakeReach = LIQUID_SURGE_CONFIG.wakeLengthMeters / course.length;
  const [wakeLo, wakeHi] = courseLiquidWakeTrim(tip, returning, wakeReach);
  const lo = wakeLo;
  const hi = wakeHi;
  const paintedTrim: [number, number] = [...courseLiquidPaintedTrim(tip, returning)];
  const wakeTrim: [number, number] = [lo, hi];
  type Gradient = NonNullable<ComponentProps<typeof LineLayer>["style"]>["lineGradient"];
  const wakeGradient = (color: string): Gradient => {
    if (nativeClock || hi <= lo) return undefined;
    return [
      "case", ["all", [">=", ["line-progress"], lo], ["<=", ["line-progress"], hi]],
      ["interpolate", ["linear"], ["line-progress"], lo, returning ? color : "transparent", hi, returning ? "transparent" : color],
      "transparent",
    ];
  };
  const wakeFields = courseLiquidWakeLayerFields(nativeClock, wakeTrim);
  const bloomGradient = wakeFields.useLineGradient ? wakeGradient("#FFB812") : undefined;
  const bodyGradient = wakeFields.useLineGradient ? wakeGradient("#FFD84C") : undefined;
  const coreGradient = wakeFields.useLineGradient ? wakeGradient("#FFF8CC") : undefined;

  const bloomStyle = useMemo(() => ({
    lineColor: "transparent",
    lineTrimColor: "#FFB812",
    lineTrimOffset: wakeFields.lineTrimOffset,
    lineOpacity: simpleWake ? wake?.bodyAlpha ?? 0 : wake?.bloomAlpha ?? 0,
    lineBlur: simpleWake ? 2 : 4,
    lineJoin: "round" as const,
    lineWidth: wake?.bloomWidthPx ?? width,
    lineGradient: bloomGradient,
    lineEmissiveStrength: 1,
  }), [wakeFields.lineTrimOffset, bloomGradient, simpleWake, wake?.bodyAlpha, wake?.bloomAlpha, wake?.bloomWidthPx, width]);
  const bodyStyle = useMemo(() => ({
    lineColor: "transparent",
    lineTrimColor: "#FFD84C",
    lineTrimOffset: wakeFields.lineTrimOffset,
    lineGradient: bodyGradient,
    lineOpacity: simpleWake ? 0 : wake?.bodyAlpha ?? 0,
    lineJoin: "round" as const,
    lineWidth: wake?.bodyWidthPx ?? width,
    lineEmissiveStrength: 1,
  }), [wakeFields.lineTrimOffset, bodyGradient, simpleWake, wake?.bodyAlpha, wake?.bodyWidthPx, width]);
  const coreStyle = useMemo(() => ({
    lineColor: "transparent",
    lineTrimColor: "#FFF8CC",
    lineTrimOffset: wakeFields.lineTrimOffset,
    lineGradient: coreGradient,
    lineOpacity: simpleWake ? 0 : wake?.coreAlpha ?? 0,
    lineJoin: "round" as const,
    lineWidth: wake?.coreWidthPx ?? 0,
    lineEmissiveStrength: 1,
  }), [wakeFields.lineTrimOffset, coreGradient, simpleWake, wake?.coreAlpha, wake?.coreWidthPx]);

  return (
    <ShapeSource id="fuel-route" shape={shape} lineMetrics tolerance={0}>
      <LineLayer id="fuel-ahead" slot="top" style={{
        lineColor: scrimColor, lineOpacity: 0.42, lineWidth: width, lineJoin: "round", lineEmissiveStrength: 1,
      }} />
      <LineLayer id="fuel-painted" slot="top" style={{
        lineColor: "#F6B21A",
        lineWidth: width,
        lineTrimOffset: courseLiquidPaintedTrimField(nativeClock, paintedTrim),
        lineJoin: "round",
        lineEmissiveStrength: 1,
      }} />
      <LineLayer id="liquid-bloom" slot="top" style={bloomStyle} />
      <LineLayer id="liquid-body" slot="top" style={bodyStyle} />
      <LineLayer id="liquid-core" slot="top" style={coreStyle} />
    </ShapeSource>
  );
}

export function CourseLiquidAvatar({ surge, pitchDeg, width, name, avatarUrl }: {
  surge: CourseLiquidSurgeFrame;
  pitchDeg: number;
  width: number;
  name: string;
  avatarUrl?: string | null;
}) {
  const power = surge.arrived || surge.power <= LIQUID_SURGE_CONFIG.zeroIdleEpsilon ? 0 : surge.power;
  const cushion = evaluateGroundCushion({ ...surge, power, pitchDeg });
  const size = width * 0.14;
  const border = width * 0.01;
  const box = Math.max(80, size * 1.6);
  const center = box / 2;
  const portraitY = center - size / 2;

  return (
    <View collapsable={false} pointerEvents="none" style={{ width: box, height: box }}>
      {cushion ? (
        <Svg width={box} height={box} style={{ position: "absolute" }}>
          <Defs>
            <RadialGradient id="molten" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#FFFAD6" stopOpacity={0.86} />
              <Stop offset="0.48" stopColor="#FFC21C" stopOpacity={0.56} />
              <Stop offset="0.78" stopColor="#F69812" stopOpacity={0.2} />
              <Stop offset="1" stopColor="#F69812" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx={center} cy={center} rx={cushion.rx} ry={cushion.ry} opacity={cushion.opacity} fill="url(#molten)" />
        </Svg>
      ) : null}
      <View style={{
        position: "absolute", left: center - size / 2, top: portraitY - size / 2,
        width: size, height: size, borderRadius: size / 2, borderWidth: border,
        borderColor: interpolateColor(power, [0, 1], ["#FFBC13", "#FFF4BA"]),
        shadowColor: power ? "#FFB812" : "#172D3D",
        shadowOpacity: 0.28 + 0.4 * power,
        shadowRadius: 5 + 8 * power,
        shadowOffset: { width: 0, height: 3 },
        transform: [
          { translateY: width * LIQUID_SURGE_CONFIG.avatarBoostLiftCqw / 100 * power },
          { scale: 1 + (LIQUID_SURGE_CONFIG.avatarBoostScale - 1) * power },
        ],
      }}>
        <UserAvatar src={avatarUrl} name={name} size={size - 2 * border} />
      </View>
    </View>
  );
}