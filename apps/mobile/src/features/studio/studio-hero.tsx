import { useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { StudioScene } from "./studio-scene";
import type { FloorColor, StudioFrame } from "./studio-frame";
import { ANCHOR_TO_PAGE, studioPanels, type StudioVisualState } from "./studio-state";

export function StudioHero({ width, renderHeight, heroHeight, visual, onFrame, onFloor }: {
  width: number; renderHeight: number; heroHeight: number; visual: StudioVisualState;
  onFrame: (frame: StudioFrame) => void; onFloor: (color: FloorColor) => void;
}) {
  const receive = useCallback((next: StudioFrame) => {
    onFrame(next);
    onFloor(next.floor);
  }, [onFloor, onFrame]);

  return <View style={{ width, height: heroHeight, overflow: "hidden", zIndex: 1 }} testID="studio-hero">
    <View style={{ width, height: renderHeight }}>
      <StudioScene visual={visual} onFrame={receive} />
    </View>
  </View>;
}

export function StudioHotspots({ width, renderHeight, frame, index, onSelect }: {
  width: number; renderHeight: number; frame?: StudioFrame; index: number; onSelect: (page: number) => void;
}) {
  if (!frame || frame.mode === "loading") return null;

  return <>
    {frame.anchors.map(([x,y], anchor) => {
      if (x < 3 || x > 97 || y < 3 || y > 81) return null;
      const page = ANCHOR_TO_PAGE[anchor]!;
      const selected = page === index;
      return <Pressable key={anchor} testID={`studio-hotspot-${page}`} accessibilityRole="button"
        accessibilityLabel={studioPanels[page]} accessibilityState={{ selected }} onPress={() => onSelect(page)}
        style={[styles.pin, { left: x * width / 100 - 22, top: y * renderHeight / 100 - 22 + (anchor === 0 ? 11 : 0) }]} />;
    })}
  </>;
}

const styles = StyleSheet.create({
  pin: { width: 44, height: 44, position: "absolute", zIndex: 5 },
});