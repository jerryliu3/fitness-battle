import { MapHudBackdrop, useMapHud } from "./map-hud";
import { competeFieldSwitcherOptions, type CompeteArenaEvent, type FieldViewDimension } from "@fitness-battle/shared";
import { AppIcon, type AppIconName } from "./app-icon";
import { useAppTheme } from "../theme";
import { Pressable, StyleSheet, View } from "react-native";
import { AnchoredMenu, AnchoredMenuItem, useAnchoredMenu } from "./anchored-menu";
import { SystemChoice } from "./system-choice";
import { playCue } from "../lib/haptics";

type FieldView = FieldViewDimension;

const VIEW_ICONS: Record<FieldView, AppIconName> = {
  "2d": "distance",
  "4d": "cubeFocus",
  "5d": "cubeFocus",
  "3d": "cubeFocus",
  graph: "progress",
};

const FIELD_VIEW_MENU_WIDTH = 148;

export function FieldViewSwitcher({
  value,
  event,
  includeHybrid4d = false,
  onChange,
}: {
  value: FieldView;
  event: CompeteArenaEvent;
  includeHybrid4d?: boolean;
  onChange(value: FieldView): void;
}) {
  const { mode, colors: c } = useAppTheme();
  const hud = useMapHud();
  const options = competeFieldSwitcherOptions(event, includeHybrid4d);
  const active = options.find((option) => option.value === value) ?? options[0]!;
  const { open, close, toggle, anchorRef, menuLayout } = useAnchoredMenu({
    minWidth: FIELD_VIEW_MENU_WIDTH,
    estimatedHeight: options.length * 48 + 16,
  });

  const trigger = {
    width: 44, height: 44, alignItems: "center", justifyContent: "center",
    borderRadius: 999, overflow: "hidden" as const,
    backgroundColor: value === "graph" ? c.card : "transparent",
    borderWidth: 1, borderColor: value === "graph" ? c.line : (hud.chrome?.borderColor ?? c.line),
    ...(value !== "graph" ? hud.chrome : undefined),
  } as const;
  const icon = <AppIcon name={VIEW_ICONS[value]} size={22} color={value === "graph" ? c.ink : hud.ink} />;
  const choose = (next: FieldView) => {
    void playCue("selection");
    onChange(next);
  };

  if (SystemChoice) {
    return <View style={trigger}>
      {value !== "graph" && <MapHudBackdrop radius={22} />}
      <View pointerEvents="none" accessibilityElementsHidden>{icon}</View>
      <SystemChoice
        dark={mode === "dark"}
        label="Field view"
        value={active.value}
        options={options.map(option => ({
          ...option,
          symbol: option.value === "2d" ? "point.topleft.down.to.point.bottomright.curvepath" : option.value === "graph" ? "chart.xyaxis.line" : option.value === "5d" ? "cube.fill" : "cube",
        }))}
        style={StyleSheet.absoluteFill}
        onSelect={event => {
          const option = options.find(choice => choice.value === event.nativeEvent.value);
          if (option) choose(option.value);
        }}
      />
    </View>;
  }

  return (
    <View ref={anchorRef} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Field view: ${active.label}`}
        accessibilityState={{ expanded: open }}
        hitSlop={8}
        onPress={toggle}
        style={({ pressed }) => [trigger, pressed && { opacity: 0.75 }]}
      >
        {value !== "graph" && <MapHudBackdrop radius={22} />}
        {icon}
      </Pressable>
      <AnchoredMenu
        open={open}
        onClose={close}
        menuLayout={menuLayout}
        variant="glass"
        dimBackdrop={false}
        style={{ width: menuLayout?.width ?? FIELD_VIEW_MENU_WIDTH }}
        accessibilityLabel="Close field view switcher"
      >
        {options.map(option => (
          <AnchoredMenuItem
            key={option.value}
            label={option.label}
            accessibilityLabel={`Select ${option.label}`}
            selected={option.value === value}

            left={<AppIcon name={VIEW_ICONS[option.value]} size={22} color={option.value === value ? c.ink : c.muted} />}
            onPress={() => {
              choose(option.value);
              close();
            }}
          />
        ))}
      </AnchoredMenu>
    </View>
  );
}
