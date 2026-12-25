import { Switch, type SwitchProps } from "react-native";
import { useThemeColors } from "../theme";

type AppSwitchProps = Omit<SwitchProps, "trackColor" | "thumbColor" | "ios_backgroundColor">;

const SWITCH_ON_GREEN = "#248A3D";

export function AppSwitch(props: AppSwitchProps) {
  const colors = useThemeColors();
  return (
    <Switch
      {...props}
      trackColor={{ false: colors.line, true: SWITCH_ON_GREEN }}
      thumbColor="#ffffff"
      ios_backgroundColor={colors.line}
    />
  );
}
