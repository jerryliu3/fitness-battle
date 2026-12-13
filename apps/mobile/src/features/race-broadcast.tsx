import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme, useThemeColors } from "../theme";
import { AppIcon, type AppIconName } from "../ui/app-icon";
import { useCompetitionSheetHeight } from "../ui/competition-sheet-height";
import { useMapHud } from "../ui/map-hud";
import { textStyle } from "../ui/section";

export type BroadcastSheetMode = "standings" | "feed";

export function useRaceBroadcastState(resetKey?: string) {
  const [feedEnabled, setFeedEnabled] = useState(true);
  const [sheetIndex, setSheetIndex] = useState<0 | 1 | 2>(0);
  const [sheetMode, setSheetMode] = useState<BroadcastSheetMode>("standings");
  const [snapRequest, setSnapRequest] = useState<{ index: 0 | 1 | 2; seq: number } | null>(null);

  useEffect(() => {
    setFeedEnabled(true);
    setSheetIndex(0);
    setSheetMode("standings");
    setSnapRequest(null);
  }, [resetKey]);

  const snap = useCallback((index: 0 | 1 | 2) => {
    setSheetIndex(index);
    setSnapRequest((prev) => ({ index, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const standingsOpen = sheetIndex > 0 && sheetMode === "standings";
  const feedSheetOpen = sheetIndex > 0 && sheetMode === "feed";
  const showFeedOverlay = feedEnabled && sheetIndex === 0;

  const toggleFeed = useCallback(() => {
    if (sheetIndex > 0) {
      setSheetMode("standings");
      setFeedEnabled(true);
      snap(0);
      return;
    }
    setFeedEnabled((prev) => !prev);
  }, [sheetIndex, snap]);

  const toggleStandings = useCallback(() => {
    if (sheetIndex > 0 && sheetMode === "standings") {
      snap(0);
      return;
    }
    setSheetMode("standings");
    snap(1);
  }, [sheetIndex, sheetMode, snap]);

  const openFullFeed = useCallback(() => {
    setSheetMode("feed");
    snap(1);
  }, [snap]);

  const onSheetIndexChange = useCallback((next: 0 | 1 | 2) => {
    setSheetIndex(next);
    if (next === 0) setSheetMode("standings");
  }, []);

  return {
    feedEnabled,
    sheetIndex,
    sheetMode,
    standingsOpen,
    feedSheetOpen,
    showFeedOverlay,
    snapRequest,
    toggleFeed,
    toggleStandings,
    openFullFeed,
    onSheetIndexChange,
  };
}

export function RaceBroadcastToggles({
  feedActive,
  standingsActive,
  onToggleFeed,
  onToggleStandings,
  floating = false,
}: {
  feedActive: boolean;
  standingsActive: boolean;
  onToggleFeed: () => void;
  onToggleStandings: () => void;
  floating?: boolean;
}) {
  const { mode } = useAppTheme();
  const c = useThemeColors();
  const hud = useMapHud();

  const renderTab = (label: string, icon: AppIconName, active: boolean, onPress: () => void) => {
    const activeColor = floating && !hud.light ? "#ffffff" : c.ink;
    const inactiveColor = floating && !hud.light ? hud.muted : c.muted;
    const tint = active ? activeColor : inactiveColor;
    const underlineColor = active ? (mode === "dark" && floating ? "#ffffff" : c.ink) : "transparent";

    return (
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={({ pressed }) => ({
          minHeight: 36,
          paddingHorizontal: 6,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          borderBottomWidth: 2,
          borderBottomColor: underlineColor,
          opacity: pressed ? 0.72 : 1,
        })}
      >
        <AppIcon name={icon} size={14} color={tint} />
        <Text
          style={{
            ...textStyle("support"),
            fontSize: 13,
            fontWeight: active ? "700" : "500",
            color: tint,
          }}
        >
          {label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      {renderTab("Feed", "pulse", feedActive, onToggleFeed)}
      {renderTab("Standings", "trophy", standingsActive, onToggleStandings)}
    </View>
  );
}

export function BroadcastFeedOverlay({
  visible,
  children,
}: {
  visible: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { minimum } = useCompetitionSheetHeight();
  if (!visible) return null;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: Math.max(insets.bottom, minimum),
        zIndex: 24,
      }}
    >
      {children}
    </View>
  );
}
