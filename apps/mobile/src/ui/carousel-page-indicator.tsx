import { Animated, View } from "react-native";
import { HOME_DECK_INDICATOR } from "@fitness-battle/shared";
import { useThemeColors } from "../theme";

/**
 * Equidistant dot-and-pill progress indicator for horizontal carousels.
 * Piecewise-interpolates scrollX against card snap offsets so the active gold pill
 * centers on each dot with balanced gaps to neighbors.
 */
export function CarouselPageIndicator({
  count,
  page,
  scrollX,
  offsets,
  accessibilityLabel,
}: {
  count: number;
  page: number;
  scrollX: Animated.Value;
  offsets: readonly number[];
  accessibilityLabel?: string;
}) {
  const c = useThemeColors();
  if (count <= 1 || offsets.length < 2) return null;

  const dotOffset = (HOME_DECK_INDICATOR.pillWidth - HOME_DECK_INDICATOR.dotSize) / 2;
  const outputRange = offsets.map((_, index) => index * HOME_DECK_INDICATOR.step);

  return (
    <View
      accessibilityLabel={accessibilityLabel ?? `Item ${Math.min(page + 1, count)} of ${count}`}
      style={{
        justifyContent: "center",
        alignItems: "center",
        height: 12,
        marginTop: -12,
      }}
    >
      <View
        style={{
          position: "relative",
          height: HOME_DECK_INDICATOR.dotSize,
          width: HOME_DECK_INDICATOR.pillWidth + (count - 1) * HOME_DECK_INDICATOR.step,
        }}
      >
        {Array.from({ length: count }, (_, index) => (
          <View
            key={index}
            style={{
              position: "absolute",
              top: 0,
              left: dotOffset + index * HOME_DECK_INDICATOR.step,
              width: HOME_DECK_INDICATOR.dotSize,
              height: HOME_DECK_INDICATOR.dotSize,
              borderRadius: HOME_DECK_INDICATOR.dotSize / 2,
              backgroundColor: c.brandSilver,
              opacity: 0.65,
            }}
          />
        ))}
        <Animated.View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: HOME_DECK_INDICATOR.pillWidth,
            height: HOME_DECK_INDICATOR.dotSize,
            borderRadius: HOME_DECK_INDICATOR.dotSize / 2,
            backgroundColor: c.gold,
            transform: [
              {
                translateX: scrollX.interpolate({
                  inputRange: [...offsets],
                  outputRange,
                  extrapolate: "clamp",
                }),
              },
            ],
          }}
        />
      </View>
    </View>
  );
}
