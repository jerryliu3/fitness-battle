import { useSyncExternalStore } from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";
import {
  BarbellIcon,
  MoonStarsIcon,
  PersonSimpleBikeIcon,
  PersonSimpleRunIcon,
  PersonSimpleSwimIcon,
  PersonSimpleWalkIcon,
  type Icon,
} from "phosphor-react-native";
import { useAppTheme } from "../appearance";

export type ActivityIconName =
  | "running"
  | "walking"
  | "cycling"
  | "swimming"
  | "strength"
  | "sleep";

export type ActivityIconCategory = "distance" | "time" | "recovery";
export type ActivityIconVariant = "badge" | "inline" | "solid";
export type ActivityIconShape = "squircle" | "circle";

/** Single global default shape for ActivityIcon badge/solid containers. */
export const DEFAULT_ACTIVITY_ICON_SHAPE: ActivityIconShape = "squircle";

// Lightweight runtime override so the existing debug menu can toggle shapes live.
let shapeOverride: ActivityIconShape | null = null;
const shapeListeners = new Set<() => void>();

export function getActivityIconShape(): ActivityIconShape {
  return shapeOverride ?? DEFAULT_ACTIVITY_ICON_SHAPE;
}

export function setActivityIconShape(next: ActivityIconShape): void {
  if (getActivityIconShape() === next && shapeOverride === next) return;
  shapeOverride = next;
  shapeListeners.forEach((listener) => listener());
}

function subscribeActivityIconShape(listener: () => void): () => void {
  shapeListeners.add(listener);
  return () => {
    shapeListeners.delete(listener);
  };
}

export function useActivityIconShape(): ActivityIconShape {
  return useSyncExternalStore(
    subscribeActivityIconShape,
    getActivityIconShape,
    () => DEFAULT_ACTIVITY_ICON_SHAPE,
  );
}

export interface ActivityCategoryPalette {
  fg: string;
  bg: string;
  solidFg: string;
}

export const ACTIVITY_CATEGORY_COLORS: Record<
  ActivityIconCategory,
  { light: ActivityCategoryPalette; dark: ActivityCategoryPalette }
> = {
  distance: {
    light: { fg: "#A67500", bg: "rgba(231, 181, 46, 0.16)", solidFg: "#15171C" },
    dark: { fg: "#E7B52E", bg: "rgba(231, 181, 46, 0.15)", solidFg: "#15171C" },
  },
  time: {
    light: { fg: "#41657C", bg: "rgba(65, 101, 124, 0.12)", solidFg: "#FFFFFF" },
    dark: { fg: "#9AB9CD", bg: "rgba(154, 185, 205, 0.15)", solidFg: "#15171C" },
  },
  recovery: {
    light: { fg: "#6B5499", bg: "rgba(107, 84, 153, 0.12)", solidFg: "#FFFFFF" },
    dark: { fg: "#B6A4D6", bg: "rgba(182, 164, 214, 0.15)", solidFg: "#15171C" },
  },
};

const ACTIVITY_META: Record<ActivityIconName, { icon: Icon; category: ActivityIconCategory }> = {
  running: { icon: PersonSimpleRunIcon, category: "distance" },
  walking: { icon: PersonSimpleWalkIcon, category: "distance" },
  cycling: { icon: PersonSimpleBikeIcon, category: "distance" },
  swimming: { icon: PersonSimpleSwimIcon, category: "distance" },
  strength: { icon: BarbellIcon, category: "time" },
  sleep: { icon: MoonStarsIcon, category: "recovery" },
};

export function isActivityIconName(value: string): value is ActivityIconName {
  return Object.prototype.hasOwnProperty.call(ACTIVITY_META, value);
}

export function activityCategoryPalette(
  activity: ActivityIconName,
  mode: "light" | "dark",
): ActivityCategoryPalette {
  return ACTIVITY_CATEGORY_COLORS[ACTIVITY_META[activity].category][mode];
}

export interface ActivityIconProps {
  activity: ActivityIconName;
  variant?: ActivityIconVariant;
  size?: number;
  glyphSize?: number;
  shape?: ActivityIconShape;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

/** Centralized filled Phosphor sport/activity icon with dual-theme category containers. */
export function ActivityIcon({
  activity,
  variant = "badge",
  size,
  glyphSize,
  shape,
  color,
  style,
}: ActivityIconProps) {
  const { mode } = useAppTheme();
  const activeShape = useActivityIconShape();
  const resolvedShape = shape ?? activeShape;
  const resolvedSize = size ?? (variant === "inline" ? 18 : 38);
  const { icon: Glyph, category } = ACTIVITY_META[activity];
  const palette = ACTIVITY_CATEGORY_COLORS[category][mode];

  if (variant === "inline") {
    return (
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        aria-hidden={Platform.OS === "web" ? true : undefined}
        style={[{ alignItems: "center", justifyContent: "center", flexShrink: 0 }, style]}
      >
        <Glyph size={glyphSize ?? resolvedSize} color={color ?? palette.fg} weight="fill" />
      </View>
    );
  }

  const isCircle = resolvedShape === "circle";
  const resolvedGlyphSize =
    glyphSize ?? Math.round(resolvedSize * (isCircle ? 0.5 : 0.55));
  const containerStyle: ViewStyle = {
    width: resolvedSize,
    height: resolvedSize,
    borderRadius: isCircle ? resolvedSize / 2 : Math.round(resolvedSize * 0.28),
    ...(isCircle ? null : { borderCurve: "continuous" as const }),
    backgroundColor: variant === "solid" ? palette.fg : palette.bg,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  };

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden={Platform.OS === "web" ? true : undefined}
      style={[containerStyle, style]}
    >
      <Glyph
        size={resolvedGlyphSize}
        color={color ?? (variant === "solid" ? palette.solidFg : palette.fg)}
        weight="fill"
      />
    </View>
  );
}
