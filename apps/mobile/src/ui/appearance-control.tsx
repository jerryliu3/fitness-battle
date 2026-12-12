import { View, useWindowDimensions } from "react-native";
import { useAppTheme } from "../appearance";
import { FocusButton, FocusSegments } from "./focus";
import { AppText } from "./section";

export function AppearanceControl() {
  const { preference, setPreference } = useAppTheme();
  const largeText = useWindowDimensions().fontScale > 1.5;
  const options = [
    { value: "system", label: "System" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ] as const;

  return (
    <View style={{ gap: 8 }}>
      <AppText role="label">Appearance</AppText>
      {largeText ? options.map(option => (
        <FocusButton
          key={option.value}
          label={option.label}
          accessibilityLabel={`${option.label}${preference === option.value ? ", selected" : ""}`}
          secondary={preference !== option.value}
          onPress={() => setPreference(option.value)}
        />
      )) : (
        <FocusSegments
          label="Appearance"
          value={preference}
          onChange={setPreference}
          options={options}
        />
      )}
    </View>
  );
}
