import { useRef, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

/** While the crew scene is touched, parent Field scroll should stay still (see AthleteCrest). */
export function CrewVenueGestureShell({
  children,
  style,
  onParentScrollLock,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onParentScrollLock?: (locked: boolean) => void;
}) {
  const lock = useRef(onParentScrollLock);
  lock.current = onParentScrollLock;
  const setLock = (held: boolean) => lock.current?.(held);
  return (
    <View
      style={style}
      collapsable={false}
      onTouchStart={() => setLock(true)}
      onTouchEnd={() => setLock(false)}
      onTouchCancel={() => setLock(false)}
    >
      {children}
    </View>
  );
}