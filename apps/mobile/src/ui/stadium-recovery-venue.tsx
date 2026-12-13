import { useId, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, Text, View, useWindowDimensions } from "react-native";
import * as SvgModule from "react-native-svg";
import {
  COURSE_MARKER_GROUND_CLEARANCE,
  DEFAULT_VENUE_CAMERA,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  STADIUM_LIGHTNING_PATH,
  assignVenueStations,
  clampVenueCamera,
  computeRecoveryFillFraction,
  computeSharedStrengthScale,
  computeStrengthPlateStack,
  formatImmersiveScore,
  projectVenuePoint,
  venueOvalPolygonPoints,
  venuePointsAttr,
  type VenueAthleteInput,
  type VenueCameraState,
  type VenueKind,
} from "@fitness-battle/shared";
import { useAppTheme, useThemeColors } from "../theme";
import { MapHudBackdrop, useMapHud } from "./map-hud";
import { chartTextProps, textStyle } from "./section";

function svgTag<K extends keyof typeof SvgModule>(
  key: K,
  fallback: string,
): (typeof SvgModule)[K] {
  return (key in SvgModule ? SvgModule[key] : fallback) as (typeof SvgModule)[K];
}

const Svg = svgTag("default", "Svg");
const G = svgTag("G", "SvgG");
const Ellipse = svgTag("Ellipse", "SvgEllipse");
const Circle = svgTag("Circle", "SvgCircle");
const Rect = svgTag("Rect", "SvgRect");
const Polygon = svgTag("Polygon", "SvgPolygon");
const Line = svgTag("Line", "SvgLine");
const Path = svgTag("Path", "SvgPath");
const ClipPath = svgTag("ClipPath", "SvgClipPath");
const Defs = svgTag("Defs", "SvgDefs");
const SvgImage = svgTag("Image", "SvgImage");
const SvgText = svgTag("Text", "SvgText");

