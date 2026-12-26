import {
  APP_ICON_PATHS,
  accountTimeZone,
  formatSleepDuration,
  HOME_RHYTHM_AURORA_SPEED,
  SHELL_SPACING,
  type Activity,
  type CompeteState,
  type CrewActivity,
  type SpecialEventEdition,
} from "@fitness-battle/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  rhythmRangeColor,
  formatRhythmTime,
  mutedAtmosphereColor,
  RHYTHM_LAYOUT,
  rhythmDialPoint,
  snapMinute,
  solarPhaseColor,
  unwrapAngleDelta,
  type RhythmEvent,
} from "./daily-rhythm-model";
import { RhythmAuroraSweep } from "./rhythm-aurora-sweep";
import { useDeviceHeartRate } from "./use-device-heart-rate";
import { useHomeRhythmSync } from "./use-home-rhythm-sync";

const AnimatedPath = Animated.createAnimatedComponent(Path);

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
  readDeviceHeartRate = false,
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
  readDeviceHeartRate?: boolean;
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

  const deviceHeartRate = useDeviceHeartRate(readDeviceHeartRate, now, accountTimeZone(state), userId);
  const model = useMemo(
    () => buildDailyRhythmModel({ state, now, crewActivities, editions, userId, deviceHeartRate }),
    [state, now, crewActivities, editions, userId, deviceHeartRate],
  );
  const livingSync = useHomeRhythmSync(state, now, model.nowMinute);
  const historyEnd = livingSync?.displayMinute ?? model.nowMinute;
  const visibleEvents = useMemo(
    () => historyEnd < model.nowMinute ? model.events.filter(event => event.anchor <= historyEnd) : model.events,
    [historyEnd, model],
  );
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
    gesturePinAngles.value = visibleEvents.map(e => (e.anchor / 1440) * 360);
  }, [visibleEvents, gesturePinAngles]);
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

  const rangeAt = useCallback((minute: number) => {
    // Prefer the athlete's own session where it overlaps sleep or a crew session.
    return model.events.reduce<RhythmEvent | undefined>((match, event) => {
      if (minute < event.start || minute >= event.end) return match;
      return !match || event.kind === "run" ? event : match;
    }, undefined);
  }, [model.events]);

  const colorForMinute = useCallback((minute: number, event = rangeAt(minute)): string => {
    const bpm = model.deviceHrAt(minute);
    return rhythmRangeColor(minute, isDark, event, bpm, model.heartRateBaseline, !event && bpm == null && model.hrAt(minute) != null);
  }, [rangeAt, model, isDark]);

  const runs = useMemo(() => {
    const until = model.nowMinute;
    const boundaries = new Set([0, until]);
    for (let minute = 5; minute < until; minute += 5) boundaries.add(minute);
    for (const { start, end } of model.events) {
      if (end <= start) continue;
      boundaries.add(start);
      boundaries.add(end);
      const edge = Math.min(10, (end - start) / 2);
      boundaries.add(start + edge / 2);
      boundaries.add(end - edge / 2);
    }
    const minutes = [...boundaries].sort((a, b) => a - b);
    const result: { a: number; b: number; color: string; recorded: boolean }[] = [];
    for (let i = 1; i < minutes.length; i++) {
      const a = minutes[i - 1]!;
      const b = minutes[i]!;
      const mid = (a + b) / 2;
      const event = rangeAt(mid);
      const color = colorForMinute(mid, event);
      const recorded = Boolean(event) || model.hrAt(mid) != null;
      const prev = result.at(-1);
      if (prev && prev.color === color && prev.recorded === recorded) prev.b = b;
      else result.push({ a, b, color, recorded });
    }
    return result;
  }, [model, rangeAt, colorForMinute]);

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


  const historyRuns = runs.filter(run => run.recorded && run.a < historyEnd);
  const activeRuns = runs.filter(run => run.a < chosenMinute);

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
    let hitPin: RhythmEvent | undefined;
    let pinDistance = 20;
    for (const event of visibleEvents) {
      const [px, py] = rhythmDialPoint((event.anchor / 1440) * 360);
      const distance = Math.hypot(vx - px, vy - py);
      if (distance <= pinDistance) {
        hitPin = event;
        pinDistance = distance;
      }
    }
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
    const snapped = snapMinute(d.rawMinute, visibleEvents, model.nowMinute, d.lockId, "move");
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
    const snapped = snapMinute(d.lastMinute, visibleEvents, model.nowMinute, d.lockId, "release");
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

  const showSummaryRow = Boolean(summary.title);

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
                  d={arcPath((run.a / 1440) * 360, (Math.min(run.b, historyEnd) / 1440) * 360)}
                  fill="none"
                  stroke={run.color}
                  strokeWidth={SW}
                  opacity={activeEvent ? 0.88 : 0.72}
                />
              ))}

              {livingSync?.showAuroraSweep && !reduced ? (
                <RhythmAuroraSweep
                  active
                  anchorMinute={livingSync.anchorMinute}
                  targetMinute={livingSync.targetMinute}
                  colorAtMinute={colorForMinute}
                />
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
                      d={arcPath((run.a / 1440) * 360, (Math.min(run.b, chosenMinute) / 1440) * 360)}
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
              {visibleEvents.map(ev => {
                const sel = ev.id === activeEvent?.id;
                const [px, py] = rhythmDialPoint((ev.anchor / 1440) * 360, R - 0.75);
                const rad = sel ? 10 : 4.8;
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
                      strokeWidth={sel ? 1.8 : 1.3}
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
        <View style={[styles.contextWrap, {
          backgroundColor: surface === "open" ? c.card : undefined,
          borderColor: c.line,
          borderWidth: surface === "open" ? StyleSheet.hairlineWidth : 0,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderRadius: surface === "open" ? 14 : 0,
        }]}>
          {showSummaryRow && (
            <View style={styles.summaryRow}>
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
          <ContextVisual
            event={activeEvent}
            hrSeries={inspectionHrSeries}
            accent={cobaltEventColor(activeEvent?.kind ?? "hr", isDark)}
            line={c.line}
          />
        </View>
      )}
    </View>
  );
}

function ContextVisual({
  event,
  hrSeries,
  accent,
  line,
}: {
  event: RhythmEvent | null;
  hrSeries: (number | null)[];
  accent: string;
  line: string;
}) {
  if (event?.kind === "sleep" && event.sleep) {
    const sleep = event.sleep;
    const stages = [
      { label: "Deep", minutes: sleep.deepMin ?? 0, color: "#66589c" },
      { label: "REM", minutes: sleep.remMin ?? 0, color: "#867ab6" },
      { label: "Light", minutes: sleep.lightMin ?? 0, color: "#a79bc9" },
      { label: "Awake", minutes: sleep.awakeMin ?? 0, color: "#cfc1dd" },
    ].filter(stage => stage.minutes > 0);
    if (!stages.length) return null;
    return (
      <View style={styles.chartBox}>
        <View style={[styles.sleepBar, { backgroundColor: line }]}>
          {stages.map(stage => (
            <View key={stage.label} style={{ flex: stage.minutes, backgroundColor: stage.color }} />
          ))}
        </View>
        <View style={styles.sleepLegend}>
          {stages.map(stage => (
            <View key={stage.label} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: stage.color }]} />
              <AppText role="caption" secondary>{stage.label} {formatSleepDuration(stage.minutes)}</AppText>
            </View>
          ))}
        </View>
      </View>
    );
  }

  if (event?.kind === "race" || event?.kind === "crew") return null;
  const replay = event?.activity?.routeReplay ?? [];
  const elapsed = Math.max(event?.activity?.movingSec ?? 0, replay.at(-1)?.elapsedSec ?? 0);
  const hr = event?.kind === "run"
    ? replay.map(sample => ({ value: sample.heartRate, progress: sample.elapsedSec / Math.max(1, elapsed) }))
    : (event?.hrvValues ?? hrSeries).map((value, index, series) => ({
      value,
      progress: index / Math.max(1, series.length - 1),
    }));
  const values = hr.flatMap(({ value }) => value != null && Number.isFinite(value) && value > 0 ? [value] : []);
  if (values.length < 2) {
    return event?.kind === "run" && event.activity?.avgHr ? (
      <AppText role="caption" secondary>Average heart rate · {Math.round(event.activity.avgHr)} bpm</AppText>
    ) : null;
  }

  const width = 300;
  const height = 64;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const middle = (lo + hi) / 2;
  const spread = Math.max(12, hi - lo);
  const segments: [number, number][][] = [[]];
  for (const { value, progress } of hr) {
    const segment = segments.at(-1)!;
    if (value == null || !Number.isFinite(value) || value <= 0) {
      if (segment.length) segments.push([]);
      continue;
    }
    segment.push([3 + progress * (width - 6), height / 2 - ((value - middle) / spread) * (height - 16)]);
  }
  const unit = event?.kind === "recovery" ? "ms" : "bpm";
  const label = event?.kind === "recovery" ? "HRV · Last 7 days" : event ? "Session heart rate" : "Heart rate · Last hour";
  return (
    <View style={styles.chartBox}>
      <View style={styles.chartAxisRow}>
        <AppText role="caption" secondary>{label}</AppText>
        <AppText role="caption" secondary>{Math.round(lo)}–{Math.round(hi)} {unit}</AppText>
      </View>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="rd-context-area" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={accent} stopOpacity={0.23} />
            <Stop offset="100%" stopColor={accent} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={`M0 ${height - 1}H${width}`} stroke={line} strokeWidth={1} />
        {segments.map((segment, index) => {
          const first = segment[0];
          if (!first) return null;
          if (segment.length === 1) return <Circle key={index} cx={first[0]} cy={first[1]} r={2.3} fill={accent} />;
          const trace = `M${segment.map(point => point.join(",")).join("L")}`;
          return (
            <G key={index}>
              <Path d={`${trace}L${segment.at(-1)![0]},${height}H${first[0]}Z`} fill="url(#rd-context-area)" />
              <Path d={trace} fill="none" stroke={accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </G>
          );
        })}
      </Svg>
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
    gap: 12,
    padding: 12,
  },
  chartBox: { gap: 8 },
  sleepBar: {
    flexDirection: "row",
    gap: 1,
    height: 7,
    borderRadius: 4,
    overflow: "hidden",
  },
  sleepLegend: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 5 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 6, height: 6, borderRadius: 3 },
  chartAxisRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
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
