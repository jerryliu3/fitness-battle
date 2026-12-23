import { useRef, type ComponentRef } from "react";
import { View } from "react-native";
import { Image as MapImage, Images, LineLayer, MarkerView, ShapeSource, SymbolLayer } from "@rnmapbox/maps";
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

export function CourseLiquidRoute({ course, position, surge, scrimColor, width, reduced }: {
  course: RaceCourse;
  position: RoutePosition & { name: string; avatarUrl?: string | null };
  surge: CourseLiquidSurgeFrame;
  scrimColor: string;
  width: number;
  reduced: boolean;
}) {
  const portraitImage = useRef<ComponentRef<typeof MapImage>>(null);
  const size = Math.round(width * 0.14);
  const border = Math.max(2, Math.round(width * 0.01));
  const power = surge.arrived || surge.power <= LIQUID_SURGE_CONFIG.zeroIdleEpsilon ? 0 : surge.power;
  // Pitch the cushion in the map renderer along with the course.
  const cushion = evaluateGroundCushion({ ...surge, power, pitchDeg: 0 });
  const { lateralMetres, returning, routeMetres } = position;
  const start = returning ? course.length : 0;
  const end = returning ? 0 : course.length;
  const direction = returning ? -1 : 1;
  const travelled = Math.abs(routeMetres - start);
  const { wakeLengthMeters, taperSegments } = LIQUID_SURGE_CONFIG;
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
  const features: Array<ReturnType<typeof feature> | {
    type: "Feature";
    properties: { role: string; scale: number; lift: number[]; cushionSize: number; cushionOpacity: number };
    geometry: { type: "Point"; coordinates: LngLat };
  }> = [{
    type: "Feature",
    properties: {
      role: "avatar",
      scale: 1 + (LIQUID_SURGE_CONFIG.avatarBoostScale - 1) * power,
      lift: [0, width * LIQUID_SURGE_CONFIG.avatarBoostLiftCqw / 100 * power],
      cushionSize: (cushion?.rx ?? 0) / 40,
      cushionOpacity: cushion?.opacity ?? 0,
    },
    geometry: { type: "Point", coordinates: position.coordinate },
  }];
  if (routeMetres !== end) features.push(feature(slice(position, sample(end)), { role: "ahead" }));
  if (travelled > 0) features.push(feature(slice(sample(start), position), { role: "painted" }));

  if (power > 0 && travelled > 0) {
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
    <>
      <Images>
        <MapImage name="fuel-avatar" ref={portraitImage} key={position.avatarUrl ?? position.name}>
          <View collapsable={false} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: border, borderColor: "#FFBC13" }}>
            <UserAvatar src={position.avatarUrl} name={position.name} size={size - 2 * border}
              onLoadEnd={() => portraitImage.current?.refresh()} />
          </View>
        </MapImage>
        <MapImage name="fuel-cushion">
          <View collapsable={false} style={{ width: 80, height: 80 }}>
            <Svg width={80} height={80}>
              <Defs>
                <RadialGradient id="molten" cx="50%" cy="50%" rx="50%" ry="50%">
                  <Stop offset="0" stopColor="#FFFAD6" stopOpacity={0.86} />
                  <Stop offset="0.48" stopColor="#FFC21C" stopOpacity={0.56} />
                  <Stop offset="0.78" stopColor="#F69812" stopOpacity={0.2} />
                  <Stop offset="1" stopColor="#F69812" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Ellipse cx={40} cy={40} rx={40} ry={40} fill="url(#molten)" />
            </Svg>
          </View>
        </MapImage>
      </Images>
      {/* A single source commit keeps the portrait and wake on the same rendered sample. */}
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
        <SymbolLayer id="fuel-cushion" slot="top" filter={["==", ["get", "role"], "avatar"]} style={{
          iconImage: "fuel-cushion", iconSize: ["get", "cushionSize"], iconOpacity: ["get", "cushionOpacity"],
          iconPitchAlignment: "map", iconAllowOverlap: true, iconIgnorePlacement: true,
        }} />
        <SymbolLayer id="fuel-avatar" slot="top" filter={["==", ["get", "role"], "avatar"]} style={{
          iconImage: "fuel-avatar", iconSize: ["get", "scale"], iconOffset: ["get", "lift"],
          iconAnchor: "bottom", iconPitchAlignment: "viewport", iconRotationAlignment: "viewport",
          iconAllowOverlap: true, iconIgnorePlacement: true,
        }} />
      </ShapeSource>
      {surge.arrived && !reduced ? (
        <MarkerView coordinate={position.coordinate} anchor={{ x: 0.5, y: 0.5 }} allowOverlap allowOverlapWithPuck allowZElevate={false}>
          <View collapsable={false} pointerEvents="none" style={{ width: size * 4, height: size * 4 }}>
            <FloatingCoreArrivalPulse x={size * 2} y={size * 1.5} radius={size / 2} trigger={1} reduced={false} />
          </View>
        </MarkerView>
      ) : null}
    </>
  );
}
