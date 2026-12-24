import { useFocusStyles } from "./focus";
import { createThemedStyles, useThemedStyles, useThemeColors, useAppTheme } from "../theme";
import { SystemChoice } from "./system-choice";
import { textStyle } from "./section";
import { useAnchoredMenu, AnchoredMenu, AnchoredMenuItem } from "./anchored-menu";
import { MapHudBackdrop, useMapHud } from "./map-hud";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Path } from "react-native-svg";


import { playCue } from "../lib/haptics";

function ChevronDown() {
const c=useThemeColors();

  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" style={{ marginLeft: 6 }}>
      <Path d="M6 9l6 6 6-6" stroke={c.muted} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * Compact value picker with anchored or native iOS menu.
 *
 * **HUD contract** (`docs/plans/glass-chrome-migration.md`):
 * - `systemMenu` (default `true`): on iOS with `AnchoredChoice`, uses native `UIMenu` via `SystemChoice`.
 * - `glass` (default `true`): frosted trigger + glass `AnchoredMenu` fallback — prefer `glass={false}` on paper
 *   screens (prefs, leaderboards, effort charts).
 */
export function ChoicePicker<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = "Choose…",
  systemMenu = true,
  compact = false,
  glass = true,
}: {
  label: string;
  value: T | "";
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  placeholder?: string;
  /** iOS native `UIMenu` when `SystemChoice` is linked; else anchored menu. */
  systemMenu?: boolean;
  compact?: boolean;
  /** Frosted trigger/menu in JS fallback; use `false` on opaque paper layouts. */
  glass?: boolean;
}) {
const { mode, colors: c } = useAppTheme();
const hud = useMapHud();
const f=useFocusStyles();
const s=useThemedStyles(sThemes);
const triggerStyle = glass
  ? [
      s.trigger,
      s.triggerGlass,
      {
        borderColor: hud.chrome?.borderColor ?? c.line,
        backgroundColor: hud.chrome?.backgroundColor ?? c.card,
      },
    ]
  : s.trigger;

  const { open, close, toggle, anchorRef, menuLayout } = useAnchoredMenu({
    minWidth: 180,
    estimatedHeight: Math.min(280, options.length * 44 + 16),
  });
  const selected = options.findIndex((option) => option.value === value);

  if (systemMenu && SystemChoice) {
    return <View style={[triggerStyle, { position: "relative", flexShrink: 1, overflow: "hidden" }]}>
      {glass ? <MapHudBackdrop radius={12} /> : null}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        style={[
          f.row,
          compact
            ? { flexShrink: 1, gap: 4 }
            : { flex: 1, flexShrink: 1, justifyContent: "space-between" },
        ]}
      >
        <Text numberOfLines={1} style={[textStyle("body"), { flexShrink: 1, color: c.ink }]}>{options[selected]?.label ?? placeholder}</Text>
        <ChevronDown />
      </View>
      <SystemChoice dark={mode === "dark"} label={label} value={value} options={options} style={StyleSheet.absoluteFill}
        onSelect={event => {
          const choice = options.find(option => option.value === event.nativeEvent.value);
          if (choice) { void playCue("selection"); onChange(choice.value); }
        }} />
    </View>;
  }

  return (
    <View style={{ flexShrink: 1 }}>
      <View ref={anchorRef} collapsable={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${options[selected]?.label ?? placeholder}`}
          accessibilityState={{ expanded: open }}
          onPress={toggle}
          style={({ pressed }) => [triggerStyle, open && s.triggerOpen, pressed && { opacity: 0.7 }, { overflow: "hidden" }]}
        >
          {glass ? <MapHudBackdrop radius={12} /> : null}
          <Text numberOfLines={1} style={[textStyle("body"), { flexShrink: 1, color: c.ink }]}>
            {options[selected]?.label ?? placeholder}
          </Text>
          <ChevronDown />
        </Pressable>
      </View>
      <AnchoredMenu
        open={open}
        onClose={close}
        menuLayout={menuLayout}
        accessibilityLabel={`Close ${label} dropdown`}
        variant={glass ? "glass" : "card"}
        dimBackdrop={!glass}
      >
        <ScrollView
          style={{ maxHeight: 280 }}
          bounces={false}
          keyboardShouldPersistTaps="handled"
        >
          {options.map(option => (
            <AnchoredMenuItem
              key={option.value}
              label={option.label}
              selected={option.value === value}

              onPress={() => {
                void playCue("selection");
                onChange(option.value);
                close();
              }}
            />
          ))}
        </ScrollView>
      </AnchoredMenu>
    </View>
  );
}

const sThemes = createThemedStyles(themeColors=>{const c=themeColors;return {
  trigger: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.card,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  triggerOpen: {
    borderColor: c.ink,
  },
  triggerGlass: {
    backgroundColor: "transparent",
  },
};});
