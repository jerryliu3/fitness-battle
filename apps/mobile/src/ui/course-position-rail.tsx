import { formatArenaSteps } from "@fitness-battle/shared";
import { MapHudBackdrop, useMapHud } from "./map-hud";
import { useMemo, useRef } from "react";
import { PanResponder, Text, View } from "react-native";
import {
  PARTICIPANT_SELECTED_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
} from "@fitness-battle/shared";
import { textStyle } from "./section";

/** Vertical camera navigation; gestures belong to this rail, never to the map. */
export function CoursePositionRail({
  value,
  maximum,
  unit,
  onChange,
  height = 148,
  markers = [],
  selectedId,
}: {
  value: number;
  maximum: number;
  unit: string;
  onChange(value: number): void;
  height?: number;
  markers?: { id?: string; value: number; you?: boolean }[];
  selectedId?: string | null;
}) {
  const hud = useMapHud();
  const bounded = Math.max(0, Math.min(maximum, value));
  const latest = useRef({ maximum, onChange, height }); latest.current = { maximum, onChange, height };
  const top = useRef(0);
  const seek = (y: number) => latest.current.onChange(Math.max(0, Math.min(1, 1 - y / latest.current.height)) * latest.current.maximum);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => latest.current.maximum > 0,
    onMoveShouldSetPanResponder: () => latest.current.maximum > 0,
    onPanResponderGrant: e => { top.current = e.nativeEvent.pageY - e.nativeEvent.locationY; seek(e.nativeEvent.locationY); },
    onPanResponderMove: e => seek(e.nativeEvent.pageY - top.current),
    onPanResponderTerminationRequest: () => false,
  }), []);
  return (
    <View
      onTouchStart={e => e.stopPropagation()}
      style={{
        alignItems: "center",
        paddingVertical: 10,
        width: 40,
        borderRadius: 20,
        backgroundColor: "rgba(20, 20, 19, 0.72)",
        borderWidth: 1,
        borderColor: "rgba(255, 255, 255, 0.14)",
        ...hud.chrome,
      }}
    >
      <MapHudBackdrop radius={20} />
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ ...textStyle("caption"), color: hud.muted }}>Leader</Text>
      <View
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Course position"
        accessibilityState={{ disabled: maximum <= 0 }}
        accessibilityValue={{ min: 0, max: maximum, now: bounded, text: `${unit === "steps" ? formatArenaSteps(bounded) : bounded.toFixed(1)} ${unit} along the course` }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={e => onChange(Math.max(0, Math.min(maximum, bounded + (e.nativeEvent.actionName === "increment" ? 1 : -1) * maximum / 20)))}
        style={{ height, width: 38, alignItems: "center", justifyContent: "center" }}
      >
        <View
          pointerEvents="none"
          style={{
            height,
            width: 1.5,
            backgroundColor: hud.light ? hud.muted : "rgba(255,255,255,.32)",
            opacity: hud.light ? 0.5 : 1,
            borderRadius: 2,
          }}
        />
        {markers.map((marker, i) => {
          const isSelected = Boolean(selectedId && marker.id === selectedId);
          return (
            <View
              pointerEvents="none"
              key={marker.id ?? i}
              style={{
                position: "absolute",
                top: (1 - (maximum ? Math.min(1, Math.max(0, marker.value / maximum)) : 0)) * height - (isSelected ? 1.5 : 1),
                width: isSelected ? 18 : 10,
                height: isSelected ? 3 : 2,
                backgroundColor: isSelected ? PARTICIPANT_SELECTED_GOLD : PARTICIPANT_UNSELECTED_SILVER,
                borderRadius: 2,
              }}
            />
          );
        })}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: (1 - (maximum ? bounded / maximum : 0)) * height - 1,
            width: 24,
            height: 2,
            borderRadius: 1,
            backgroundColor: hud.ink,
            opacity: 0.75,
          }}
        />
      </View>
      <Text style={{ ...textStyle("caption"), color: hud.muted }}>Start</Text>
    </View>
  );
}
