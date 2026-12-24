import { createThemedStyles, useThemedStyles } from "../theme";
import { textStyle } from "./section";
import { playCue } from "../lib/haptics";
import { Pressable, Text, View } from "react-native";

export type SelectionCheckboxVariant = "neutral" | "accent";

const BOX_SIZE = 24;

const themes = createThemedStyles((c) => ({
  hit: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  box: {
    width: BOX_SIZE,
    height: BOX_SIZE,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: c.line,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center",
  },
  boxNeutralOn: {
    borderColor: c.ink,
    backgroundColor: c.ink,
  },
  boxAccentOn: {
    borderColor: c.tennis,
    backgroundColor: c.tennis,
  },
  markNeutral: {
    ...textStyle("caption"),
    color: c.card,
  },
  markAccent: {
    ...textStyle("caption"),
    color: c.textOnAction,
  },
}));

export function SelectionCheckbox({
  checked,
  disabled = false,
  variant = "neutral",
  accessibilityLabel,
  accessibilityHint,
  onPress,
}: {
  checked: boolean;
  disabled?: boolean;
  variant?: SelectionCheckboxVariant;
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress: () => void;
}) {
  const s = useThemedStyles(themes);

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={() => {
        if (disabled) return;
        void playCue("selection");
        onPress();
      }}
      style={({ pressed }) => [s.hit, { opacity: disabled ? 0.5 : pressed ? 0.7 : 1 }]}
    >
      <View
        style={[
          s.box,
          checked && (variant === "accent" ? s.boxAccentOn : s.boxNeutralOn),
        ]}
      >
        {checked ? (
          <Text style={variant === "accent" ? s.markAccent : s.markNeutral}>✓</Text>
        ) : null}
      </View>
    </Pressable>
  );
}