import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { StudioScene } from "./studio-scene";
import type { FloorColor, StudioFrame } from "./studio-frame";
import { studioSceneTopInset } from "./studio-scroll";
import { studioPanels, type StudioVisualState } from "./studio-state";

export function StudioHero({ width, renderHeight, visibleHeight, headerSpacer, index, visual, onSelect, onFloor }: {
  width: number; renderHeight: number; visibleHeight: number; headerSpacer: number;
  index: number; visual: StudioVisualState;
  onSelect: (page: number) => void; onFloor: (color: FloorColor) => void;
}) {
  const [frame, setFrame] = useState<StudioFrame>();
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
  const receive = useCallback((next: StudioFrame) => {
    setFrame(next);
    onFloor(next.floor);
  }, [onFloor]);

  const sceneInset = studioSceneTopInset(headerSpacer, renderHeight);
  return <View style={{ height: visibleHeight, overflow: "hidden", zIndex: 1 }} testID="studio-hero">
    <View style={{ height: renderHeight, marginTop: sceneInset }}>
      <StudioScene visual={visual} onFrame={receive} />
    </View>
    {frame?.mode !== "loading" && frame?.anchors.map(([x,y], page) => {
      if (x < 3 || x > 97 || y < 3 || y > 81) return null;
      const selected = page === index;
      const night = frame.night && !contrast;
      const backgroundColor = selected ? (contrast ? "#f4b942" : "#f4b942de") :
        contrast ? "#f7f7ef" : night ? "#161f248c" : "#fafaf591";
      const borderColor = selected ? "#ffe3a3" : night ? "#ffffff9c" : "#ffffffbf";
      const color = selected ? "#172b30" : night ? "#fff" : "#23342e";
      return <Pressable key={page} testID={`studio-hotspot-${page}`} accessibilityRole="button"
        accessibilityLabel={studioPanels[page]} accessibilityState={{ selected }} onPress={() => onSelect(page)}
        style={[styles.pin, { left: x * width / 100 - 22, top: sceneInset + y * renderHeight / 100 - 22 }, page === 0 && styles.clockPin]}>
        <View style={[styles.mark, webGlass, { backgroundColor, borderColor }, selected && styles.selected, page === 0 && styles.clockMark]}>
          <Text style={[styles.plus, { color }]}>+</Text>
        </View>
      </Pressable>;
    })}
  </View>;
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
  plus: { fontSize: 15, fontWeight: "700", lineHeight: 17 },
});
