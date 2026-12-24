import {
  APP_ICON_PATHS,
  HOME_RHYTHM_AURORA_MIN_SWEEP_MINUTES,
  HOME_RHYTHM_AURORA_SPEED,
  HOME_RHYTHM_SYNC_MIN_GAP_MINUTES,
  SHELL_SPACING,
  type Activity,
  type CompeteState,
  type CrewActivity,
  type SpecialEventEdition,
} from "@fitness-battle/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop, Text as SvgText } from "react-native-svg";
import { playCue } from "../../lib/haptics";
import { useAppTheme } from "../../theme";
import { AppText, chartTextProps, textStyle } from "../../ui/section";
import { useReducedMotion } from "../../ui/use-reduced-motion";
import {
  buildDailyRhythmModel,
  cobaltEventColor,
  formatRhythmTime,
  mutedAtmosphereColor,
  RHYTHM_COLORS,
  RHYTHM_LAYOUT,
  rhythmDialPoint,
  snapMinute,
  solarPhaseColor,
  unwrapAngleDelta,
  type RhythmEvent,
} from "./daily-rhythm-model";
import { useAuroraSweepFrame } from "./use-aurora-sweep-frame";
import { useHomeRhythmSync } from "./use-home-rhythm-sync";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const { viewBoxWidth: VW, viewBoxHeight: VH, cx: CX, cy: CY, radius: R, strokeWidth: SW } = RHYTHM_LAYOUT;

