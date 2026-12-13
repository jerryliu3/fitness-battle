import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "../theme";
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
  const c = useThemeColors();
  const hud = useMapHud();

  const renderPill = (label: string, active: boolean, onPress: () => void) => {
    const activeBg = floating && !hud.light ? "#ffffff" : c.ink;
    const activeText = floating && !hud.light ? "#142b3b" : c.paper;
    const inactiveBg = floating && !hud.light ? "rgba(255, 255, 255, 0.16)" : c.soft;
    const inactiveText = floating && !hud.light ? hud.ink : c.ink;
    const borderColor = active
      ? activeBg
      : floating && !hud.light
        ? "rgba(255, 255, 255, 0.24)"
        : c.line;

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={({ pressed }) => ({
          minHeight: 44,
          justifyContent: "center",
          opacity: pressed ? 0.72 : 1,
        })}
      >
        <View
          style={{
            height: 30,
            paddingHorizontal: 12,
            borderRadius: 999,
            borderWidth: 1,
            borderColor,
            backgroundColor: active ? activeBg : inactiveBg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              ...textStyle("support"),
              fontSize: 13,
              fontWeight: "600",
              color: active ? activeText : inactiveText,
            }}
          >
            {label}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {renderPill("Feed", feedActive, onToggleFeed)}
      {renderPill("Standings", standingsActive, onToggleStandings)}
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
