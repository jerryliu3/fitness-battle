import { useThemeColors } from "../theme";
import { AppText, textStyle } from "./section";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { PanResponder, Text, View } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import { chartClientXToModel, dottedCircleDasharray, nearestChartDatum, type ChartDatum } from "@fitness-battle/shared";
import { playCue } from "../lib/haptics";


export type { ChartDatum };

const DIRECTION_LOCK_PX = 4;

/** One touch surface, shared by line and bar charts. Vertical drags yield to the page. */
export function ChartScrubber({
  points, width, height, plotTop, plotBottom, children, onSelect, label, summaryOnSelection = false, hideSummary = false, renderSummary, onSelectionChange, selectedPointId,
  dotColor, dotBorderColor, isSelectedHollow = false, hideSelectionDot = false, showTopLabel = true, uniformAspect = false, onDeckScrollLock,
}: {
  points: readonly ChartDatum[];
  width: number;
  height: number;
  plotTop: number;
  plotBottom: number;
  children: ReactNode;
  onSelect?: (id: string) => void;
  label: string;
  summaryOnSelection?: boolean;
  hideSummary?: boolean;
  renderSummary?: (point: ChartDatum | undefined) => ReactNode;
  selectedPointId?: string;
  onSelectionChange?: (point: ChartDatum | undefined) => void;
  dotColor?: string;
  dotBorderColor?: string;
  isSelectedHollow?: boolean;
  hideSelectionDot?: boolean;
  showTopLabel?: boolean;
  uniformAspect?: boolean;
  onDeckScrollLock?: (locked: boolean) => void;
}) {
const c=useThemeColors();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [labelWidth, setLabelWidth] = useState(0);
  const lastId = useRef<string | null>(null);
  const touchStart = useRef<{ x: number; y: number; locationX: number } | null>(null);
  const direction = useRef<"horizontal" | "vertical" | null>(null);
  const selected = points.find(point => point.id === (selectedId ?? selectedPointId));
  const scale = uniformAspect ? Math.min(layoutWidth / width, 1) : layoutWidth / width;
  const plotTopPx = uniformAspect ? (height - height * scale) / 2 + plotTop * scale : plotTop;
  const viewport = { left: (layoutWidth - width * scale) / 2, width: width * scale };
  const latest = useRef({ points, width, viewport, onSelect, onSelectionChange });
  latest.current = { points, width, viewport, onSelect, onSelectionChange };
  const deckScrollLock = useRef(onDeckScrollLock);
  deckScrollLock.current = onDeckScrollLock;
  const setDeckScrollLock = (locked: boolean) => deckScrollLock.current?.(locked);
  const inspect = (locationX: number, feedback = true) => {
    const current = latest.current;
    if (!current.viewport.width) return;
    const modelX = chartClientXToModel(locationX, current.viewport, current.width);
    const point = nearestChartDatum(current.points, modelX);
    if (!point || lastId.current === point.id) return;
    lastId.current = point.id;
    setSelectedId(point.id);
    current.onSelect?.(point.id);
    current.onSelectionChange?.(point);
    if (feedback) void playCue("selection");
  };
  const inspectRef = useRef(inspect);
  inspectRef.current = inspect;
  const clearSelection = () => {
    lastId.current = null;
    direction.current = null;
    setSelectedId(null);
    latest.current.onSelectionChange?.(undefined);
  };
  const endPlotTouch = (clear = true) => {
    setDeckScrollLock(false);
    if (clear) clearSelection();
  };
  const endPlotTouchRef = useRef(endPlotTouch);
  endPlotTouchRef.current = endPlotTouch;
  const shouldOwnPan = (gesture: { dx: number; dy: number }) =>
    Math.max(Math.abs(gesture.dx), Math.abs(gesture.dy)) >= DIRECTION_LOCK_PX
    && Math.abs(gesture.dx) >= Math.abs(gesture.dy);
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => shouldOwnPan(gesture),
    onMoveShouldSetPanResponderCapture: (_, gesture) => shouldOwnPan(gesture),
    onPanResponderGrant: () => {
      direction.current = null;
    },
    onPanResponderMove: (event, gesture) => {
      if (!direction.current && Math.max(Math.abs(gesture.dx), Math.abs(gesture.dy)) >= DIRECTION_LOCK_PX) {
        direction.current = Math.abs(gesture.dx) >= Math.abs(gesture.dy) ? "horizontal" : "vertical";
        if (direction.current === "vertical") {
          endPlotTouchRef.current();
          return;
        }
      }
      if (direction.current === "horizontal") inspectRef.current(event.nativeEvent.locationX);
    },
    onPanResponderTerminationRequest: () => direction.current !== "horizontal",
    onPanResponderRelease: () => endPlotTouchRef.current(),
    onPanResponderTerminate: () => endPlotTouchRef.current(),
  }), []);
  const move = (step: number) => {
    const index = points.findIndex(point => point.id === (selectedPointId ?? selectedId));
    const point = points[Math.max(0, Math.min(points.length - 1, (index < 0 ? points.length - 1 : index) + step))];
    if (point) inspect(viewport.left + point.x * scale);
  };
  return <View style={{ gap: 8 }}>
    {!hideSummary && (
      <View style={{ minHeight: summaryOnSelection ? 18 : 44, gap: 2 }} accessibilityLiveRegion="polite">
        {renderSummary ? renderSummary(selected) : summaryOnSelection ? (selected ? <AppText role="caption">{`${selected.label} · ${selected.value}`}</AppText> : null) : <>
        <AppText role="label" style={{ fontVariant: ["tabular-nums"] }}>{selected?.value ?? points.at(-1)?.value ?? "No data"}</AppText>
        <AppText role="caption">{selected?.label ?? points.at(-1)?.label ?? ""}</AppText></>}
      </View>
    )}
    <View
      {...responder.panHandlers}
      onTouchStart={event => {
        setDeckScrollLock(true);
        touchStart.current = {
          x: event.nativeEvent.pageX,
          y: event.nativeEvent.pageY,
          locationX: event.nativeEvent.locationX,
        };
        inspectRef.current(event.nativeEvent.locationX, false);
      }}
      onTouchEnd={event => {
        const start = touchStart.current;
        if (start && !direction.current && Math.abs(event.nativeEvent.pageX - start.x) < DIRECTION_LOCK_PX && Math.abs(event.nativeEvent.pageY - start.y) < DIRECTION_LOCK_PX) inspectRef.current(start.locationX);
        touchStart.current = null;
        endPlotTouchRef.current();
      }}
      onTouchCancel={() => {
        touchStart.current = null;
        endPlotTouchRef.current();
      }}
      onLayout={event => setLayoutWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: selected ? `${selected.label}, ${selected.value}` : points.at(-1) ? `${points.at(-1)!.label}, ${points.at(-1)!.value}` : "No data" }}
      accessibilityHint="Slide horizontally to inspect values. Swipe up or down to change the selected point."
      accessibilityActions={[{ name: "increment", label: "Next point" }, { name: "decrement", label: "Previous point" }]}
      onAccessibilityAction={event => move(event.nativeEvent.actionName === "increment" ? 1 : -1)}
    >
      <View pointerEvents="none">{children}</View>
      {selected && <>
        {showTopLabel && !!selected.label && (() => {
          const centerPx = viewport.left + selected.x * scale;
          const fallbackWidth = Math.min(layoutWidth, Math.max(40, selected.label.length * 6.5));
          const effectiveLabelWidth = labelWidth > 0 ? Math.min(labelWidth, layoutWidth) : fallbackWidth;
          const leftPx = layoutWidth > 1
            ? Math.max(0, Math.min(layoutWidth - effectiveLabelWidth, centerPx - effectiveLabelWidth / 2))
            : 0;
          return (
            <View
              pointerEvents="none"
              onLayout={event => {
                const measured = event.nativeEvent.layout.width;
                if (measured > 0 && Math.abs(measured - labelWidth) > 0.5) setLabelWidth(measured);
              }}
              style={{
                position: "absolute",
                top: Math.max(0, plotTopPx - 18),
                left: leftPx,
              }}
            >
              <AppText role="caption" secondary numberOfLines={1}>{selected.label}</AppText>
            </View>
          );
        })()}
        <Svg pointerEvents="none" width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={uniformAspect ? "xMidYMid meet" : "none"} style={{ position: "absolute", top: 0, left: 0 }}>
          <Line x1={selected.x} x2={selected.x} y1={plotTop} y2={plotBottom} stroke={c.muted} strokeWidth={1} />
          {!hideSelectionDot && (
            <Circle
              cx={selected.x}
              cy={selected.y}
              r={isSelectedHollow ? 5 : 4.5}
              fill={isSelectedHollow ? (dotBorderColor ?? c.card) : (dotColor ?? c.tennis)}
              stroke={isSelectedHollow ? (dotColor ?? c.tennis) : (dotBorderColor ?? c.card)}
              strokeWidth={2}
              strokeDasharray={isSelectedHollow ? dottedCircleDasharray(5, 8) : undefined}
            />
          )}
        </Svg>
      </>}
    </View>
  </View>;
}
