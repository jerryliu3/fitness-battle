import { useMemo, type ReactNode } from "react";
import { PanResponder, View, type StyleProp, type ViewStyle } from "react-native";

/** Keep parent ScrollViews from stealing pans while orbiting the crew WebView scene. */
export function CrewVenueGestureShell({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const panHandlers = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          Math.hypot(gesture.dx, gesture.dy) > 4,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: () => {},
      }).panHandlers,
    [],
  );
  return (
    <View style={style} collapsable={false} {...panHandlers}>
      {children}
    </View>
  );
}