import { useMemo } from "react";
import { View } from "react-native";
import { LineLayer, ShapeSource } from "@rnmapbox/maps";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { interpolateColor } from "react-native-reanimated";
import {
  LIQUID_SURGE_CONFIG,
  evaluateGroundCushion,
  evaluateLiquidSurgeSegment,
  raceCourseRacerPosition,
  type RaceCourse,
} from "@fitness-battle/shared";
import { UserAvatar } from "./user-avatar";

export type CourseLiquidSurgeFrame = {
  power: number;
  flowPhase: number;
  overtakePulse: number;
  arrived: boolean;
  nativePlayback?: {
    timeline: readonly [number, number, number][];
    passes?: readonly [number, number][];
    startMetres: number;
    distanceMetres: number;
    position: { epoch: number; progress: number };
    playing: boolean;
    speed: number;
    onMode: (native: boolean) => void;
    onProgress: (progress: number, epoch: number) => void;
  };
};

type RoutePosition = ReturnType<typeof raceCourseRacerPosition>;

function longitudeDelta(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}

function projectedY(latitude: number) {
  return Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360)) * 180 / Math.PI;
}

export function courseLiquidTrimDistances(course: RaceCourse) {
  const offsets = [0];
  for (let i = 1; i < course.coordinates.length; i++) {
    const [x, y] = course.coordinates[i];
    const [previousX, previousY] = course.coordinates[i - 1];
    offsets.push(offsets[i - 1] + Math.hypot(longitudeDelta(previousX, x), projectedY(y) - projectedY(previousY)));
  }
  const total = offsets.at(-1) ?? 0;
  return offsets.map(offset => total ? offset / total : 0);
}

export function courseTrimAtPosition(
  course: RaceCourse,
  trimDistances: readonly number[],
  position: RoutePosition,
  preserveEarned = true,
) {
  const { segment, coordinate, metres } = position;
  if (metres <= 0) return 0;
  if (preserveEarned && metres >= course.length) return 1;
  const [lng, lat] = course.coordinates[segment];
  const [nextLng, nextLat] = course.coordinates[segment + 1];
  const y = projectedY(lat);
  const dx = longitudeDelta(lng, nextLng);
  const dy = projectedY(nextLat) - y;
  const squaredLength = dx * dx + dy * dy;
  // Project only onto the known segment, so nearby crossings never compete for the tip.
  const fraction = squaredLength > 0
    ? (longitudeDelta(lng, coordinate[0]) * dx + (projectedY(coordinate[1]) - y) * dy) / squaredLength
    : 0;
  const t = Math.max(0, Math.min(1, fraction));
  return trimDistances[segment] + t * (trimDistances[segment + 1] - trimDistances[segment]);
}

const NATIVE_PAINT = {
  lineColor: "#F6B21A", lineWidth: LIQUID_SURGE_CONFIG.baseRibbonWidthPx,
  lineTrimOffset: [0, 1] as [number, number], lineCap: "round" as const, lineJoin: "round" as const, lineEmissiveStrength: 1,
};

export function CourseLiquidRoute({ course, position, surge, scrimColor, trimDistances, nativePlayback = false }: {
  course: RaceCourse;
  position: RoutePosition;
  surge: CourseLiquidSurgeFrame;
  scrimColor: string;
  trimDistances: number[];
  nativePlayback?: boolean;
}) {
  const shape = useMemo(() => ({
    type: "Feature" as const,
    properties: {},
    geometry: { type: "LineString" as const, coordinates: course.coordinates },
  }), [course]);
  const width = LIQUID_SURGE_CONFIG.baseRibbonWidthPx;
  // The gold records the earned route. Turning back does not erase it.
  const tip = courseTrimAtPosition(course, trimDistances, position);

  return (
    <>
      <ShapeSource id="fuel-route" shape={shape} lineMetrics tolerance={0}>
        <LineLayer id="fuel-ahead" slot="top" style={{
          lineColor: scrimColor, lineOpacity: 0.42, lineWidth: width, lineJoin: "round", lineEmissiveStrength: 1,
        }} />
        {nativePlayback
          ? <LineLayer key="fuel-replay-painted" id="fuel-replay-painted" slot="top" style={NATIVE_PAINT} />
          : <LineLayer key="fuel-painted" id="fuel-painted" slot="top" style={{
            lineColor: "#F6B21A", lineWidth: width, lineTrimOffset: [tip, 1], lineJoin: "round", lineEmissiveStrength: 1,
          }} /> }
      </ShapeSource>
      {!nativePlayback && <CourseLiquidWake course={course} position={position} surge={surge} />}
    </>
  );
}

