import { View } from "react-native";
import { LineLayer, ShapeSource } from "@rnmapbox/maps";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { interpolateColor } from "react-native-reanimated";
import {
  LIQUID_SURGE_CONFIG,
  evaluateGroundCushion,
  evaluateLiquidSurgeSegment,
  raceCourseRacerPosition,
  type LngLat,
  type RaceCourse,
} from "@fitness-battle/shared";
import { FloatingCoreArrivalPulse } from "./floating-core-arrival-pulse";
import { UserAvatar } from "./user-avatar";

export type CourseLiquidSurgeFrame = {
  power: number;
  flowPhase: number;
  overtakePulse: number;
  arrived: boolean;
};

type RoutePosition = ReturnType<typeof raceCourseRacerPosition>;

export function CourseLiquidRoute({ course, position, surge, scrimColor }: {
  course: RaceCourse;
  position: RoutePosition;
  surge: CourseLiquidSurgeFrame;
  scrimColor: string;
}) {
  const { lateralMetres, returning, routeMetres } = position;
  const start = returning ? course.length : 0;
  const end = returning ? 0 : course.length;
  const direction = returning ? -1 : 1;
  const travelled = Math.abs(routeMetres - start);
  const { wakeLengthMeters, taperSegments, zeroIdleEpsilon } = LIQUID_SURGE_CONFIG;
  const sample = (metres: number) => metres === routeMetres
    ? position
    : raceCourseRacerPosition(course, metres, lateralMetres);
  const slice = (from: RoutePosition, to: RoutePosition): LngLat[] => {
    const [low, high] = from.routeMetres < to.routeMetres ? [from, to] : [to, from];
    const first = low.segment + 1;
    const last = course.metres[high.segment] === high.routeMetres ? high.segment : high.segment + 1;
    const corners = lateralMetres
      ? course.metres.slice(first, last).map(metres => sample(metres).coordinate)
      : course.coordinates.slice(first, last);
    return [from.coordinate, ...(from === low ? corners : corners.reverse()), to.coordinate];
  };
  const feature = (coordinates: LngLat[], properties: Record<string, string | number>) => ({
    type: "Feature" as const,
    properties,
    geometry: { type: "LineString" as const, coordinates },
  });
  const features = [];
  if (routeMetres !== end) features.push(feature(slice(position, sample(end)), { role: "ahead" }));
  if (travelled > 0) features.push(feature(slice(sample(start), position), { role: "painted" }));

  if (!surge.arrived && surge.power > zeroIdleEpsilon && travelled > 0) {
    const length = Math.min(wakeLengthMeters, travelled);
    for (let index = 0; index < taperSegments; index++) {
      const from = routeMetres - direction * length * (1 - index / taperSegments);
      const to = routeMetres - direction * length * (1 - (index + 1) / taperSegments);
      const u = 1 - Math.abs(routeMetres - to) / wakeLengthMeters;
      const style = evaluateLiquidSurgeSegment({ ...surge, u });
      if (!style || from === to) continue;
      features.push(feature(slice(sample(from), sample(to)), {
        ...style,
        role: "wake",
        bodyColor: interpolateColor(u, [0, 1], ["#FFB216", "#FFD84C"]),
      }));
    }
  }

  return (
    <ShapeSource id="fuel-route" shape={{ type: "FeatureCollection", features }}>
      <LineLayer id="fuel-ahead" slot="top" filter={["==", ["get", "role"], "ahead"]} style={{
        lineColor: scrimColor, lineOpacity: 0.42, lineWidth: LIQUID_SURGE_CONFIG.baseRibbonWidthPx,
        lineCap: "round", lineJoin: "round", lineEmissiveStrength: 1,
      }} />
      <LineLayer id="fuel-painted" slot="top" filter={["==", ["get", "role"], "painted"]} style={{
        lineColor: "#F6B21A", lineWidth: LIQUID_SURGE_CONFIG.baseRibbonWidthPx,
        lineCap: "round", lineJoin: "round", lineEmissiveStrength: 1,
      }} />
      <LineLayer id="liquid-bloom" slot="top" filter={["==", ["get", "role"], "wake"]} style={{
        lineColor: "#FFB812", lineBlur: 4, lineCap: "butt", lineJoin: "round", lineEmissiveStrength: 1,
        lineWidth: ["get", "bloomWidthPx"], lineOpacity: ["get", "bloomAlpha"],
      }} />
      <LineLayer id="liquid-body" slot="top" filter={["==", ["get", "role"], "wake"]} style={{
        lineColor: ["get", "bodyColor"], lineCap: "butt", lineJoin: "round", lineEmissiveStrength: 1,
        lineWidth: ["get", "bodyWidthPx"], lineOpacity: ["get", "bodyAlpha"],
      }} />
      <LineLayer id="liquid-core" slot="top" filter={["==", ["get", "role"], "wake"]} style={{
        lineColor: "#FFF8CC", lineCap: "butt", lineJoin: "round", lineEmissiveStrength: 1,
        lineWidth: ["get", "coreWidthPx"], lineOpacity: ["get", "coreAlpha"],
      }} />
    </ShapeSource>
  );
}

export function CourseLiquidAvatar({ surge, pitchDeg, width, name, avatarUrl, reduced }: {
  surge: CourseLiquidSurgeFrame;
  pitchDeg: number;
  width: number;
  name: string;
  avatarUrl?: string | null;
  reduced: boolean;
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
      <FloatingCoreArrivalPulse x={center} y={portraitY} radius={size / 2} trigger={Number(surge.arrived)} reduced={reduced} />
    </View>
  );
}
