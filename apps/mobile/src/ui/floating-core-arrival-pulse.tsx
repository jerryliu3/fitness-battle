import { useEffect, useRef } from "react";
import { Animated, Easing } from "react-native";

export function FloatingCoreArrivalPulse({
  x,
  y,
  radius,
  trigger,
  reduced,
}: {
  x: number;
  y: number;
  radius: number;
  trigger: number;
  reduced: boolean;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced || trigger <= 0) return;
    progress.setValue(0);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 680,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [trigger, reduced, progress]);

  if (reduced || trigger <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }

  const size = Math.max(48, Math.round(radius * 2.4));
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 2.9] });
  const opacity = progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.95, 0.8, 0] });

  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute",
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 4,
        borderColor: "#FFBC13",
        opacity,
        transform: [{ scale }],
      }}
    />
  );
}
