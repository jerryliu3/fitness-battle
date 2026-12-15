import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { textStyle } from "../../ui/section";
import { StudioScene } from "./studio-scene";
import type { FloorColor, StudioFrame } from "./studio-frame";
import { studioPanels, type StudioVisualState } from "./studio-state";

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
  const [contrast, setContrast] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") {
      const preference = window.matchMedia("(prefers-contrast: more)");
      const update = () => setContrast(preference.matches);
      update();
      preference.addEventListener("change", update);
      return () => preference.removeEventListener("change", update);
    }
    let active = true;
    void AccessibilityInfo.isDarkerSystemColorsEnabled?.().then(value => {
      if (active) setContrast(value);
    }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener("darkerSystemColorsChanged", setContrast);
    return () => { active = false; listener?.remove(); };
  }, []);

  if (!frame || frame.mode === "loading") return null;

  return <>
    {frame.anchors.map(([x,y], page) => {
      if (x < 3 || x > 97 || y < 3 || y > 81) return null;
      const selected = page === index;
      const night = frame.night && !contrast;
      const backgroundColor = selected ? (contrast ? "#f4b942" : "#f4b942de") :
        contrast ? "#f7f7ef" : night ? "#161f248c" : "#fafaf591";
      const borderColor = selected ? "#ffe3a3" : night ? "#ffffff9c" : "#ffffffbf";
      const color = selected ? "#172b30" : night ? "#fff" : "#23342e";
      return <Pressable key={page} testID={`studio-hotspot-${page}`} accessibilityRole="button"
        accessibilityLabel={studioPanels[page]} accessibilityState={{ selected }} onPress={() => onSelect(page)}
        style={[styles.pin, { left: x * width / 100 - 22, top: y * renderHeight / 100 - 22 }, page === 0 && styles.clockPin]}>
        <View style={[styles.mark, webGlass, { backgroundColor, borderColor }, selected && styles.selected, page === 0 && styles.clockMark]}>
          <Text style={[textStyle("label"), { color }]}>+</Text>
        </View>
      </Pressable>;
    })}
  </>;
}

const webGlass = Platform.OS === "web" ? ({ backdropFilter: "blur(4px)" } as ViewStyle) : undefined;

const styles = StyleSheet.create({
  pin: { width: 44, height: 44, position: "absolute", alignItems: "center", justifyContent: "center", zIndex: 5 },
  mark: {
    borderRadius: 15, width: 25, height: 25, alignItems: "center", justifyContent: "center", borderWidth: 1,
    shadowColor: "#152421", shadowOffset: { width: 0, height: 1 }, shadowRadius: 4, shadowOpacity: .22,
  },
  selected: { shadowColor: "#d58c13", shadowOpacity: .55 },
  clockPin: { alignItems: "center", justifyContent: "flex-end" },
  clockMark: { width: 18, height: 18, transform: [{ translateX: 6 }] },
});
