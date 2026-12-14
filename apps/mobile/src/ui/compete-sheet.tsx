import { useCompetitionSheetHeight } from "./competition-sheet-height";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme, useThemeColors } from "../theme";
import { MaterialPanel } from "./material-panel";
import { textStyle } from "./section";
import { useReducedMotion } from "./use-reduced-motion";

const FlipLayer = createContext<(flipping: boolean) => void>(() => {});
export const useCompeteFlipLayer = () => useContext(FlipLayer);

/** Moving the sheet changes coverage without resizing the retained field. */
export function CompeteSheet({
  children,
  expandRequest,
  snapRequest,
  active,
  overview,
  scrollable = true,
  defaultIndex = 0,
  fixedDock = false,
  bottomInset = 0,
  fullPageTitle,
  backLabel = "Back",
  onFullPageBack,
  onIndexChange,
}: {
  children: ReactNode;
  expandRequest: number;
  snapRequest?: { index: 0 | 1 | 2; seq: number } | null;
  active: boolean;
  overview?: ReactNode;
  scrollable?: boolean;
  defaultIndex?: 0 | 1 | 2;
  fixedDock?: boolean;
  bottomInset?: number;
  fullPageTitle?: string;
  backLabel?: string;
  onFullPageBack?: () => void;
  onIndexChange?: (index: 0 | 1 | 2) => void;
}) {
  const [flipping, setFlipping] = useState(false);
  const { mode } = useAppTheme();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const hasDock = bottomInset > 0;
  const safeBottom = hasDock ? 0 : insets.bottom;
  const maximum = Math.max(160, height - insets.top - bottomInset);
  const [controlsHeight, setControlsHeight] = useState(76);
  const headingHeight = (fixedDock ? 0 : 44) + (overview ? controlsHeight : 0);
  const minimum = hasDock ? 0 : Math.min(maximum, headingHeight + safeBottom);
  const { setMinimum } = useCompetitionSheetHeight();
  useEffect(() => { if (active) setMinimum(minimum); }, [active, minimum, setMinimum]);
  const middle = Math.max(minimum, maximum * (hasDock ? 0.72 : 0.42));
  const bodyHeight = Math.max(120, maximum - headingHeight - 44);
  const scrollPaddingBottom = safeBottom + 48;
  const [index, setIndex] = useState<0 | 1 | 2>(defaultIndex);
  const initialStops = [maximum - minimum, maximum - middle, 0];
  const stops = useSharedValue(initialStops);
  const target = useSharedValue<number>(defaultIndex);
  const offset = useSharedValue(initialStops[defaultIndex]);
  const partialDrawerH = Math.round(maximum * 0.42);
  const fullDrawerH = Math.max(220, height - insets.top - controlsHeight - 62);
  const initialDockStops = [0, partialDrawerH, fullDrawerH];
  const dockStops = useSharedValue(initialDockStops);
  const drawerHeight = useSharedValue(initialDockStops[defaultIndex]);
  const drawerDrag = useSharedValue<{ origin: number; y: number } | null>(null);
  const scrollY = useSharedValue(0);
  const drag = useSharedValue<{ origin: number; y: number; limit: number; threshold: number } | null>(null);
  const deferredSnap = useSharedValue(false);
  const duration = useReducedMotion() ? 0 : 280;

  const commitIndex = (next: number) => {
    const clamped = (next === 0 || next === 1 || next === 2 ? next : 0) as 0 | 1 | 2;
    setIndex(clamped);
    onIndexChange?.(clamped);
  };

  const snap = (next: number, duration: number) => {
    "worklet";
    target.value = next;
    if (fixedDock) {
      if (drawerDrag.value) {
        deferredSnap.value = true;
        return;
      }
      drawerHeight.value = withTiming(dockStops.value[next], { duration });
      scheduleOnRN(commitIndex, next);
      return;
    }
    if (drag.value) {
      deferredSnap.value = true;
      return;
    }
    offset.value = withTiming(stops.value[next], { duration });
    scheduleOnRN(commitIndex, next);
  };
  // Refresh the stops without stealing the position from an in-progress drag.
  useEffect(() => {
    scheduleOnUI((collapsed, partial, nextPartialH, nextFullH) => {
      "worklet";
      dockStops.value = [0, nextPartialH, nextFullH];
      if (fixedDock && !drawerDrag.value) {
        drawerHeight.value = withTiming(dockStops.value[target.value], { duration });
      }
      if (stops.value[0] === collapsed && stops.value[1] === partial) return;
      stops.value = [collapsed, partial, 0];
      if (!drag.value) offset.value = withTiming(stops.value[target.value], { duration });
    }, maximum - minimum, maximum - middle, partialDrawerH, fullDrawerH);
  }, [maximum, minimum, middle, partialDrawerH, fullDrawerH, fixedDock, stops, dockStops, drag, drawerDrag, offset, drawerHeight, target, duration]);
  useEffect(() => { if (active) scheduleOnUI(snap, defaultIndex, duration); }, [active, defaultIndex]);
  useEffect(() => { if (expandRequest) scheduleOnUI(snap, 2, duration); }, [expandRequest]);
  useEffect(() => {
    if (snapRequest && active) scheduleOnUI(snap, snapRequest.index, duration);
  }, [snapRequest?.seq, active]);

  const createSheetPan = (threshold: number, fromTopOnly = false) => Gesture.Pan()
    .enabled(active)
    .maxPointers(1)
    .activeOffsetY(fromTopOnly ? threshold : [-threshold, threshold])
    .failOffsetX([-threshold, threshold])
    .onStart(event => {
      "worklet";
      // The snap and drag share a UI-thread value. Taking over never writes a
      // fallback position, and absoluteY stays stable as the handle moves.
      if (drag.value) return;
      if (fromTopOnly && target.value === 2 && scrollY.value > 2) return;
      cancelAnimation(offset);
      const origin = offset.value;
      drag.value = { origin, y: event.absoluteY, limit: Math.max(origin, stops.value[0]), threshold };
    })
    .onUpdate(event => {
      "worklet";
      const start = drag.value;
      if (start?.threshold !== threshold) return;
      if (fromTopOnly && target.value === 2 && event.translationY <= 0 && offset.value <= 0) return;
      offset.value = Math.max(0, Math.min(start.limit, start.origin + event.absoluteY - start.y));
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
      if (success) snap(target.value === 2 ? 1 : target.value + 1, duration);
    }),
  );
  const fullHeaderPan = createSheetPan(5);
  const overviewPan = createSheetPan(8);
  const bodyPullPan = createSheetPan(10, index === 2);
  const nativeScroll = typeof Gesture.Native === "function" ? Gesture.Native() : null;
  const bodyGesture = nativeScroll && typeof Gesture.Simultaneous === "function"
    ? Gesture.Simultaneous(bodyPullPan, nativeScroll)
    : bodyPullPan;
  const isFullPage = active && index === 2 && height > 260;
  const position = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  const viewport = useAnimatedStyle(() => ({ height: Math.max(height > 260 ? 80 : 0, maximum - offset.value - (isFullPage ? 49 : headingHeight)) }));
  const dockDrawerStyle = useAnimatedStyle(() => ({ height: drawerHeight.value, overflow: "hidden" }));
  if (fixedDock) {
    const isFull = index === 2 && height > 260;
    const dockRadius = isFull ? 0 : 26;
    const dockBg = mode === "dark" ? "rgba(18, 22, 28, 0.52)" : "rgba(255, 255, 255, 0.72)";
    const drawerBg = isFull ? c.paper : "transparent";
    const dockBorder = mode === "dark" ? "rgba(255, 255, 255, 0.18)" : "rgba(20, 43, 59, 0.10)";
    const collapsedBottom = Math.max(safeBottom, 8);
    const makeDockPan = (threshold: number, pullDownFromTopOnly = false) => Gesture.Pan()
      .enabled(active)
      .maxPointers(1)
      .activeOffsetY(pullDownFromTopOnly ? [threshold, threshold] : [-threshold, threshold])
      .failOffsetX([-threshold, threshold])
      .onStart((event) => {
        "worklet";
        if (drawerDrag.value) return;
        if (pullDownFromTopOnly && target.value === 2 && scrollY.value > 2) return;
        cancelAnimation(drawerHeight);
        drawerDrag.value = { origin: drawerHeight.value, y: event.absoluteY };
      })
      .onUpdate((event) => {
        "worklet";
        const start = drawerDrag.value;
        if (!start) return;
        if (pullDownFromTopOnly && target.value === 2 && event.translationY <= 0 && drawerHeight.value >= dockStops.value[2]) return;
        const nextH = start.origin + (start.y - event.absoluteY);
        drawerHeight.value = Math.max(0, Math.min(dockStops.value[2], nextH));
      })
      .onEnd((event, success) => {
        "worklet";
        if (!drawerDrag.value) return;
        drawerDrag.value = null;
        const projected = drawerHeight.value - event.velocityY * 0.12;
        const points = dockStops.value;
        const next = success && !deferredSnap.value
          ? points.reduce((best, value, i) => Math.abs(value - projected) < Math.abs(points[best] - projected) ? i : best, 0)
          : target.value;
        deferredSnap.value = false;
        snap(next, duration);
      });
    const dockGrip = Gesture.Race(
      makeDockPan(5),
      Gesture.Tap().enabled(active).maxDistance(5).onEnd((_, success) => {
        "worklet";
        if (success) snap(target.value === 2 ? 1 : target.value + 1, duration);
      }),
    );
    const dockOverviewPan = makeDockPan(8);
    const dockBodyGesture = isFull && nativeScroll && typeof Gesture.Simultaneous === "function"
      ? Gesture.Simultaneous(makeDockPan(10, true), nativeScroll)
      : makeDockPan(8);
    return <View
      pointerEvents={active ? "box-none" : "none"}
      style={{
        position: "absolute",
        top: isFull ? 0 : undefined,
        left: isFull ? 0 : 10,
        right: isFull ? 0 : 10,
        bottom: isFull ? 0 : collapsedBottom,
        zIndex: 30,
        backgroundColor: isFull ? c.paper : "transparent",
        paddingTop: isFull ? insets.top : 0,
        paddingBottom: isFull ? safeBottom : 0,
        borderRadius: dockRadius,
        borderWidth: isFull ? 0 : 1,
        borderColor: dockBorder,
        overflow: "hidden",
      }}
    >
      {!isFull ? (
        <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
          <MaterialPanel style={StyleSheet.absoluteFill} fallbackColor={dockBg} cornerRadius={dockRadius} />
        </View>
      ) : null}
      <Animated.View style={[{ backgroundColor: drawerBg, borderBottomWidth: index > 0 ? 1 : 0, borderBottomColor: c.line }, dockDrawerStyle]}>
        {isFull ? (
          <GestureDetector gesture={makeDockPan(5)}>
            <View style={{ minHeight: 46, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: c.line, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={backLabel}
                hitSlop={8}
                onPress={() => scheduleOnUI(snap, 1, duration)}
                style={({ pressed }) => ({ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 12, opacity: pressed ? 0.65 : 1 })}
              >
                <Text style={[textStyle("row"), { color: c.ink }]}>← {backLabel}</Text>
              </Pressable>
              {fullPageTitle ? (
                <Text numberOfLines={1} style={[textStyle("label"), { flex: 1, textAlign: "right", color: c.ink }]}>
                  {fullPageTitle}
                </Text>
              ) : null}
            </View>
          </GestureDetector>
        ) : (
          <GestureDetector gesture={dockGrip}>
            <View
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel="Competition sheet height"
              accessibilityValue={{ text: ["Minimized", "Partially expanded", "Fully expanded"][index] }}
              accessibilityActions={[{ name: "increment", label: "Expand" }, { name: "decrement", label: "Minimize" }]}
              onAccessibilityAction={event => scheduleOnUI((step) => {
                "worklet";
                snap(Math.max(0, Math.min(2, target.value + step)), duration);
              }, event.nativeEvent.actionName === "increment" ? 1 : -1)}
              style={{ height: 32, alignItems: "center", justifyContent: "center" }}
            >
              <View style={{ width: 40, height: 4, borderRadius: 4, backgroundColor: c.muted }} />
            </View>
          </GestureDetector>
        )}
        <GestureDetector gesture={dockBodyGesture}>
          <Animated.ScrollView
            showsVerticalScrollIndicator={false}
            scrollEnabled={isFull || height <= 260}
            scrollEventThrottle={16}
            onScroll={isFull ? (event) => { scrollY.value = event.nativeEvent.contentOffset.y; } : undefined}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16, paddingTop: isFull ? 16 : 6 }}
          >
            {children}
          </Animated.ScrollView>
        </GestureDetector>
      </Animated.View>
      <GestureDetector gesture={dockOverviewPan}>
        <View onLayout={event => setControlsHeight(Math.ceil(event.nativeEvent.layout.height))} style={{ paddingHorizontal: 14, paddingTop: 6, paddingBottom: 6 }}>
          {overview}
        </View>
      </GestureDetector>
    </View>;
  }
  return <>
    {isFullPage && insets.top > 0 && (
      <View
        pointerEvents="none"
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top + 2, backgroundColor: c.paper, zIndex: 29 }}
      />
    )}
    <Animated.View
      pointerEvents={active ? "auto" : "none"}
      accessibilityElementsHidden={!active}
      style={[
        {
          position: "absolute",
          left: 0,
          right: 0,
          bottom: bottomInset,
          height: maximum,
          zIndex: flipping ? 100 : 30,
          backgroundColor: isFullPage ? c.paper : c.card,
          borderTopWidth: isFullPage ? 0 : 1,
          borderColor: c.line,
          borderTopLeftRadius: isFullPage ? 0 : 24,
          borderTopRightRadius: isFullPage ? 0 : 24,
          overflow: flipping ? "visible" : "hidden",
        },
        position,
      ]}
    >
      {/* A local root also supports callers rendered inside Android modals. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        {isFullPage ? (
          <GestureDetector gesture={fullHeaderPan}>
            <View style={{ minHeight: 48, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: c.line, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={backLabel}
                hitSlop={8}
                onPress={onFullPageBack ?? (() => scheduleOnUI(snap, 1, duration))}
                style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 12, opacity: pressed ? 0.65 : 1 })}
              >
                <Text style={[textStyle("row"), { color: c.ink }]}>← {backLabel}</Text>
              </Pressable>
              {fullPageTitle ? (
                <Text numberOfLines={1} style={[textStyle("label"), { flex: 1, textAlign: "right", color: c.ink }]}>
                  {fullPageTitle}
                </Text>
              ) : null}
            </View>
          </GestureDetector>
        ) : (!hasDock || index !== 0) ? (
          <GestureDetector gesture={grip}>
            <View
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel="Competition sheet height"
              accessibilityValue={{ text: ["Minimized", "Partially expanded", "Fully expanded"][index] }}
              accessibilityActions={[{ name: "increment", label: "Expand" }, { name: "decrement", label: "Minimize" }]}
              onAccessibilityAction={event => scheduleOnUI((step) => {
                "worklet";
                snap(Math.max(0, Math.min(2, target.value + step)), duration);
              }, event.nativeEvent.actionName === "increment" ? 1 : -1)}
              style={{ height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <View style={{ width: 40, height: 4, borderRadius: 4, backgroundColor: c.muted }} />
            </View>
          </GestureDetector>
        ) : null}
        {overview && !isFullPage && (
          <GestureDetector gesture={overviewPan}>
            <View onLayout={event => setControlsHeight(Math.ceil(event.nativeEvent.layout.height))} style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
              {overview}
            </View>
          </GestureDetector>
        )}
        <GestureDetector gesture={bodyGesture}>
          <Animated.ScrollView
            showsVerticalScrollIndicator={false}
            removeClippedSubviews={false}
            style={[{ overflow: flipping ? "visible" : "hidden", zIndex: flipping ? 1 : 0, flexGrow: 0, flexShrink: 0 }, viewport]}
            nestedScrollEnabled
            scrollEnabled={active && scrollable && !flipping && (height <= 260 || index === 2)}
            scrollEventThrottle={16}
            onScroll={height > 260 ? (event) => {
              scrollY.value = event.nativeEvent.contentOffset.y;
            } : undefined}
            contentContainerStyle={{ padding: 20, paddingTop: isFullPage ? 16 : 4, paddingBottom: scrollPaddingBottom, minHeight: bodyHeight }}
          >
            <FlipLayer.Provider value={setFlipping}>{children}</FlipLayer.Provider>
          </Animated.ScrollView>
        </GestureDetector>
      </GestureHandlerRootView>
    </Animated.View>
  </>;
}