/** Interactive 3D projected venue for non-GPS Strength (Stadium) and Sleep (Battery-Only Recovery Hall). */
export function StadiumRecoveryVenue({
  kind,
  athletes,
  unit,
  roundSeed,
  selectedId,
  onSelectAthlete,
  controlsBottom = 140,
}: {
  kind: VenueKind;
  athletes: readonly VenueAthleteInput[];
  unit: string;
  roundSeed: string;
  selectedId: string | null;
  onSelectAthlete(id: string): void;
  controlsBottom?: number;
}) {
  const clipPrefix = useId();
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const hud = useMapHud();
  const dark = mode === "dark";
  const dims = useWindowDimensions();
  const [size, setSize] = useState({ width: dims.width, height: Math.max(420, dims.height * 0.72) });
  const [camera, setCamera] = useState<VenueCameraState>(DEFAULT_VENUE_CAMERA);
  const [interactionMode, setInteractionMode] = useState<"orbit" | "pan">("orbit");
  const interactionModeRef = useRef(interactionMode);
  interactionModeRef.current = interactionMode;

  const dragRef = useRef<{ lastX: number; lastY: number }>({
    lastX: 0,
    lastY: 0,
  });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2,
        onPanResponderGrant: () => {
          dragRef.current = { lastX: 0, lastY: 0 };
        },
        onPanResponderMove: (_, g) => {
          const dx = g.dx - dragRef.current.lastX;
          const dy = g.dy - dragRef.current.lastY;
          dragRef.current.lastX = g.dx;
          dragRef.current.lastY = g.dy;
          setCamera((prev) => {
            if (interactionModeRef.current === "pan") {
              return clampVenueCamera({
                ...prev,
                panX: prev.panX - dx / (130 * prev.zoom),
                panZ: prev.panZ - dy / (110 * prev.zoom),
              });
            }
            return clampVenueCamera({
              ...prev,
              yaw: prev.yaw + dx * 0.006,
              pitch: prev.pitch + dy * 0.005,
            });
          });
        },
      }),
    [],
  );

  const stations = useMemo(
    () => assignVenueStations(athletes.map((a) => a.id), roundSeed),
    [athletes, roundSeed],
  );
  const stationById = useMemo(
    () => new Map(stations.map((s) => [s.id, s])),
    [stations],
  );

  const strengthScale = useMemo(
    () => computeSharedStrengthScale(athletes.map((a) => a.value), 1),
    [athletes],
  );
  const recoveryCeiling = useMemo(() => {
    const vals = athletes
      .map((a) => a.value)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    return Math.max(100, vals.length ? Math.max(...vals) : 100);
  }, [athletes]);

  const sortedStations = useMemo(() => {
    return athletes
      .map((athlete) => {
        const station = stationById.get(athlete.id);
        if (!station) return null;
        const proj = projectVenuePoint(station.worldX, 0, station.worldZ, camera, size);
        return { athlete, station, proj };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => b.proj.depth - a.proj.depth);
  }, [athletes, stationById, camera, size]);

  const centerOnSelected = () => {
    const target = selectedId ? stationById.get(selectedId) : stations[0];
    if (!target) return;
    setCamera((prev) =>
      clampVenueCamera({
        ...prev,
        panX: target.worldX,
        panZ: target.worldZ,
        zoom: Math.max(prev.zoom, 1.35),
      }),
    );
  };

  const resetOverview = () => setCamera(DEFAULT_VENUE_CAMERA);

  const skyTop = dark ? "#141D22" : "#C5D7D7";
  const skyBottom = dark ? "#1D282D" : "#E0E8E4";

  // Room/Stadium geometry projected cleanly in world coordinates
  const stadiumBackdrop =
    kind === "stadium" ? (
      <G>
        {/* Outer earth apron */}
        <Polygon
          points={venueOvalPolygonPoints(1.62, 1.32, -0.02, camera, size, 48)}
          fill={dark ? "#353A36" : "#DDD6C5"}
        />
        {/* Grandstand canopy on far side */}
        <Polygon
          points={venuePointsAttr([
            projectVenuePoint(-1.25, 0, -1.16, camera, size),
            projectVenuePoint(1.25, 0, -1.16, camera, size),
            projectVenuePoint(1.12, 0.36, -1.04, camera, size),
            projectVenuePoint(-1.12, 0.36, -1.04, camera, size),
          ])}
          fill={dark ? "#2E3538" : "#C7C2B4"}
          stroke={dark ? "#465056" : "#B2AC9E"}
          strokeWidth={1}
        />
        <Polygon
          points={venuePointsAttr([
            projectVenuePoint(-1.18, 0.38, -1.06, camera, size),
            projectVenuePoint(1.18, 0.38, -1.06, camera, size),
            projectVenuePoint(1.14, 0.44, -0.9, camera, size),
            projectVenuePoint(-1.14, 0.44, -0.9, camera, size),
          ])}
          fill={dark ? "#465055" : "#E8E4D9"}
        />
        {/* 4-lane terracotta oval track */}
        <Polygon
          points={venueOvalPolygonPoints(1.38, 1.06, -0.01, camera, size, 48)}
          fill={dark ? "#8E4B39" : "#BA6C52"}
          stroke="rgba(255,255,255,0.45)"
          strokeWidth={1.2}
        />
        <Polygon
          points={venueOvalPolygonPoints(1.28, 0.98, -0.008, camera, size, 48)}
          fill="none"
          stroke="rgba(255,255,255,0.34)"
          strokeWidth={0.9}
        />
        <Polygon
          points={venueOvalPolygonPoints(1.19, 0.9, -0.006, camera, size, 48)}
          fill="none"
          stroke="rgba(255,255,255,0.34)"
          strokeWidth={0.9}
        />
        {/* Natural green infield where all platforms live */}
        <Polygon
          points={venueOvalPolygonPoints(1.1, 0.82, 0, camera, size, 48)}
          fill={dark ? "#425B41" : "#7B976E"}
          stroke="rgba(255,255,255,0.55)"
          strokeWidth={1.5}
        />
        {/* Subtle infield stripe */}
        <Polygon
          points={venuePointsAttr([
            projectVenuePoint(-0.55, 0.002, -0.58, camera, size),
            projectVenuePoint(0.55, 0.002, -0.58, camera, size),
            projectVenuePoint(0.55, 0.002, 0.58, camera, size),
            projectVenuePoint(-0.55, 0.002, 0.58, camera, size),
          ])}
          fill={dark ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.06)"}
        />
      </G>
    ) : (
      <G>
        {/* Cutaway recovery hall back wall */}
        <Polygon
          points={venuePointsAttr([
            projectVenuePoint(-1.26, 0, -0.96, camera, size),
            projectVenuePoint(1.26, 0, -0.96, camera, size),
            projectVenuePoint(1.26, 1.35, -0.96, camera, size),
            projectVenuePoint(-1.26, 1.35, -0.96, camera, size),
          ])}
          fill={dark ? "#282622" : "#DCD5C3"}
          stroke={dark ? "#3D3A34" : "#C5BDA9"}
          strokeWidth={1}
        />
        {/* Soft daylight clerestory windows on back wall */}
        {[-0.86, -0.28, 0.28, 0.86].map((wx, idx) => (
          <Polygon
            key={idx}
            points={venuePointsAttr([
              projectVenuePoint(wx - 0.2, 0.88, -0.955, camera, size),
              projectVenuePoint(wx + 0.2, 0.88, -0.955, camera, size),
              projectVenuePoint(wx + 0.2, 1.18, -0.955, camera, size),
              projectVenuePoint(wx - 0.2, 1.18, -0.955, camera, size),
            ])}
            fill={dark ? "#3F545B" : "#9BB4BA"}
            opacity={0.72}
          />
        ))}
        {/* Cutaway floor planks */}
        <Polygon
          points={venuePointsAttr([
            projectVenuePoint(-1.26, 0, -0.96, camera, size),
            projectVenuePoint(1.26, 0, -0.96, camera, size),
            projectVenuePoint(1.26, 0, 0.96, camera, size),
            projectVenuePoint(-1.26, 0, 0.96, camera, size),
          ])}
          fill={dark ? "#33302A" : "#E5DFC9"}
          stroke={dark ? "#49453D" : "#C8BFA8"}
          strokeWidth={1.2}
        />
        {[-0.64, -0.32, 0, 0.32, 0.64].map((pz, idx) => {
          const p1 = projectVenuePoint(-1.24, 0.002, pz, camera, size);
          const p2 = projectVenuePoint(1.24, 0.002, pz, camera, size);
          return (
            <Line
              key={idx}
              x1={p1.sx}
              y1={p1.sy}
              x2={p2.sx}
              y2={p2.sy}
              stroke={dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"}
              strokeWidth={1}
            />
          );
        })}
      </G>
    );

  return (
    <View
      style={{ flex: 1, backgroundColor: skyBottom, position: "relative" }}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) setSize({ width, height });
      }}
      {...panResponder.panHandlers}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "45%",
          backgroundColor: skyTop,
        }}
      />
      <Svg width={size.width} height={size.height}>
        {stadiumBackdrop}
        {sortedStations.map(({ athlete, station, proj }) => {
          const isSelected = Boolean(selectedId && athlete.id === selectedId);
          const s = Math.max(0.55, Math.min(1.65, proj.scale));
          const platRx = 26 * s;
          const platRy = 10 * s;
          const fillMain = isSelected ? PARTICIPANT_SELECTED_GOLD : PARTICIPANT_UNSELECTED_SILVER;
          const fillDark = isSelected ? "#D99600" : "#7E858E";
          const fillTop = isSelected ? "#FFC933" : "#B5BDC6";
          const avatarR = (isSelected ? 15 : 12.5) * Math.min(1.25, Math.max(0.85, s));

          let topYWorld = 0.05;
          let scoreText = "—";
          let stackElement: React.ReactNode = null;

          if (kind === "stadium") {
            const stack = computeStrengthPlateStack(
              athlete.value,
              strengthScale.unitPerPlate,
              strengthScale.maxUnits,
            );
            scoreText = athlete.value === null || !Number.isFinite(athlete.value) ? "—" : formatImmersiveScore(athlete.value, unit);
            if (stack && (stack.fullPlates > 0 || stack.partialFraction > 0)) {
              const plateHWorld = Math.min(0.11, 0.85 / Math.max(3, strengthScale.maxUnits));
              const items: React.ReactNode[] = [];
              const totalCount = stack.fullPlates + (stack.partialFraction > 0 ? 1 : 0);
              for (let idx = 0; idx < totalCount; idx++) {
                const frac = idx < stack.fullPlates ? 1 : stack.partialFraction;
                const y0 = idx * plateHWorld;
                const y1 = y0 + plateHWorld * frac;
                const b = projectVenuePoint(station.worldX, y0, station.worldZ, camera, size);
                const t = projectVenuePoint(station.worldX, y1, station.worldZ, camera, size);
                const prx = 20 * s;
                const pry = 7.5 * s;
                const isHighest = idx === totalCount - 1;
                items.push(
                  <G key={idx}>
                    <Path
                      d={`M ${(b.sx - prx).toFixed(1)} ${b.sy.toFixed(1)} L ${(t.sx - prx).toFixed(1)} ${t.sy.toFixed(1)} A ${prx.toFixed(1)} ${pry.toFixed(1)} 0 0 1 ${(t.sx + prx).toFixed(1)} ${t.sy.toFixed(1)} L ${(b.sx + prx).toFixed(1)} ${b.sy.toFixed(1)} A ${prx.toFixed(1)} ${pry.toFixed(1)} 0 0 1 ${(b.sx - prx).toFixed(1)} ${b.sy.toFixed(1)} Z`}
                      fill={fillDark}
                    />
                    <Ellipse cx={t.sx} cy={t.sy} rx={prx} ry={pry} fill={fillMain} stroke={fillDark} strokeWidth={0.8} />
                    {isHighest ? (
                      <G>
                        <Ellipse cx={t.sx} cy={t.sy} rx={prx * 0.68} ry={pry * 0.68} fill="none" stroke={fillTop} strokeWidth={1} />
                        <Ellipse cx={t.sx} cy={t.sy} rx={prx * 0.24} ry={pry * 0.24} fill="#252C33" />
                      </G>
                    ) : null}
                  </G>,
                );
              }
              topYWorld = (stack.fullPlates + stack.partialFraction) * plateHWorld;
              stackElement = <G>{items}</G>;
            }
          } else {
            const fillFraction = computeRecoveryFillFraction(athlete.value, recoveryCeiling);
            scoreText = athlete.value === null || !Number.isFinite(athlete.value) ? "—" : `${athlete.value.toFixed(1)}`;
            const vesselH = 0.72;
            const b = projectVenuePoint(station.worldX, 0.02, station.worldZ, camera, size);
            const t = projectVenuePoint(station.worldX, vesselH + 0.02, station.worldZ, camera, size);
            const rx = 20 * s;
            const ry = 7.2 * s;
            const filledTop =
              fillFraction !== null && fillFraction > 0
                ? projectVenuePoint(
                    station.worldX,
                    0.02 + vesselH * fillFraction,
                    station.worldZ,
                    camera,
                    size,
                  )
                : null;
            topYWorld = vesselH + 0.02;
            stackElement = (
              <G>
                {/* Open-top translucent battery glass vessel */}
                <Path
                  d={`M ${(b.sx - rx).toFixed(1)} ${b.sy.toFixed(1)} L ${(t.sx - rx).toFixed(1)} ${t.sy.toFixed(1)} L ${(t.sx + rx).toFixed(1)} ${t.sy.toFixed(1)} L ${(b.sx + rx).toFixed(1)} ${b.sy.toFixed(1)} Z`}
                  fill="rgba(255,255,255,0.3)"
                />
                {filledTop ? (
                  <G>
                    <Path
                      d={`M ${(b.sx - rx + 1.5).toFixed(1)} ${b.sy.toFixed(1)} L ${(filledTop.sx - rx + 1.5).toFixed(1)} ${filledTop.sy.toFixed(1)} L ${(filledTop.sx + rx - 1.5).toFixed(1)} ${filledTop.sy.toFixed(1)} L ${(b.sx + rx - 1.5).toFixed(1)} ${b.sy.toFixed(1)} Z`}
                      fill={fillMain}
                      opacity={0.88}
                    />
                    <Ellipse cx={filledTop.sx} cy={filledTop.sy} rx={rx - 1.5} ry={ry * 0.9} fill={fillTop} />
                  </G>
                ) : null}
                {/* Open rim & glass edge */}
                <Ellipse cx={b.sx} cy={b.sy} rx={rx} ry={ry} fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth={1.1} />
                <Line x1={b.sx - rx} y1={b.sy} x2={t.sx - rx} y2={t.sy} stroke="rgba(255,255,255,0.65)" strokeWidth={1.1} />
                <Line x1={b.sx + rx} y1={b.sy} x2={t.sx + rx} y2={t.sy} stroke="rgba(255,255,255,0.65)" strokeWidth={1.1} />
                <Ellipse cx={t.sx} cy={t.sy} rx={rx} ry={ry} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={1.2} />
                {/* Centered lightning bolt */}
                <G transform={`translate(${((b.sx + t.sx) / 2).toFixed(1)} ${((b.sy + t.sy) / 2).toFixed(1)}) scale(${(s * 0.85).toFixed(2)})`}>
                  <Path d={STADIUM_LIGHTNING_PATH} fill="#1E252B" opacity={0.72} />
                </G>
              </G>
            );
          }

          const topProj = projectVenuePoint(station.worldX, topYWorld, station.worldZ, camera, size);
          const avatarCenterY = topProj.sy - COURSE_MARKER_GROUND_CLEARANCE - avatarR;

          return (
            <G key={athlete.id}>
              {/* Station pedestal contact shadow & neutral platform */}
              <Ellipse cx={proj.sx} cy={proj.sy + 3} rx={platRx * 1.08} ry={platRy * 1.08} fill="#14181D" opacity={0.14} />
              <Rect
                x={proj.sx - platRx}
                y={proj.sy - platRy}
                width={platRx * 2}
                height={platRy * 2}
                rx={6 * s}
                fill={dark ? "#545B62" : "#D6D8D4"}
                stroke={isSelected ? PARTICIPANT_SELECTED_GOLD : dark ? "#687078" : "#B6BCB7"}
                strokeWidth={isSelected ? 1.8 : 1}
              />
              {stackElement}
              {/* Top shadow-only avatar anchor */}
              <Ellipse cx={topProj.sx} cy={topProj.sy} rx={avatarR * 0.72} ry={avatarR * 0.24} fill="#14181D" opacity={0.26} />
              {isSelected ? (
                <Circle cx={topProj.sx} cy={avatarCenterY} r={avatarR + 3.5} fill={PARTICIPANT_SELECTED_GOLD} opacity={0.28} />
              ) : null}
              <Circle cx={topProj.sx} cy={avatarCenterY} r={avatarR} fill={c.card} />
              {!athlete.mystery && athlete.avatarUrl ? (
                <>
                  <Defs>
                    <ClipPath id={`${clipPrefix}-${athlete.id}`}>
                      <Circle cx={topProj.sx} cy={avatarCenterY} r={avatarR} />
                    </ClipPath>
                  </Defs>
                  <SvgImage
                    href={{ uri: athlete.avatarUrl }}
                    x={topProj.sx - avatarR}
                    y={avatarCenterY - avatarR}
                    width={avatarR * 2}
                    height={avatarR * 2}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath={`url(#${clipPrefix}-${athlete.id})`}
                  />
                </>
              ) : (
                <SvgText {...chartTextProps()} x={topProj.sx} y={avatarCenterY + 4} textAnchor="middle" fill={c.ink}>
                  {athlete.mystery ? "?" : athlete.initials}
                </SvgText>
              )}
              <Circle
                cx={topProj.sx}
                cy={avatarCenterY}
                r={avatarR}
                fill="none"
                stroke={isSelected ? PARTICIPANT_SELECTED_GOLD : PARTICIPANT_UNSELECTED_SILVER}
                strokeWidth={isSelected ? 2.4 : 1.5}
              />
              {/* Compact score plaque below pedestal */}
              <Rect
                x={proj.sx - 34}
                y={proj.sy + platRy + 4}
                width={68}
                height={28}
                rx={8}
                fill={c.card}
                stroke={isSelected ? PARTICIPANT_SELECTED_GOLD : c.line}
                strokeWidth={isSelected ? 1.5 : 1}
              />
              <SvgText {...chartTextProps()} x={proj.sx} y={proj.sy + platRy + 16} textAnchor="middle" fill={c.muted}>
                {athlete.you ? "You" : athlete.name.split(" ")[0]}
              </SvgText>
              <SvgText {...chartTextProps()} x={proj.sx} y={proj.sy + platRy + 28} textAnchor="middle" fill={c.ink}>
                {scoreText}
              </SvgText>
            </G>
          );
        })}
      </Svg>

      {/* Accessible direct-tap station overlays covering platform + stack + elevated avatar */}
      {sortedStations.map(({ athlete, station, proj }) => {
        const isSelected = Boolean(selectedId && athlete.id === selectedId);
        const s = Math.max(0.55, Math.min(1.65, proj.scale));
        const platRy = 10 * s;
        const avatarR = (isSelected ? 15 : 12.5) * Math.min(1.25, Math.max(0.85, s));
        let topYWorld = 0.05;
        if (kind === "stadium") {
          const stack = computeStrengthPlateStack(athlete.value, strengthScale.unitPerPlate, strengthScale.maxUnits);
          if (stack && (stack.fullPlates > 0 || stack.partialFraction > 0)) {
            const plateHWorld = Math.min(0.11, 0.85 / Math.max(3, strengthScale.maxUnits));
            topYWorld = (stack.fullPlates + stack.partialFraction) * plateHWorld;
          }
        } else {
          topYWorld = 0.74;
        }
        const topProj = projectVenuePoint(station.worldX, topYWorld, station.worldZ, camera, size);
        const avatarCenterY = topProj.sy - COURSE_MARKER_GROUND_CLEARANCE - avatarR;
        const boxTop = Math.max(0, Math.min(proj.sy - 64, avatarCenterY - avatarR - 6));
        const boxBottom = Math.max(boxTop + 88, proj.sy + platRy + 34);
        return (
          <Pressable
            key={`tap-${athlete.id}`}
            accessibilityRole="button"
            accessibilityLabel={`Select ${athlete.you ? "You" : athlete.name}`}
            onPress={() => onSelectAthlete(athlete.id)}
            style={{
              position: "absolute",
              left: Math.max(0, proj.sx - 34),
              top: boxTop,
              width: 68,
              height: boxBottom - boxTop,
            }}
          />
        );
      })}

      {/* Right-hand camera controls matching stadium_final_overview.png */}
      <View
        style={{
          position: "absolute",
          right: 12,
          bottom: controlsBottom + 16,
          gap: 8,
          alignItems: "center",
        }}
      >
        {[
          {
            label: "Zoom in",
            text: "+",
            onPress: () => setCamera((p) => clampVenueCamera({ ...p, zoom: p.zoom * 1.25 })),
          },
          {
            label: "Zoom out",
            text: "−",
            onPress: () => setCamera((p) => clampVenueCamera({ ...p, zoom: p.zoom / 1.25 })),
          },
          { label: "Center on athlete", text: "◎", onPress: centerOnSelected },
          { label: "Overview all athletes", text: "⛶", onPress: resetOverview },
        ].map((btn) => (
          <Pressable
            key={btn.label}
            accessibilityRole="button"
            accessibilityLabel={btn.label}
            onPress={btn.onPress}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: "rgba(20, 20, 19, 0.72)",
              borderWidth: 1,
              borderColor: "rgba(255, 255, 255, 0.16)",
              alignItems: "center",
              justifyContent: "center",
              ...hud.chrome,
            }}
          >
            <MapHudBackdrop radius={20} />
            <Text style={{ ...textStyle("label"), color: hud.ink }}>{btn.text}</Text>
          </Pressable>
        ))}
      </View>

      {/* Orbit / Pan toggle pill */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Camera mode: ${interactionMode === "orbit" ? "Orbit" : "Pan"}. Tap to switch.`}
        onPress={() => setInteractionMode((m) => (m === "orbit" ? "pan" : "orbit"))}
        style={{
          position: "absolute",
          left: 12,
          bottom: controlsBottom + 16,
          minHeight: 34,
          paddingHorizontal: 12,
          borderRadius: 17,
          backgroundColor: "rgba(20, 20, 19, 0.72)",
          borderWidth: 1,
          borderColor: "rgba(255, 255, 255, 0.16)",
          justifyContent: "center",
          ...hud.chrome,
        }}
      >
        <MapHudBackdrop radius={17} />
        <Text style={{ ...textStyle("caption"), color: hud.ink }}>
          {interactionMode === "orbit" ? "Orbit · Drag" : "Pan · Drag"}
        </Text>
      </Pressable>
    </View>
  );
}
