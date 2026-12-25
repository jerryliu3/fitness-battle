import { useMapHud } from "../ui/map-hud";
import { useEffect, useMemo, useRef } from "react";
import { PanResponder, Pressable, StyleSheet, View } from "react-native";
import { useThemeColors } from "../theme";
import { PARTICIPANT_SELECTED_GOLD } from "@fitness-battle/shared";
export type ReplayTimelineMarker = { fraction: number; kind?: "gain" | "loss"; cursor?: number };

export function ReplayTimeline({ cursor, count, caption, onSeek, onSeekMarker, label = "Competition replay timeline", timeBased = false, floating = false, markers = [], markerCursor, seams = [] }: { cursor: number; count: number; caption: string; onSeek: (cursor: number, dragging?: boolean) => void; onSeekMarker?: (eventCursor: number, fraction?: number) => void; label?: string; timeBased?: boolean; floating?: boolean; markers?: readonly ReplayTimelineMarker[]; markerCursor?: number; seams?: readonly number[] }) {
  const hud = useMapHud();
  const c = useThemeColors();
  const width = useRef(1), left = useRef(0);
  const latest = useRef({ count, onSeek }); latest.current = { count, onSeek };
  const rafRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);
  const pan = useMemo(() => {
    let lastCursor = 0;
    const cursorForX = (x: number) => Math.max(0, Math.min(1, x / width.current)) * latest.current.count;
    const cancelScheduled = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    const seekImmediate = (x: number, dragging: boolean) => {
      cancelScheduled();
      lastCursor = cursorForX(x);
      latest.current.onSeek(lastCursor, dragging);
    };
    const seekThrottled = (x: number) => {
      lastCursor = cursorForX(x);
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        latest.current.onSeek(lastCursor, true);
      });
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.count > 0,
      onMoveShouldSetPanResponder: () => latest.current.count > 0,
      onPanResponderGrant: event => {
        left.current = event.nativeEvent.pageX - event.nativeEvent.locationX;
        seekImmediate(event.nativeEvent.locationX, true);
      },
      onPanResponderMove: event => seekThrottled(event.nativeEvent.pageX - left.current),
      onPanResponderRelease: () => {
        cancelScheduled();
        latest.current.onSeek(lastCursor, false);
      },
      onPanResponderTerminate: () => {
        cancelScheduled();
        latest.current.onSeek(lastCursor, false);
      },
      onPanResponderTerminationRequest: () => false,
    });
  }, []);
  const progressPct = count > 0 ? Math.max(0, Math.min(100, (cursor / count) * 100)) : 0;
  return <View style={s.timeline} {...pan.panHandlers} onLayout={event => { width.current = Math.max(1, event.nativeEvent.layout.width); }}
    accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityState={{ disabled: !count }}
    accessibilityValue={{ min: 0, max: count, now: Math.ceil(cursor), text: timeBased ? caption : `${Math.ceil(cursor)} of ${count} events. ${caption}` }}
    accessibilityActions={[{ name: "increment", label: timeBased ? "Later" : "Next event" }, { name: "decrement", label: timeBased ? "Earlier" : "Previous event" }]}
    onAccessibilityAction={event => onSeek(Math.max(0, Math.min(count, event.nativeEvent.actionName === "increment" ? Math.floor(cursor) + 1 : Math.ceil(cursor) - 1)))}>
    <View pointerEvents="none" style={[s.rail, { backgroundColor: floating ? hud.light ? hud.muted : "#ffffff50" : c.line }]}>
      <View style={{ width: `${progressPct}%`, height: "100%", backgroundColor: c.chartSeries }} />
    </View>
    {seams.map((fraction, index) => (
      <View
        key={`seam:${fraction}:${index}`}
        pointerEvents="none"
        style={{
          position: "absolute",
          left: `${Math.max(0, Math.min(1, fraction)) * 100}%`,
          marginLeft: -1,
          width: 2,
          height: 8,
          borderRadius: 1,
          backgroundColor: floating ? (hud.light ? c.paper : "#0b141c") : c.paper,
          opacity: 0.85,
        }}
      />
    ))}
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>{Array.from({ length: 25 }, (_, i) => <View key={i} style={{ width: 1, height: i % 6 === 0 ? 10 : 5, backgroundColor: floating ? hud.ink : c.muted, opacity: .5 }} />)}</View>
    {markers.map((marker, index) => {
      const playhead = count > 0 ? cursor / count : 0;
      const active = timeBased
        ? Math.abs(playhead - marker.fraction) < 0.01
        : marker.cursor != null && markerCursor != null && Math.abs(markerCursor - marker.cursor) < 0.25;
      const size = active ? 9 : 6;
      const top = active ? 3 : 6;
      const dot = (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: marker.kind === "loss" ? (floating ? hud.muted : "#626a74") : PARTICIPANT_SELECTED_GOLD,
            opacity: active ? 1 : 0.95,
          }}
        />
      );
      return marker.cursor != null && onSeekMarker ? (
        <Pressable
          key={`${marker.fraction}:${index}`}
          accessibilityRole="button"
          accessibilityLabel={marker.kind === "loss" ? "Jump to position lost" : "Jump to overtake"}
          onPress={() => onSeekMarker(marker.cursor!, marker.fraction)}
          style={{ position: "absolute", left: `${marker.fraction * 100}%`, marginLeft: -size / 2 - 4, top: top - 4, padding: 4 }}
        >
          {dot}
        </Pressable>
      ) : (
        <View key={`${marker.fraction}:${index}`} pointerEvents="none" style={{ position: "absolute", left: `${marker.fraction * 100}%`, marginLeft: -size / 2, top }}>
          {dot}
        </View>
      );
    })}
    <View pointerEvents="none" style={[s.thumb, { backgroundColor: c.chartSeries, left: `${progressPct}%` }]} />
  </View>;
}
const s = StyleSheet.create({
  timeline: { height: 44, justifyContent: "center", marginHorizontal: 10 },
  rail: { height: 3, borderRadius: 2, overflow: "hidden" },
  thumb: { position: "absolute", top: 16, width: 12, height: 12, marginLeft: -6, borderRadius: 6, backgroundColor: "#176c75", borderWidth: 0 },
});
