import { useMapHud } from "../ui/map-hud";
import { useMemo, useRef } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import { useThemeColors } from "../theme";
export type ReplayTimelineMarker = { fraction: number; kind?: "gain" | "loss" };

export function ReplayTimeline({ cursor, count, caption, onSeek, label = "Competition replay timeline", timeBased = false, floating = false, markers = [] }: { cursor: number; count: number; caption: string; onSeek: (cursor: number, dragging?: boolean) => void; label?: string; timeBased?: boolean; floating?: boolean; markers?: readonly ReplayTimelineMarker[] }) {
  const hud = useMapHud();
  const c = useThemeColors();
  const width = useRef(1), left = useRef(0);
  const latest = useRef({ count, onSeek }); latest.current = { count, onSeek };
  const pan = useMemo(() => {
    let lastCursor = 0;
    const seek = (x: number, dragging: boolean) => {
      lastCursor = Math.max(0, Math.min(1, x / width.current)) * latest.current.count;
      latest.current.onSeek(lastCursor, dragging);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.count > 0,
      onMoveShouldSetPanResponder: () => latest.current.count > 0,
      onPanResponderGrant: event => {
        left.current = event.nativeEvent.pageX - event.nativeEvent.locationX;
        seek(event.nativeEvent.locationX, true);
      },
      onPanResponderMove: event => seek(event.nativeEvent.pageX - left.current, true),
      onPanResponderRelease: () => latest.current.onSeek(lastCursor, false),
      onPanResponderTerminate: () => latest.current.onSeek(lastCursor, false),
      onPanResponderTerminationRequest: () => false,
    });
  }, []);
  return <View style={s.timeline} {...pan.panHandlers} onLayout={event => { width.current = Math.max(1, event.nativeEvent.layout.width); }}
    accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityState={{ disabled: !count }}
    accessibilityValue={{ min: 0, max: count, now: Math.ceil(cursor), text: timeBased ? caption : `${Math.ceil(cursor)} of ${count} events. ${caption}` }}
    accessibilityActions={[{ name: "increment", label: timeBased ? "Later" : "Next event" }, { name: "decrement", label: timeBased ? "Earlier" : "Previous event" }]}
    onAccessibilityAction={event => onSeek(Math.max(0, Math.min(count, event.nativeEvent.actionName === "increment" ? Math.floor(cursor) + 1 : Math.ceil(cursor) - 1)))}>
    <View pointerEvents="none" style={[s.rail, { backgroundColor: floating ? hud.light ? hud.muted : "#ffffff80" : c.line }]} />
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>{Array.from({ length: 25 }, (_, i) => <View key={i} style={{ width: 1, height: i % 6 === 0 ? 10 : 5, backgroundColor: floating ? hud.ink : c.muted, opacity: .5 }} />)}</View>
    {markers.map((marker, index) => (
      <View
        key={`${marker.fraction}:${index}`}
        pointerEvents="none"
        style={{
          position: "absolute",
          left: `${marker.fraction * 100}%`,
          marginLeft: -4,
          top: 14,
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: marker.kind === "loss" ? c.statusError : c.chartSeries,
          opacity: 0.92,
        }}
      />
    ))}
    <View pointerEvents="none" style={[s.thumb, { backgroundColor: c.chartSeries, left: `${count ? cursor / count * 100 : 0}%` }]} />
  </View>;
}
const s = StyleSheet.create({
  timeline: { height: 44, justifyContent: "center", marginHorizontal: 10 },
  rail: { height: 1, borderRadius: 2, overflow: "hidden" },
  thumb: { position: "absolute", top: 16, width: 12, height: 12, marginLeft: -6, borderRadius: 6, backgroundColor: "#176c75", borderWidth: 0 },
});
