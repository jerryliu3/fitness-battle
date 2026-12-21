import type { SportId } from "@fitness-battle/shared";
import type { ColorValue } from "react-native";
import { ActivityIcon } from "./activity-icon";

export function SportIcon({ sport, size = 24, color }: { sport: SportId; size?: number; color?: ColorValue }) {
  return <ActivityIcon activity={sport} variant="inline" size={size} color={color !== undefined ? String(color) : undefined} />;
}