function CourseLiquidWake({ course, position, surge }: {
  course: RaceCourse;
  position: RoutePosition;
  surge: CourseLiquidSurgeFrame;
}) {
  const { metres } = position;
  const { wakeLengthMeters, taperSegments, zeroIdleEpsilon } = LIQUID_SURGE_CONFIG;
  const active = !surge.arrived && surge.power > zeroIdleEpsilon && metres > 0;

  // The course doubles back at its endpoints. Split any bucket that straddles one.
  const tail = Math.max(0, metres - wakeLengthMeters);
  let previous: RoutePosition | undefined;
  const features = Array.from({ length: active ? taperSegments : 0 }, (_, index) => {
    const from = tail + (metres - tail) * index / taperSegments;
    const to = index + 1 === taperSegments ? metres : tail + (metres - tail) * (index + 1) / taperSegments;
    const u = (to - (metres - wakeLengthMeters)) / wakeLengthMeters;
    const style = evaluateLiquidSurgeSegment({ ...surge, u });
    if (!style) return [];
    const bodyTaper = Math.pow(u, LIQUID_SURGE_CONFIG.bodyTaperExponent);
    const bodyColor = interpolateColor(bodyTaper, [0, 1], ["#F6B21A", "#FFD84C"]);
    const wakeStyle = {
      ...style,
      bodyColor,
      bodyAlpha: 1,
    };
    const parts = [];
    for (let start = from; start < to;) {
      const end = Math.min(to, (Math.floor(start / course.length) + 1) * course.length);
      if (end <= start) break;
      const a = previous?.metres === start ? previous : raceCourseRacerPosition(course, start);
      const b = end === metres ? position : raceCourseRacerPosition(course, end);
      previous = b;
      const [low, high] = a.routeMetres <= b.routeMetres ? [a, b] : [b, a];
      if (low.routeMetres < high.routeMetres) {
        const corners = course.coordinates.slice(low.segment + 1, high.segment + 1);
        const coordinates = [low.coordinate, ...corners, high.coordinate];
        parts.push({
          type: "Feature" as const,
          properties: wakeStyle,
          geometry: { type: "LineString" as const, coordinates },
        });
      }
      start = end;
    }
    return parts;
  }).flat();

  return (
    <ShapeSource id="liquid-surge" shape={{ type: "FeatureCollection", features }}>
      <LineLayer id="liquid-bloom" slot="top" style={{
        lineColor: "#FFB812", lineBlur: 4, lineCap: "round", lineJoin: "round", lineEmissiveStrength: 1,
        lineWidth: ["get", "bloomWidthPx"], lineOpacity: ["get", "bloomAlpha"],
      }} />
      <LineLayer id="liquid-body" slot="top" style={{
        lineColor: ["get", "bodyColor"], lineCap: "round", lineJoin: "round", lineEmissiveStrength: 1,
        lineWidth: ["get", "bodyWidthPx"], lineOpacity: ["get", "bodyAlpha"],
      }} />
      <LineLayer id="liquid-core" slot="top" style={{
        lineColor: "#FFF8CC", lineCap: "round", lineJoin: "round", lineEmissiveStrength: 1,
        lineWidth: ["get", "coreWidthPx"], lineOpacity: ["get", "coreAlpha"],
      }} />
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