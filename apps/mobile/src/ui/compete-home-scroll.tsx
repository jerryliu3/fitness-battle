import { type ReactNode, useEffect, useMemo, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SHELL_SPACING } from "@fitness-battle/shared";
import { useThemeColors } from "../theme";
import { EmberLaunchStage, useEmberRefresh } from "./ember-refresh-scroll";

/**
 * Full-screen parallax scroller for Compete Home:
 * leaves the transparent globe window unblocked for Mapbox gestures while scrolling
 * the opaque events sheet smoothly over it at 120fps on a single continuous scroll axis.
 */
export function CompeteHomeScroll({
  scrollOffset,
  pullOffset,
  globeWindowHeight,
  onHeaderHeightChange,
  onRefresh,
  header,
  children,
}: {
  scrollOffset: SharedValue<number>;
  pullOffset: SharedValue<number>;
  globeWindowHeight: number;
  onHeaderHeightChange?: (height: number) => void;
  onRefresh: () => Promise<unknown>;
  header: ReactNode;
  children: ReactNode;
}) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [headerHeight, setHeaderHeight] = useState(72);
  const [innerHeight, setInnerHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(windowHeight);

  const openTop = SHELL_SPACING.md + headerHeight + SHELL_SPACING.section + globeWindowHeight;
  const bottomPad = Math.max(140, insets.bottom + 100);
  const totalContentHeight = innerHeight > 0 ? innerHeight + bottomPad : 0;
  const maxScroll = Math.max(0, openTop + totalContentHeight - viewportHeight);

  const openTopSV = useSharedValue(openTop);
  const maxScrollSV = useSharedValue(maxScroll);
  const {
    applyPull,
    endPull,
    busy,
    reveal,
    width: refreshWidth,
    aperture,
    launch,
    impact,
    bob,
    exit,
    reduced,
  } = useEmberRefresh({ onRefresh, screen: "compete", pullOffset });
  useEffect(() => {
    openTopSV.value = openTop;
    maxScrollSV.value = maxScroll;
    refreshWidth.value = windowWidth;
  }, [openTop, maxScroll, windowWidth, openTopSV, maxScrollSV, refreshWidth]);

  const dragStartY = useSharedValue(0);
  const dragOriginScroll = useSharedValue(0);
  const pullingSheet = useSharedValue(false);
  const pullingHeader = useSharedValue(false);

  useAnimatedReaction(
    () => maxScrollSV.value,
    (limit) => {
      if (scrollOffset.value > limit) {
        scrollOffset.value = limit;
      }
    },
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-8, 8])
        .failOffsetX([-20, 20])
        .onStart((event) => {
          "worklet";
          cancelAnimation(scrollOffset);
          dragStartY.value = event.absoluteY;
          dragOriginScroll.value = scrollOffset.value;
          pullingSheet.value = false;
        })
        .onUpdate((event) => {
          "worklet";
          const deltaY = event.absoluteY - dragStartY.value;
          const rawScroll = dragOriginScroll.value - deltaY;
          if (busy.value) {
            scrollOffset.value = Math.max(0, Math.min(maxScrollSV.value, rawScroll));
            return;
          }
          if (rawScroll >= 0) {
            if (pullingSheet.value) applyPull(0);
            scrollOffset.value = Math.min(maxScrollSV.value, rawScroll);
          } else {
            scrollOffset.value = 0;
            pullingSheet.value = true;
            applyPull(-rawScroll);
          }
        })
        .onFinalize((event, success) => {
          "worklet";
          if (pullingSheet.value) {
            pullingSheet.value = false;
            endPull(success);
            return;
          }
          if (busy.value) return;
          const limit = maxScrollSV.value;
          if (limit <= 0) return;
          scrollOffset.value = withDecay({
            velocity: -event.velocityY,
            deceleration: 0.998,
            clamp: [0, limit],
          });
        }),
    [applyPull, busy, dragOriginScroll, dragStartY, endPull, maxScrollSV, pullingSheet, scrollOffset],
  );

  const headerPull = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([8, 999])
        .failOffsetX([-20, 20])
        .onStart((event) => {
          "worklet";
          if (busy.value || scrollOffset.value > 0.5) return;
          dragStartY.value = event.absoluteY;
          pullingHeader.value = true;
        })
        .onUpdate((event) => {
          "worklet";
          if (!pullingHeader.value || busy.value || scrollOffset.value > 0.5) return;
          applyPull(event.absoluteY - dragStartY.value);
        })
        .onFinalize((_event, success) => {
          "worklet";
          if (!pullingHeader.value) return;
          pullingHeader.value = false;
          endPull(success);
        }),
    [applyPull, busy, dragStartY, endPull, pullingHeader, scrollOffset],
  );

  const headerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -scrollOffset.value + reveal.value }],
  }));

  const sheetContainerStyle = useAnimatedStyle(() => ({
    top: Math.max(0, openTopSV.value - scrollOffset.value + reveal.value),
  }));

  const sheetContentStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.max(0, scrollOffset.value - openTopSV.value) }],
  }));

  return (
    <View
      pointerEvents="box-none"
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.height);
        if (Math.abs(next - viewportHeight) > 1) setViewportHeight(next);
        refreshWidth.value = event.nativeEvent.layout.width;
      }}
      style={{ flex: 1 }}
    >
      <Animated.View
        pointerEvents="none"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          {
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            overflow: "hidden",
            zIndex: 2,
          },
          aperture,
        ]}
      >
        <EmberLaunchStage
          reveal={reveal}
          launch={launch}
          impact={impact}
          bob={bob}
          exit={exit}
          width={refreshWidth}
          reduced={reduced}
        />
      </Animated.View>

      <GestureDetector gesture={headerPull}>
        <Animated.View
          pointerEvents="auto"
          onLayout={(event) => {
            const next = Math.round(event.nativeEvent.layout.height);
            if (Math.abs(next - headerHeight) > 1) {
              setHeaderHeight(next);
              onHeaderHeightChange?.(next);
            }
          }}
          style={[
            {
              position: "absolute",
              top: SHELL_SPACING.md,
              left: SHELL_SPACING.page,
              right: SHELL_SPACING.page,
              zIndex: 2,
              backgroundColor: "transparent",
            },
            headerStyle,
          ]}
        >
          {header}
        </Animated.View>
      </GestureDetector>

      <GestureDetector gesture={pan}>
        <Animated.View
          pointerEvents="auto"
          style={[
            {
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 3,
              backgroundColor: c.paper,
              overflow: "hidden",
            },
            sheetContainerStyle,
          ]}
        >
          <Animated.View
            style={[
              {
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                paddingHorizontal: SHELL_SPACING.page,
                paddingBottom: bottomPad,
              },
              sheetContentStyle,
            ]}
          >
            <View
              onLayout={(event) => {
                const next = Math.round(event.nativeEvent.layout.height);
                if (Math.abs(next - innerHeight) > 1) setInnerHeight(next);
              }}
            >
              {children}
            </View>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
