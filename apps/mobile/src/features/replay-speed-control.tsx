import { COMPETITION_REPLAY_SPEEDS } from "@fitness-battle/shared";
import { Pressable, Text, View } from "react-native";
import { AnchoredMenu, AnchoredMenuItem, useAnchoredMenu } from "../ui/anchored-menu";
import { textStyle } from "../ui/section";
import { MapHudBackdrop, useMapHud } from "../ui/map-hud";
import { SystemChoice } from "../ui/system-choice";
import { useAppTheme } from "../theme";
import { playCue } from "../lib/haptics";

const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

export function ReplaySpeedControl({
  speed,
  onSelect,
  floating = false,
  fixedWidth = false,
}: {
  speed: number;
  onSelect: (value: number) => void;
  floating?: boolean;
  fixedWidth?: boolean;
}) {
  const { mode } = useAppTheme();
  const hud = useMapHud();
  const foreground = hud.ink;
  const menu = useAnchoredMenu({
    minWidth: 112,
    estimatedHeight: COMPETITION_REPLAY_SPEEDS.length * 46 + 12,
    placement: "above",
  });
  const label = `${speed}×`;
  const triggerStyle = {
    minHeight: 44,
    paddingHorizontal: fixedWidth ? 0 : 12,
    ...(fixedWidth ? { width: 52, flexShrink: 0 } : {}),
    borderRadius: 999,
    overflow: "hidden" as const,
    justifyContent: "center" as const,
    alignItems: "center" as const,
    backgroundColor: floating && !hud.light ? "rgba(20, 20, 19, 0.72)" : undefined,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
    ...hud.chrome,
  };
  const choose = (next: number) => {
    void playCue("selection");
    onSelect(next);
  };

  if (SystemChoice) {
    return (
      <View style={triggerStyle}>
        <MapHudBackdrop radius={22} />
        <View pointerEvents="none" accessibilityElementsHidden>
          <Text style={{ ...textStyle("label"), color: foreground, fontVariant: ["tabular-nums"] }}>
            {label}
          </Text>
        </View>
        <SystemChoice
          dark={mode === "dark"}
          label="Playback speed"
          value={String(speed)}
          options={COMPETITION_REPLAY_SPEEDS.map((option) => ({
            value: String(option),
            label: `${option}×`,
          }))}
          style={FILL}
          onSelect={(event) => {
            const parsed = Number(event.nativeEvent.value);
            if (Number.isFinite(parsed)) choose(parsed);
          }}
        />
      </View>
    );
  }

  return (
    <>
      <View ref={menu.anchorRef} collapsable={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Playback speed ${speed} times. Choose speed`}
          onPress={menu.toggle}
          style={({ pressed }) => [triggerStyle, pressed && { opacity: 0.78 }]}
        >
          <MapHudBackdrop radius={22} />
          <Text style={{ ...textStyle("label"), color: foreground, fontVariant: ["tabular-nums"] }}>
            {label}
          </Text>
        </Pressable>
      </View>
      <AnchoredMenu
        open={menu.open}
        onClose={menu.close}
        menuLayout={menu.menuLayout}
        accessibilityLabel="Close speed options"
        variant="glass"
        dimBackdrop={false}
        style={{ width: menu.menuLayout?.width ?? 112 }}
      >
        {COMPETITION_REPLAY_SPEEDS.map((option) => (
          <AnchoredMenuItem
            key={option}
            label={`${option}×`}
            selected={option === speed}
            onPress={() => {
              choose(option);
              menu.close();
            }}
          />
        ))}
      </AnchoredMenu>
    </>
  );
}