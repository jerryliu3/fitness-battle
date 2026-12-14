import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "../theme";
import { AppIcon, type AppIconName } from "../ui/app-icon";
import { useCompetitionSheetHeight } from "../ui/competition-sheet-height";
import { textStyle } from "../ui/section";

export function useRaceBroadcastState(resetKey?: string) {
  const [feedEnabled, setFeedEnabled] = useState(true);
  const [sheetIndex, setSheetIndex] = useState<0 | 1 | 2>(0);
  const [snapRequest, setSnapRequest] = useState<{ index: 0 | 1 | 2; seq: number } | null>(null);

  useEffect(() => {
    setFeedEnabled(true);
    setSheetIndex(0);
    setSnapRequest(null);
  }, [resetKey]);

  const snap = useCallback((index: 0 | 1 | 2) => {
    setSheetIndex(index);
    setSnapRequest((prev) => ({ index, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const standingsOpen = sheetIndex > 0;
  const showFeedOverlay = feedEnabled && sheetIndex === 0;

  const toggleFeed = useCallback(() => {
    if (sheetIndex > 0) {
      setFeedEnabled(true);
      snap(0);
      return;
    }
    setFeedEnabled((prev) => !prev);
  }, [sheetIndex, snap]);

  const toggleStandings = useCallback(() => {
    snap(sheetIndex > 0 ? 0 : 1);
  }, [sheetIndex, snap]);

  const onSheetIndexChange = useCallback((next: 0 | 1 | 2) => {
    setSheetIndex(next);
  }, []);

  return {
    standingsOpen,
    showFeedOverlay,
    snapRequest,
    toggleFeed,
    toggleStandings,
    onSheetIndexChange,
  };
}

export function RaceBroadcastToggles({
  feedActive,
  standingsActive,
  onToggleFeed,
  onToggleStandings,
}: {
  feedActive: boolean;
  standingsActive: boolean;
  onToggleFeed: () => void;
  onToggleStandings: () => void;
}) {
  const c = useThemeColors();

  const renderTab = (label: string, icon: AppIconName, active: boolean, onPress: () => void) => {
    const tint = active ? c.ink : c.muted;
    const underlineColor = active ? c.ink : "transparent";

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
            ...textStyle(active ? "label" : "support"),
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
