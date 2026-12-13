import type { SportId } from "@fitness-battle/shared";
import type { ColorValue } from "react-native";
import { AppIcon } from "./app-icon";

export function SportIcon({ sport, size = 24, color }: { sport: SportId; size?: number; color?: ColorValue }) {
  return <AppIcon name={sport} size={size} color={color} />;
}
