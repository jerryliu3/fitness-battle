import { useCompetitionSheetHeight } from "./competition-sheet-height";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "../theme";
import { useReducedMotion } from "./use-reduced-motion";

const FlipLayer = createContext<(flipping: boolean) => void>(() => {});
export const useCompeteFlipLayer = () => useContext(FlipLayer);

/** Moving the sheet changes coverage without resizing the retained field. */
export function CompeteSheet({ children, expandRequest, active, overview, scrollable = true, defaultIndex = 0, bottomInset = 0 }: { children: ReactNode; expandRequest: number; active: boolean; overview?: ReactNode; scrollable?: boolean; defaultIndex?: 0 | 1 | 2; bottomInset?: number }) {
  const [flipping, setFlipping] = useState(false);
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const hasDock = bottomInset > 0;
  const safeBottom = hasDock ? 0 : insets.bottom;
  const maximum = Math.max(160, height - insets.top - bottomInset);
  const [controlsHeight, setControlsHeight] = useState(76);
  const headingHeight = 44 + (overview ? controlsHeight : 0);
  const minimum = hasDock ? 0 : Math.min(maximum, headingHeight + safeBottom);
  const { setMinimum } = useCompetitionSheetHeight();
  useEffect(() => { if (active) setMinimum(minimum); }, [active, minimum, setMinimum]);
  const middle = Math.max(minimum, maximum * .42);
  const bodyHeight = Math.max(120, maximum - headingHeight - 44);
  const scrollPaddingBottom = safeBottom + 48;
  const [index, setIndex] = useState<number>(defaultIndex);
  const initialStops = [maximum - minimum, maximum - middle, 0];
  const stops = useSharedValue(initialStops);
  const target = useSharedValue<number>(defaultIndex);
  const offset = useSharedValue(initialStops[defaultIndex]);
  const drag = useSharedValue<{ origin: number; y: number; limit: number; threshold: number } | null>(null);
  const deferredSnap = useSharedValue(false);
  const duration = useReducedMotion() ? 0 : 280;

  const snap = (next: number, duration: number) => {
    "worklet";
    target.value = next;
    if (drag.value) {
      deferredSnap.value = true;
      return;
    }
    offset.value = withTiming(stops.value[next], { duration });
    scheduleOnRN(setIndex, next);
  };
  // Refresh the stops without stealing the position from an in-progress drag.
  useEffect(() => {
    scheduleOnUI((collapsed, partial) => {
      "worklet";
      if (stops.value[0] === collapsed && stops.value[1] === partial) return;
      stops.value = [collapsed, partial, 0];
      if (!drag.value) offset.value = withTiming(stops.value[target.value], { duration });
    }, maximum - minimum, maximum - middle);
  }, [maximum, minimum, middle, stops, drag, offset, target, duration]);
  useEffect(() => { if (active) scheduleOnUI(snap, defaultIndex, duration); }, [active, defaultIndex]);
  useEffect(() => { if (expandRequest) scheduleOnUI(snap, 2, duration); }, [expandRequest]);

  const createSheetPan = (threshold: number) => Gesture.Pan()
    .enabled(active)
    .maxPointers(1)
    .activeOffsetY([-threshold, threshold])
    .failOffsetX([-threshold, threshold])
    .onStart(event => {
      "worklet";
      // The snap and drag share a UI-thread value. Taking over never writes a
      // fallback position, and absoluteY stays stable as the handle moves.
      if (drag.value) return;
      cancelAnimation(offset);
      const origin = offset.value;
      drag.value = { origin, y: event.absoluteY, limit: Math.max(origin, stops.value[0]), threshold };
    })
    .onUpdate(event => {
      "worklet";
      const start = drag.value;
      if (start?.threshold === threshold) offset.value = Math.max(0, Math.min(start.limit, start.origin + event.absoluteY - start.y));
    })
    .onEnd((event, success) => {
      "worklet";
      if (drag.value?.threshold !== threshold) return;
      drag.value = null;
      const projected = offset.value + event.velocityY * .1;
      const points = stops.value;
      const next = success && !deferredSnap.value
        ? points.reduce((best, value, i) => Math.abs(value - projected) < Math.abs(points[best] - projected) ? i : best, 0)
        : target.value;
      deferredSnap.value = false;
      snap(next, duration);
    });
  const grip = Gesture.Race(
    createSheetPan(5),
    Gesture.Tap().enabled(active).maxDistance(5).onEnd((_, success) => {
      "worklet";
      if (success) snap(target.value === 2 ? 1 : 2, duration);
    }),
  );
  const overviewPan = createSheetPan(8);
  const position = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  const viewport = useAnimatedStyle(() => ({ height: Math.max(0, maximum - offset.value - headingHeight) }));
  return <Animated.View pointerEvents={active ? "auto" : "none"} accessibilityElementsHidden={!active} style={[{ position: "absolute", left: 0, right: 0, bottom: bottomInset, height: maximum, zIndex: flipping ? 100 : 30, backgroundColor: c.card, borderTopWidth: 1, borderColor: c.line, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: flipping ? "visible" : "hidden" }, position]}>
    {/* A local root also supports callers rendered inside Android modals. */}
    <GestureHandlerRootView style={{ flex: 1 }}>
      {(!hasDock || index !== 0) && <GestureDetector gesture={grip}><View accessible accessibilityRole="adjustable" accessibilityLabel="Competition sheet height" accessibilityValue={{ text: ["Minimized", "Partially expanded", "Fully expanded"][index] }} accessibilityActions={[{ name: "increment", label: "Expand" }, { name: "decrement", label: "Minimize" }]} onAccessibilityAction={event => scheduleOnUI((step) => {
        "worklet";
        snap(Math.max(0, Math.min(2, target.value + step)), duration);
      }, event.nativeEvent.actionName === "increment" ? 1 : -1)} style={{ height: 44, alignItems: "center", justifyContent: "center" }}><View style={{ width: 40, height: 4, borderRadius: 4, backgroundColor: c.muted }} /></View></GestureDetector>}
      {overview && <GestureDetector gesture={overviewPan}><View onLayout={event => setControlsHeight(Math.ceil(event.nativeEvent.layout.height))} style={{ paddingHorizontal: 16, paddingBottom: 8 }}>{overview}</View></GestureDetector>}
      <Animated.ScrollView removeClippedSubviews={false} style={[{ overflow: flipping ? "visible" : "hidden", zIndex: flipping ? 1 : 0, flexGrow: 0, flexShrink: 0 }, viewport]} nestedScrollEnabled scrollEnabled={active && scrollable && !flipping} contentContainerStyle={{ padding: 20, paddingTop: 4, paddingBottom: scrollPaddingBottom, minHeight: bodyHeight }}><FlipLayer.Provider value={setFlipping}>{children}</FlipLayer.Provider></Animated.ScrollView>
    </GestureHandlerRootView>
  </Animated.View>;
}