function arcPath(aDeg: number, bDeg: number, r = R): string {
  if (bDeg - aDeg < 0.01) return "";
  const [x1, y1] = rhythmDialPoint(aDeg, r);
  const [x2, y2] = rhythmDialPoint(bDeg, r);
  const large = bDeg - aDeg > 180 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function eventIconPath(kind: RhythmEvent["kind"]): string {
  switch (kind) {
    case "sleep":
      return "M20.5 15A9 9 0 0 1 9 3.5 9 9 0 1 0 20.5 15Z";
    case "run":
      return "M7 12l5-5 4 4 5 1M12 7l-2 8 5 4m-5-4-5 6M7 12l-4 1";
    case "crew":
      return "M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1";
    case "race":
      return "M5 3h14v5a7 7 0 0 1-14 0V3ZM12 15v5m-5 1h10";
    case "recovery":
      return "M3 12h4l3-6 4 12 3-6h4";
  }
}

export function DailyRhythm({
  state,
  now,
  crewActivities,
  editions,
  userId,
  surface = RHYTHM_LAYOUT.defaultSurface,
  onInspectMinute,
  onOpenActivity,
  onOpenCrew,
  onOpenCompete,
  onOpenRecovery,
}: {
  state: CompeteState;
  now: Date;
  crewActivities: readonly CrewActivity[];
  editions: readonly SpecialEventEdition[];
  userId?: string;
  surface?: "bare" | "open";
  onInspectMinute?: (minute: number | null) => void;
  onOpenActivity: (activity: Activity) => void;
  onOpenCrew: () => void;
  onOpenCompete: () => void;
  onOpenRecovery: () => void;
}) {
  const { colors: c, mode } = useAppTheme();
  const reduced = useReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  const availableWidth = Math.min(windowWidth, 520) - SHELL_SPACING.page * 2;
  const dialSize = Math.min(RHYTHM_LAYOUT.dialWidth, Math.max(220, availableWidth));
  const dialHeight = (dialSize * VH) / VW;

  const model = useMemo(
    () => buildDailyRhythmModel({ state, now, crewActivities, editions, userId }),
    [state, now, crewActivities, editions, userId],
  );
  const livingSync = useHomeRhythmSync(state, now, model.nowMinute);
  const auroraActive = Boolean(livingSync?.showAuroraSweep && !reduced);
  const auroraFrame = useAuroraSweepFrame(auroraActive);
  const gapWave = useSharedValue(0);
  useEffect(() => {
    if (livingSync?.showSyncFailedGap) {
      gapWave.value = withRepeat(withTiming(1, { duration: 2000, easing: Easing.linear }), -1, false);
    } else {
      gapWave.value = 0;
    }
  }, [livingSync?.showSyncFailedGap, gapWave]);

  const [inspected, setInspected] = useState<{ minute: number; eventId: string | null } | null>(null);
  const [dragging, setDragging] = useState(false);
  const gestureChosenMinute = useSharedValue(model.nowMinute);
  const gesturePinAngles = useSharedValue<number[]>([]);
  const bulgeRadius = useSharedValue(SW * 0.5);
  useEffect(() => {
    bulgeRadius.value = withTiming(dragging ? SW * 0.55 : SW * 0.5, { duration: reduced ? 0 : 130 });
  }, [dragging, reduced, bulgeRadius]);
  const bulgeProps = useAnimatedProps(() => ({ r: bulgeRadius.value }));

  const dragRef = useRef<{
    angle: number;
    rawMinute: number;
    lastMinute: number;
    lockId: string | null;
    moved: boolean;
    pipId: string | null;
  } | null>(null);
  const lastHapticRef = useRef(0);

  const liveNowMinute =
    livingSync && !inspected ? livingSync.displayMinute : model.nowMinute;
  const chosenMinute = inspected ? Math.min(inspected.minute, model.nowMinute) : liveNowMinute;
  useEffect(() => {
    gestureChosenMinute.value = chosenMinute;
  }, [chosenMinute, gestureChosenMinute]);
  useEffect(() => {
    gesturePinAngles.value = model.events.map(e => (e.anchor / 1440) * 360);
  }, [model.events, gesturePinAngles]);
  const activeEvent = inspected?.eventId
    ? model.events.find(e => e.id === inspected.eventId) ?? null
    : null;
  const atNow = inspected === null;

  useEffect(() => {
    onInspectMinute?.(inspected ? chosenMinute : null);
  }, [inspected, chosenMinute, onInspectMinute]);

  const isDark = mode === "dark";
  const markerBorder = isDark ? c.card : "#ffffff";
  const housingOuter = R + SW / 2 + 8.2;
  const housingInner = R - SW / 2 - 8.2;
  const housingFace = isDark ? "#141c20" : "#f4f5f1";
  const housingOuterEdge = isDark ? "#61737c" : "#97aaa7";
  const housingInnerEdge = isDark ? "#46545b" : "#b8c6c1";
  const housingWell = isDark ? "#26333a" : "#d9e2de";
  const tickColor = isDark ? "#b8c6ce" : "#526970";
  const cardinalColor = isDark ? "#b7c4c7" : "#51666a";

  function colorForMinute(m: number): string {
    const ev = model.events.find(e => e.end > e.start && m >= e.start && m < e.end);
    if (ev) return cobaltEventColor(ev.kind, isDark);
    return model.hrAt(m) != null ? cobaltEventColor("hr", isDark) : solarPhaseColor(m, isDark);
  }

  function hasRecordedAt(m: number): boolean {
    return model.events.some(e => e.end > e.start && m >= e.start && m < e.end) || model.hrAt(m) != null;
  }

  function buildRuns(until: number) {
    const runs: { a: number; b: number; color: string; recorded: boolean }[] = [];
    for (let m = 0; m < until; m += 5) {
      const b = Math.min(m + 5, until);
      const mid = (m + b) / 2;
      const col = colorForMinute(mid);
      const rec = hasRecordedAt(mid);
      const prev = runs.at(-1);
      if (prev && prev.color === col && prev.recorded === rec) prev.b = b;
      else runs.push({ a: m, b, color: col, recorded: rec });
    }
    return runs;
  }

  const atmosphereRuns = useMemo(() => {
    const runs: { a: number; b: number; color: string }[] = [];
    for (let m = 0; m < 1440; m += 12) {
      runs.push({ a: m, b: m + 12, color: mutedAtmosphereColor(m + 6, isDark) });
    }
    return runs;
  }, [isDark]);

  const precisionTicks = useMemo(() => {
    const ticks: { d: string; opacity: number; width: number }[] = [];
    const rStart = R - SW / 2 - 8.6;
    for (let h = 0; h < 24; h++) {
      if (h % 6 === 0) continue;
      const medium = h % 3 === 0;
      const len = medium ? 4.7 : 2.9;
      const [x1, y1] = rhythmDialPoint(h * 15, rStart);
      const [x2, y2] = rhythmDialPoint(h * 15, rStart - len);
      ticks.push({
        d: `M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}`,
        opacity: medium ? 0.68 : 0.43,
        width: medium ? 1.12 : 0.86,
      });
    }
    return ticks;
  }, []);

  const historyRuns = useMemo(() => buildRuns(model.nowMinute).filter(r => r.recorded), [model, isDark]);
  const activeRuns = useMemo(() => buildRuns(chosenMinute), [model, chosenMinute, isDark]);

  function emitHaptic(prevMin: number, prevEvent: string | null, nextMin: number, nextEvent: string | null) {
    if (prevMin === nextMin && prevEvent === nextEvent) return;
    const t = Date.now();
    if (nextEvent && nextEvent !== prevEvent) {
      lastHapticRef.current = t;
      void playCue("selection");
      return;
    }
    if (Math.floor(prevMin / 5) !== Math.floor(nextMin / 5) && t - lastHapticRef.current >= 50) {
      lastHapticRef.current = t;
      void playCue("selection");
    }
  }

  function commitSelection(nextMin: number, nextEvent: string | null) {
    const prevMin = chosenMinute;
    const prevEv = activeEvent?.id ?? null;
    if (nextMin >= model.nowMinute && !nextEvent) {
      setInspected(null);
    } else {
      setInspected({ minute: nextMin, eventId: nextEvent });
    }
    emitHaptic(prevMin, prevEv, nextMin, nextEvent);
  }

  function toViewBox(lx: number, ly: number) {
    const vx = (lx / dialSize) * VW;
    const vy = (ly / dialHeight) * VH;
    const dx = vx - CX;
    const dy = vy - CY;
    const r = Math.hypot(dx, dy);
    const angle = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    return { vx, vy, r, angle };
  }

  function handleDown(lx: number, ly: number): boolean {
    const { vx, vy, angle } = toViewBox(lx, ly);
    const [ex, ey] = rhythmDialPoint((chosenMinute / 1440) * 360);
    const hitPin = model.events.find(e => {
      const [px, py] = rhythmDialPoint((e.anchor / 1440) * 360);
      return Math.hypot(vx - px, vy - py) <= 20;
    });
    const nearEnd = Math.hypot(vx - ex, vy - ey) <= 36;
    if (!hitPin && !nearEnd) return false;
    const startMin = hitPin ? hitPin.anchor : chosenMinute;
    const startId = hitPin?.id ?? null;
    dragRef.current = {
      angle,
      rawMinute: startMin,
      lastMinute: startMin,
      lockId: startId,
      moved: false,
      pipId: startId,
    };
    setDragging(true);
    commitSelection(startMin, startId);
    return true;
  }

  function handleMove(lx: number, ly: number) {
    const d = dragRef.current;
    if (!d) return;
    const { r, angle } = toViewBox(lx, ly);
    if (r < 40) return;
    d.moved = true;
    const delta = unwrapAngleDelta(d.angle, angle);
    d.angle = angle;
    d.rawMinute = Math.max(0, Math.min(model.nowMinute, d.rawMinute + (delta / 360) * 1440));
    const snapped = snapMinute(d.rawMinute, model.events, model.nowMinute, d.lockId, "move");
    d.lockId = snapped.eventId;
    d.lastMinute = snapped.minute;
    commitSelection(snapped.minute, snapped.eventId);
  }

  function handleEnd(cancelled: boolean) {
    const d = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (!d || cancelled) return;
    if (d.pipId && !d.moved) return;
    const snapped = snapMinute(d.lastMinute, model.events, model.nowMinute, d.lockId, "release");
    commitSelection(snapped.minute, snapped.eventId);
  }

  const ringPan = Gesture.Pan()
    .manualActivation(true)
    .maxPointers(1)
    .onTouchesDown((event, manager) => {
      const touch = event.allTouches[0];
      if (!touch || event.numberOfTouches !== 1) {
        manager.fail();
        return;
      }
      const vx = (touch.x / dialSize) * VW;
      const vy = (touch.y / dialHeight) * VH;
      const [ex, ey] = rhythmDialPoint((gestureChosenMinute.value / 1440) * 360);
      const nearEnd = Math.hypot(vx - ex, vy - ey) <= 36;
      let nearPin = false;
      const pinAngles = gesturePinAngles.value;
      for (let i = 0; i < pinAngles.length; i++) {
        const [px, py] = rhythmDialPoint(pinAngles[i]!);
        if (Math.hypot(vx - px, vy - py) <= 20) {
          nearPin = true;
          break;
        }
      }
      if (nearEnd || nearPin) {
        scheduleOnRN(handleDown, touch.x, touch.y);
        manager.activate();
      } else {
        manager.fail();
      }
    })
    .onUpdate(event => {
      scheduleOnRN(handleMove, event.x, event.y);
    })
    .onFinalize((_event, success) => {
      scheduleOnRN(handleEnd, !success);
    });

  const endAngle = (chosenMinute / 1440) * 360;
  const [startX, startY] = rhythmDialPoint(0);
  const [endX, endY] = rhythmDialPoint(endAngle);
  const endColor = activeEvent
    ? cobaltEventColor(activeEvent.kind, isDark)
    : chosenMinute === 0
      ? solarPhaseColor(0, isDark)
      : colorForMinute(Math.max(0, chosenMinute - 0.1));
  const currentHr = model.hrAt(chosenMinute);

  const syncCenter = atNow && Boolean(livingSync?.showSpinner);
  const syncSpin = useSharedValue(0);
  useEffect(() => {
    if (!syncCenter || reduced) {
      syncSpin.value = 0;
      return;
    }
    syncSpin.value = 0;
    syncSpin.value = withRepeat(
      withTiming(360, { duration: 1350 / HOME_RHYTHM_AURORA_SPEED, easing: Easing.linear }),
      -1,
      false,
    );
  }, [syncCenter, reduced, syncSpin]);
  const syncSpinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${syncSpin.value}deg` }],
  }));

  const auroraSweep = useMemo(() => {
    if (!livingSync?.showAuroraSweep || reduced) return null;
    const span = livingSync.targetMinute - livingSync.anchorMinute;
    if (span < HOME_RHYTHM_SYNC_MIN_GAP_MINUTES) return null;
    const travel = span * auroraFrame.u;
    if (!auroraFrame.active || travel < HOME_RHYTHM_AURORA_MIN_SWEEP_MINUTES) return null;
    const tipMinute = livingSync.anchorMinute + travel;
    const aDeg = (livingSync.anchorMinute / 1440) * 360;
    const bDeg = (tipMinute / 1440) * 360 + 0.25;
    const [tcx, tcy] = rhythmDialPoint(bDeg);
    const shimmer = 0.85 + 0.15 * Math.sin(auroraFrame.u * Math.PI);
    const opacity = auroraFrame.opacity * shimmer;
    return { d: arcPath(aDeg, bDeg), tipX: tcx, tipY: tcy, opacity };
  }, [livingSync, auroraFrame, reduced]);

  const centerSubtitle = activeEvent
    ? activeEvent.kind === "sleep"
      ? "Sleep"
      : activeEvent.label
    : atNow
      ? syncCenter
        ? null
        : livingSync?.syncFailed
          ? "Offline"
          : "Now"
      : "Earlier today";

  const gapArcProps = useAnimatedProps(() => {
    "worklet";
    const pulse = 0.22 + gapWave.value * 0.14;
    return { strokeOpacity: pulse };
  });

  const inspectionHrSeries = model.hrSeriesEndingAt(chosenMinute);
  const showContextPanel =
    activeEvent != null
    || currentHr != null
    || inspectionHrSeries.some(value => value != null);

  // Contextual summary & destination
  const summary = useMemo(() => {
    if (activeEvent) {
      let onAction: (() => void) | undefined;
      let actionLabel = "";
      if (activeEvent.kind === "run" && activeEvent.activity) {
        const act = activeEvent.activity;
        onAction = () => onOpenActivity(act);
        actionLabel = "View activity";
      } else if (activeEvent.kind === "sleep") {
        onAction = onOpenRecovery;
        actionLabel = "View sleep";
      } else if (activeEvent.kind === "crew") {
        onAction = onOpenCrew;
        actionLabel = "View crew";
      } else if (activeEvent.kind === "race") {
        onAction = onOpenCompete;
        actionLabel = "View competition";
      } else if (activeEvent.kind === "recovery") {
        onAction = onOpenRecovery;
        actionLabel = "View recovery";
      }
      return {
        title: activeEvent.label,
        subtitle: activeEvent.subtitle,
        onAction,
        actionLabel,
      };
    }
    if (currentHr != null) {
      return {
        title: `${currentHr} bpm`,
        subtitle: "",
        onAction: undefined,
        actionLabel: "",
      };
    }
    return {
      title: "",
      subtitle: "",
      onAction: undefined,
      actionLabel: "",
    };
  }, [activeEvent, currentHr, onOpenActivity, onOpenCompete, onOpenCrew, onOpenRecovery]);

  const showSummaryRow = Boolean(
    summary.onAction
    || (summary.title && summary.subtitle)
    || (summary.title && !summary.subtitle),
  );

  return (
    <View style={styles.root}>
      {/* Dial */}
      <View style={[styles.dialWrap, { width: dialSize, height: dialHeight }]}>
        <GestureDetector gesture={ringPan}>
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Explore today's recorded time"
            accessibilityValue={{
              min: 0,
              max: model.nowMinute,
              now: chosenMinute,
              text: syncCenter ? "Syncing" : `${formatRhythmTime(chosenMinute)}, ${centerSubtitle ?? "Now"}`,
            }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={e => {
              const step = e.nativeEvent.actionName === "increment" ? 5 : -5;
              const next = Math.max(0, Math.min(model.nowMinute, chosenMinute + step));
              commitSelection(next, null);
            }}
            style={{ width: dialSize, height: dialHeight }}
          >
            <Svg width={dialSize} height={dialHeight} viewBox={`0 0 ${VW} ${VH}`}>
              <Defs>
                <RadialGradient id="rd-matte" gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R + SW / 2}>
                  <Stop offset="69%" stopColor="#162832" stopOpacity={0.054} />
                  <Stop offset="79%" stopColor="#ffffff" stopOpacity={isDark ? 0.027 : 0.039} />
                  <Stop offset="90%" stopColor="#162832" stopOpacity={0.012} />
                  <Stop offset="100%" stopColor="#162832" stopOpacity={0.048} />
                </RadialGradient>
                <LinearGradient id="rd-aurora-a" x1="0%" y1="100%" x2="100%" y2="0%">
                  <Stop offset="0%" stopColor="#e8a845" />
                  <Stop offset="38%" stopColor="#7ed4a8" />
                  <Stop offset="72%" stopColor="#6ec8e8" />
                  <Stop offset="100%" stopColor="#c8b0ff" />
                </LinearGradient>
                <LinearGradient id="rd-aurora-b" x1="12%" y1="0%" x2="88%" y2="100%">
                  <Stop offset="0%" stopColor="#ffd38a" stopOpacity={0.95} />
                  <Stop offset="45%" stopColor="#9af0c8" stopOpacity={0.88} />
                  <Stop offset="100%" stopColor="#8fdcff" stopOpacity={0.82} />
                </LinearGradient>
              </Defs>

              {/* C — Recessed Precision housing */}
              <Circle cx={CX} cy={CY} r={housingOuter} fill={housingFace} stroke={housingOuterEdge} strokeWidth={1.1} />
              <Circle cx={CX} cy={CY} r={R} fill="none" stroke={housingWell} strokeWidth={SW + 15} />
              <Circle cx={CX} cy={CY} r={housingOuter - 2} fill="none" stroke={isDark ? "#91a6ae" : "#ffffff"} strokeOpacity={0.44} strokeWidth={0.7} />
              <Circle cx={CX} cy={CY} r={housingInner} fill="none" stroke={housingInnerEdge} strokeWidth={0.85} />

              {/* 24-hour muted Cobalt Sunrise atmospheric baseline */}
              {atmosphereRuns.map((run, i) => (
                <Path
                  key={`atm-${i}`}
                  d={arcPath((run.a / 1440) * 360, (run.b / 1440) * 360 + 0.25)}
                  fill="none"
                  stroke={run.color}
                  strokeWidth={SW}
                />
              ))}

              {/* Subdued recorded history */}
              {historyRuns.map((run, i) => (
                <Path
                  key={`h-${i}`}
                  d={arcPath((run.a / 1440) * 360, (run.b / 1440) * 360 + 0.035)}
                  fill="none"
                  stroke={run.color}
                  strokeWidth={SW}
                  opacity={0.64}
                />
              ))}

              {auroraSweep ? (
                <>
                  <Path
                    d={auroraSweep.d}
                    fill="none"
                    stroke="url(#rd-aurora-a)"
                    strokeWidth={SW}
                    strokeLinecap="butt"
                    opacity={auroraSweep.opacity * 0.92}
                  />
                  <Path
                    d={auroraSweep.d}
                    fill="none"
                    stroke="url(#rd-aurora-b)"
                    strokeWidth={SW}
                    strokeLinecap="butt"
                    opacity={auroraSweep.opacity * 0.58}
                  />
                  <Circle
                    cx={auroraSweep.tipX}
                    cy={auroraSweep.tipY}
                    r={SW / 2}
                    fill="url(#rd-aurora-b)"
                    opacity={auroraSweep.opacity}
                  />
                </>
              ) : null}
              {livingSync?.showSyncFailedGap ? (
                <AnimatedPath
                  animatedProps={gapArcProps}
                  d={arcPath(
                    (livingSync.anchorMinute / 1440) * 360,
                    (livingSync.targetMinute / 1440) * 360 + 0.25,
                  )}
                  fill="none"
                  stroke={isDark ? "rgba(244, 249, 252, 0.55)" : "rgba(255, 255, 255, 0.72)"}
                  strokeWidth={SW}
                  strokeLinecap="round"
                />
              ) : null}

              {/* Active fill */}
              {activeRuns.length > 0 && (
                <>
                  {activeRuns.map((run, i) => (
                    <Path
                      key={`f-${i}`}
                      d={arcPath((run.a / 1440) * 360, (run.b / 1440) * 360 + 0.25)}
                      fill="none"
                      stroke={run.color}
                      strokeWidth={SW}
                    />
                  ))}
                  <Circle cx={startX} cy={startY} r={SW / 2} fill={activeRuns[0]!.color} />
                  <Circle cx={endX} cy={endY} r={SW / 2} fill={activeRuns.at(-1)!.color} />
                </>
              )}

              {/* Soft matte profile */}
              <Circle cx={CX} cy={CY} r={R} fill="none" stroke="url(#rd-matte)" strokeWidth={SW} />

              {/* Original inward fine notches (20 marks) */}
              {precisionTicks.map((tick, i) => (
                <Path
                  key={`t-${i}`}
                  d={tick.d}
                  stroke={tickColor}
                  strokeOpacity={tick.opacity}
                  strokeWidth={tick.width}
                  strokeLinecap="round"
                />
              ))}

              {/* Four cardinal hour labels inside the dial */}
              {([
                [0, "00"],
                [360, "06"],
                [720, "12"],
                [1080, "18"],
              ] as const).map(([m, label]) => {
                const [lx, ly] = rhythmDialPoint((m / 1440) * 360, RHYTHM_LAYOUT.cardinalRadius);
                return (
                  <SvgText
                    key={label}
                    {...chartTextProps("caption")}
                    x={lx}
                    y={ly + 3.8}
                    textAnchor="middle"
                    fill={cardinalColor}
                  >
                    {label}
                  </SvgText>
                );
              })}

              {/* Solid geometric endpoint bulge (110% width when held) + grip mark */}
              {dragging && (
                <Circle
                  cx={endX}
                  cy={endY}
                  r={SW * 0.55}
                  fill={endColor}
                />
              )}
              {dragging && (
                <Path
                  d={`M${endX - 3.8} ${endY}h7.6`}
                  stroke={activeEvent?.kind === "run" ? "#4e3b1c" : "#ffffff"}
                  strokeOpacity={0.88}
                  strokeWidth={1.65}
                  strokeLinecap="round"
                />
              )}

              {/* Event markers (drawn above bulge) */}
              {model.events.map(ev => {
                const sel = ev.id === activeEvent?.id;
                const [px, py] = rhythmDialPoint((ev.anchor / 1440) * 360, R - 0.75);
                const rad = sel ? 9.6 : 7.1;
                const pinColor = cobaltEventColor(ev.kind, isDark);
                return (
                  <G key={ev.id}>
                    {sel && <Circle cx={px} cy={py} r={rad + 4.5} fill={pinColor} opacity={0.24} />}
                    <Circle
                      cx={px}
                      cy={py}
                      r={rad}
                      fill={pinColor}
                      stroke={markerBorder}
                      strokeWidth={sel ? 2.4 : 1.9}
                    />
                    {sel && (
                      <G transform={`translate(${px - 5.5} ${py - 5.5}) scale(0.46)`}>
                        <Path
                          d={eventIconPath(ev.kind)}
                          stroke="#ffffff"
                          strokeWidth={2.2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          fill="none"
                        />
                      </G>
                    )}
                  </G>
                );
              })}
            </Svg>
          </View>
        </GestureDetector>

        {/* Center 2 fixed rows (tap to return to Now) */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            syncCenter
              ? "Syncing today's data"
              : atNow
                ? `Current time ${formatRhythmTime(chosenMinute)}`
                : `${formatRhythmTime(chosenMinute)}, ${centerSubtitle}. Tap to return to now`
          }
          onPress={() => setInspected(null)}
          style={styles.centerTap}
          accessibilityLiveRegion={syncCenter ? "polite" : undefined}
        >
          <Text
            style={[textStyle(syncCenter ? "metric" : "hero"), styles.centerTime, { color: c.ink }]}
          >
            {syncCenter ? "Syncing" : formatRhythmTime(chosenMinute)}
          </Text>
          {syncCenter ? (
            <Animated.View style={[styles.centerSyncSpinner, syncSpinStyle]}>
              <Svg width={18} height={18} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Path d={APP_ICON_PATHS.sync} fill={c.muted} />
              </Svg>
            </Animated.View>
          ) : centerSubtitle ? (
            <Text style={[textStyle("caption"), styles.centerSub, { color: c.muted }]} numberOfLines={1}>
              {centerSubtitle}
            </Text>
          ) : null}
        </Pressable>
      </View>

      {showContextPanel && (
        <View style={styles.contextWrap}>
          <ContextVisual
            event={activeEvent}
            hrSeries={inspectionHrSeries}
            chartWidth={availableWidth}
            accent={activeEvent ? cobaltEventColor(activeEvent.kind, isDark) : cobaltEventColor("hr", isDark)}
            muted={c.muted}
            line={c.line}
          />
          {showSummaryRow && (
            <View
              style={[
                styles.summaryRow,
                surface === "open"
                  ? [styles.summaryOpen, { backgroundColor: c.card, borderColor: c.line }]
                  : { borderTopWidth: 1, borderTopColor: c.line },
              ]}
            >
              <View style={styles.summaryCopy}>
                {summary.title ? <AppText role="row" numberOfLines={1}>{summary.title}</AppText> : null}
                {summary.subtitle ? <AppText role="caption" secondary numberOfLines={1}>{summary.subtitle}</AppText> : null}
              </View>
              {summary.onAction && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={summary.actionLabel}
                  onPress={summary.onAction}
                  style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.7 }]}
                >
                  <Svg width={16} height={16} viewBox="0 0 16 16">
                    <Path d="M3 8h9m-4-4 4 4-4 4" stroke={c.ink} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  </Svg>
                </Pressable>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function ContextVisual({
  event,
  hrSeries,
  chartWidth,
  accent,
  muted,
  line,
}: {
  event: RhythmEvent | null;
  hrSeries: (number | null)[];
  chartWidth: number;
  accent: string;
  muted: string;
  line: string;
}) {
  const height = RHYTHM_LAYOUT.chartHeight;

  if (event?.kind === "sleep" && event.sleep) {
    const s = event.sleep;
    const stages = [
      { label: "Deep", min: s.deepMin ?? 0, color: "#586c9d" },
      { label: "REM", min: s.remMin ?? 0, color: "#8093c1" },
      { label: "Light", min: s.lightMin ?? 0, color: "#a6b8d9" },
      { label: "Awake", min: s.awakeMin ?? 0, color: "#d0c6e0" },
    ].filter(st => st.min > 0);
    const total = stages.reduce((acc, st) => acc + st.min, 0);
    return (
      <View style={[styles.chartBox, { height }]}>
        <AppText role="caption" secondary>Sleep stages</AppText>
        {total > 0 ? (
          <View style={styles.sleepBar}>
            {stages.map(st => (
              <View key={st.label} style={{ flex: st.min, height: 14, borderRadius: 4, backgroundColor: st.color }} />
            ))}
          </View>
        ) : (
          <View style={styles.sleepBar}>
            <View style={{ flex: 1, height: 14, borderRadius: 4, backgroundColor: RHYTHM_COLORS.sleep }} />
          </View>
        )}
        <View style={styles.chartAxisRow}>
          <AppText role="caption" secondary>{stages.length ? stages.map(st => `${st.label} ${Math.round(st.min)}m`).slice(0, 3).join(" · ") : `${s.durationMin} min`}</AppText>
        </View>
      </View>
    );
  }

  if (event?.kind === "race") {
    const w = Math.max(200, Math.round(chartWidth));
    return (
      <View style={[styles.chartBox, { height }]}>
        <AppText role="caption" secondary>Standing</AppText>
        <Svg width={w} height={36} viewBox={`0 0 ${w} 36`}>
          <Path d={`M6 28H${Math.round(w * 0.35)}V20H${Math.round(w * 0.68)}V10H${w - 6}`} stroke={accent} strokeWidth={2.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={w - 6} cy={10} r={4} fill={accent} />
        </Svg>
        <View style={styles.chartAxisRow}>
          <AppText role="caption" secondary>Earlier</AppText>
          <AppText role="caption" secondary>Current</AppText>
        </View>
      </View>
    );
  }

  // Series for run, recovery, crew, or HR
  const rawSeries: (number | null)[] =
    event?.kind === "run" && event.activity?.routeReplay?.length
      ? event.activity.routeReplay
          .filter((_, idx, arr) => idx % Math.max(1, Math.floor(arr.length / 16)) === 0)
          .map(pt => pt.heartRate ?? null)
      : event?.kind === "recovery" && event.hrvValues
        ? event.hrvValues
        : hrSeries;

  const finite = rawSeries.filter((v): v is number => v != null && Number.isFinite(v));
  const titleLabel =
    event?.kind === "run"
      ? "Session heart rate"
      : event?.kind === "recovery"
        ? "HRV trend"
        : event?.kind === "crew"
          ? "Session summary"
          : "Heart rate";

  if (finite.length < 2) {
    const emptyMessage = event
      ? event.subtitle
      : "No heart rate in this window";
    return (
      <View style={[styles.chartBox, { height }]}>
        <View style={[styles.emptyChart, { borderColor: line }]}>
          <AppText role="caption" secondary>{emptyMessage}</AppText>
        </View>
      </View>
    );
  }

  const w = Math.max(200, Math.round(chartWidth));
  const lo = Math.min(...finite) - 4;
  const hi = Math.max(...finite) + 4;
  const pts = rawSeries.map((v, i) =>
    v == null ? null : [4 + (i * (w - 8)) / Math.max(1, rawSeries.length - 1), 32 - ((v - lo) / Math.max(1, hi - lo)) * 26] as const,
  );
  const segments: (readonly [number, number])[][] = [];
  let current: (readonly [number, number])[] = [];
  for (const p of pts) {
    if (p) current.push(p);
    else if (current.length) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length) segments.push(current);
  const lastPt = [...pts].reverse().find(Boolean);

  return (
    <View style={[styles.chartBox, { height }]}>
      <AppText role="caption" secondary>{titleLabel}</AppText>
      <Svg width={w} height={36} viewBox={`0 0 ${w} 36`}>
        <Path d={`M4 34H${w - 4}M4 18H${w - 4}`} stroke={muted} strokeOpacity={0.18} strokeDasharray="3 4" />
        {segments.map((seg, idx) => (
          <Path
            key={idx}
            d={`M${seg.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")}`}
            fill="none"
            stroke={accent}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {lastPt && <Circle cx={lastPt[0]} cy={lastPt[1]} r={3} fill={accent} />}
      </Svg>
      <View style={styles.chartAxisRow}>
        <AppText role="caption" secondary>{event ? "Start" : "−55 min"}</AppText>
        <AppText role="caption" secondary>{event ? "End" : "Selected time"}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", gap: 6 },
  dialWrap: { position: "relative", alignItems: "center", justifyContent: "center" },
  centerTap: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    width: 132,
    height: 80,
  },
  centerTime: { fontVariant: ["tabular-nums"] },
  centerSub: { maxWidth: 128, textAlign: "center" },
  centerSyncSpinner: { marginTop: 6 },
  contextWrap: {
    width: "100%",
    gap: RHYTHM_LAYOUT.contextGap,
  },
  chartBox: {
    width: "100%",
    justifyContent: "space-between",
  },
  sleepBar: {
    flexDirection: "row",
    gap: 3,
    alignItems: "center",
    width: "100%",
  },
  emptyChart: {
    height: 36,
    justifyContent: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  chartAxisRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    width: "100%",
  },
  summaryRow: {
    width: "100%",
    height: RHYTHM_LAYOUT.summaryHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  summaryOpen: {
    borderRadius: 14,
    borderWidth: 1,
    paddingLeft: 10,
    paddingRight: 2,
  },
  summaryCopy: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  actionBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
