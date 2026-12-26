import {
  MEDAL_GOLD,
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  buildCourseMinimap,
  courseMinimapPointAtMetres,
  courseMinimapProgressPath,
  formatArenaSteps,
  projectCourseMinimapPoint,
  raceEffortMetres,
  raceMetresToEffort,
  type ArenaSceneLane,
  type RaceCourse,
} from "@fitness-battle/shared";
import { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, PanResponder, Pressable, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";
import { playCue } from "../lib/haptics";
import { MapHudBackdrop, useMapHud } from "./map-hud";
import { useReducedMotion } from "./use-reduced-motion";

const MAP_WIDTH = 128;
const MAP_HEIGHT = 96;
const MAP_PADDING = 16;
const CARD_RADIUS = 16;

const TAP_SLOP = 8;
const ROUTE_HIT_RADIUS = 20;
const DISMISS_LOCK_DX = -10;
const DISMISS_SWIPE_DX = -36;
const DISMISS_SWIPE_VX = -0.35;
const DISMISS_FLICK_VX = -0.55;
const EXPAND_SWIPE_DX = 18;
const EXPAND_SWIPE_VX = 0.3;

type GestureMode = "pending" | "scrub" | "dismiss";

function formatDistanceLabel(value: number, unit: string): string {
  return `${unit === "steps" ? formatArenaSteps(value) : value.toFixed(1)} ${unit} along the course`;
}

/**
 * Compact route-outline minimap HUD for 4D geographic courses.
 * Supports tap-to-jump, drag-to-scrub along the route, and swipe-left to collapse.
 */
export function CourseMinimapHud({
  course,
  lanes,
  unit,
  value,
  selectedId,
  finishRouteMetres,
  collapsed,
  onCollapsedChange,
  onChange,
  width = MAP_WIDTH,
  height = MAP_HEIGHT,
}: {
  course: RaceCourse;
  lanes: readonly Pick<ArenaSceneLane, "id" | "value" | "you" | "ghost">[];
  unit: string;
  value: number;
  selectedId?: string | null;
  finishRouteMetres?: number | null;
  collapsed: boolean;
  onCollapsedChange(collapsed: boolean): void;
  onChange(value: number): void;
  width?: number;
  height?: number;
}) {
  const hud = useMapHud();
  const reduced = useReducedMotion();
  const translateX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    translateX.setValue(0);
  }, [collapsed, translateX]);

  const model = useMemo(
    () =>
      buildCourseMinimap(course, lanes, unit, {
        width,
        height,
        padding: MAP_PADDING,
        selectedId,
        finishRouteMetres,
      }),
    [course, lanes, unit, width, height, selectedId, finishRouteMetres],
  );

  const rawMetres = raceEffortMetres(value, unit) ?? 0;
  const cursorMetres = Math.max(0, Math.min(model.maxMetres, rawMetres));
  const boundedValue = Math.max(0, Math.min(model.maxValue, value));
  const cursorPoint = useMemo(() => courseMinimapPointAtMetres(model, cursorMetres), [model, cursorMetres]);
  const progressPath = useMemo(() => courseMinimapProgressPath(model, cursorMetres), [model, cursorMetres]);

  const latest = useRef({ model, unit, width, onChange, onCollapsedChange, reduced, translateX });
  latest.current = { model, unit, width, onChange, onCollapsedChange, reduced, translateX };

  const gesture = useRef<{
    startX: number;
    startY: number;
    nearRoute: boolean;
    mode: GestureMode;
  }>({ startX: 0, startY: 0, nearRoute: false, mode: "pending" });

  const emitSeek = (x: number, y: number) => {
    const { model: m, unit: u, onChange: emit } = latest.current;
    const hit = projectCourseMinimapPoint(m, x, y);
    const effort = raceMetresToEffort(hit.metres, u);
    if (effort !== null) emit(effort);
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          const { locationX, locationY } = event.nativeEvent;
          const hit = projectCourseMinimapPoint(latest.current.model, locationX, locationY);
          gesture.current = {
            startX: locationX,
            startY: locationY,
            nearRoute: hit.distance <= ROUTE_HIT_RADIUS,
            mode: "pending",
          };
        },
        onPanResponderMove: (event, state) => {
          const g = gesture.current;
          const { dx, dy, vx } = state;
          if (g.mode === "pending") {
            if (Math.hypot(dx, dy) < TAP_SLOP) return;
            const leftward = dx < DISMISS_LOCK_DX && Math.abs(dx) > Math.abs(dy) * 1.2;
            const shouldDismiss = leftward && (!g.nearRoute || vx < DISMISS_FLICK_VX);
            g.mode = shouldDismiss ? "dismiss" : "scrub";
          }
          if (g.mode === "dismiss") {
            latest.current.translateX.setValue(Math.min(0, dx));
            return;
          }
          emitSeek(g.startX + dx, g.startY + dy);
        },
        onPanResponderRelease: (_event, state) => {
          const g = gesture.current;
          const { translateX: anim, width: cardW, onCollapsedChange: setCollapsed, reduced: noMotion } = latest.current;
          if (g.mode === "pending") {
            emitSeek(g.startX, g.startY);
            return;
          }
          if (g.mode === "dismiss") {
            if (state.dx <= DISMISS_SWIPE_DX || state.vx <= DISMISS_SWIPE_VX) {
              void playCue("selection");
              if (noMotion) {
                setCollapsed(true);
              } else {
                Animated.timing(anim, {
                  toValue: -(cardW + 24),
                  duration: 160,
                  easing: Easing.out(Easing.cubic),
                  useNativeDriver: true,
                }).start(() => setCollapsed(true));
              }
            } else {
              Animated.timing(anim, {
                toValue: 0,
                duration: noMotion ? 0 : 160,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }).start();
            }
          }
        },
        onPanResponderTerminate: () => {
          const { translateX: anim, reduced: noMotion } = latest.current;
          Animated.timing(anim, {
            toValue: 0,
            duration: noMotion ? 0 : 160,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start();
        },
      }),
    [],
  );

  const gripPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, state) =>
          state.dx > 6 && Math.abs(state.dx) > Math.abs(state.dy),
        onPanResponderRelease: (_event, state) => {
          if (state.dx >= EXPAND_SWIPE_DX || state.vx >= EXPAND_SWIPE_VX) {
            void playCue("selection");
            latest.current.onCollapsedChange(false);
          }
        },
      }),
    [],
  );

  const baseStroke = hud.light ? "rgba(18, 22, 26, 0.24)" : "rgba(255, 255, 255, 0.28)";
  const unselectedAthletes = model.athletes.filter((a) => !a.selected);
  const selectedAthletes = model.athletes.filter((a) => a.selected);

  return (
    <View onTouchStart={(event) => event.stopPropagation()} pointerEvents="box-none">
      {collapsed ? (
        <View
          {...gripPan.panHandlers}
          style={{ marginLeft: -12, justifyContent: "center", height: 64 }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Expand course map"
            accessibilityState={{ expanded: false }}
            hitSlop={10}
            onPress={() => {
              void playCue("selection");
              onCollapsedChange(false);
            }}
            style={({ pressed }) => [
              {
                width: 20,
                height: 52,
                borderTopRightRadius: 10,
                borderBottomRightRadius: 10,
                borderLeftWidth: 0,
                overflow: "hidden",
                alignItems: "center",
                justifyContent: "center",
                ...hud.chrome,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <MapHudBackdrop radius={10} />
            <View
              pointerEvents="none"
              style={{
                width: 3,
                height: 22,
                borderRadius: 2,
                backgroundColor: hud.light ? hud.muted : "rgba(255,255,255,.72)",
              }}
            />
          </Pressable>
        </View>
      ) : (
        <Animated.View
          style={{
            width,
            height,
            borderRadius: CARD_RADIUS,
            overflow: "hidden",
            backgroundColor: "transparent",
            ...hud.chrome,
            transform: [{ translateX }],
          }}
        >
          <MapHudBackdrop radius={CARD_RADIUS} />
          <View
            {...pan.panHandlers}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Course position"
            accessibilityHint="Tap or drag along the route to jump. Swipe left to hide."
            accessibilityState={{ disabled: model.maxValue <= 0 }}
            accessibilityValue={{
              min: 0,
              max: model.maxValue,
              now: boundedValue,
              text: formatDistanceLabel(boundedValue, unit),
            }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={(event) => {
              const step = model.maxValue / 20;
              const delta = event.nativeEvent.actionName === "increment" ? step : -step;
              onChange(Math.max(0, Math.min(model.maxValue, boundedValue + delta)));
            }}
            style={{ width, height }}
          >
            <Svg width={width} height={height} pointerEvents="none">
              {model.routePath ? (
                <Path
                  d={model.routePath}
                  fill="none"
                  stroke={baseStroke}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
              {progressPath ? (
                <Path
                  d={progressPath}
                  fill="none"
                  stroke={MEDAL_GOLD.srgb}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
              <Circle
                cx={model.start.x}
                cy={model.start.y}
                r={3.2}
                fill={hud.light ? "#ffffff" : "#111418"}
                stroke={hud.ink}
                strokeWidth={1.3}
              />
              {model.finish ? (
                <G transform={`translate(${model.finish.x}, ${model.finish.y})`}>
                  <Circle
                    cx={0}
                    cy={0}
                    r={2.4}
                    fill={MEDAL_GOLD.srgb}
                    stroke={hud.light ? "#111418" : "#ffffff"}
                    strokeWidth={0.9}
                  />
                  <Line x1={0} y1={0} x2={0} y2={-11} stroke={hud.ink} strokeWidth={1.4} strokeLinecap="round" />
                  <G transform={`translate(${model.finish.x > width - 16 ? -8 : 0}, -11)`}>
                    <Rect x={0} y={0} width={8} height={6} fill="#ffffff" stroke={hud.ink} strokeWidth={0.7} />
                    <Rect x={0} y={0} width={4} height={3} fill="#111418" />
                    <Rect x={4} y={3} width={4} height={3} fill="#111418" />
                  </G>
                </G>
              ) : null}
              {unselectedAthletes.map((athlete) => (
                <Circle
                  key={athlete.id}
                  cx={athlete.x}
                  cy={athlete.y}
                  r={2.8}
                  fill={PARTICIPANT_UNSELECTED_SILVER}
                  stroke={hud.light ? "rgba(255,255,255,0.85)" : "rgba(17,20,24,0.85)"}
                  strokeWidth={0.8}
                />
              ))}
              {selectedAthletes.map((athlete) => (
                <Circle
                  key={athlete.id}
                  cx={athlete.x}
                  cy={athlete.y}
                  r={4.2}
                  fill={PARTICIPANT_SELECTED_GOLD}
                  stroke={hud.light ? "#111418" : "#ffffff"}
                  strokeWidth={1.2}
                />
              ))}
              <Circle
                cx={cursorPoint.x}
                cy={cursorPoint.y}
                r={5.6}
                fill="none"
                stroke={hud.ink}
                strokeWidth={1.2}
                opacity={0.78}
              />
            </Svg>
          </View>
        </Animated.View>
      )}
    </View>
  );
}
