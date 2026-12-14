import { competeCarouselNearestOffsetIndex, SHELL_SPACING } from "@fitness-battle/shared";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { Animated, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView, StyleSheet } from "react-native";

export const REGISTERED_EVENT_CARD_ASPECT = 1.15;

export function registeredEventCardWidth(availableWidth: number): number {
  const safeAvailable = Math.max(220, availableWidth);
  return Math.round(Math.min(268, Math.max(216, safeAvailable * 0.68)));
}

/** Expand page-level scroll viewports; retain the gutter inside their content. */
export const pageCarouselStyles = StyleSheet.create({
  viewport: { marginHorizontal: -SHELL_SPACING.page },
  content: { paddingHorizontal: SHELL_SPACING.page },
});

/** Shared horizontal snap-carousel controller with loop-free globe sync and scroll settle detection. */
export function useSyncedCarousel({
  snapOffsets,
  scrollRequest,
  onSettleIndex,
}: {
  snapOffsets: readonly number[];
  scrollRequest?: { index: number; seq: number } | null;
  onSettleIndex?: (index: number) => void;
}) {
  const ref = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const [page, setPage] = useState(0);
  const programmaticUntilRef = useRef(0);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestOnSettle = useRef(onSettleIndex);
  latestOnSettle.current = onSettleIndex;
  const latestOffsets = useRef(snapOffsets);
  latestOffsets.current = snapOffsets;

  useEffect(() => () => {
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
  }, []);

  useEffect(() => {
    if (!scrollRequest) return;
    const x = latestOffsets.current[scrollRequest.index] ?? 0;
    programmaticUntilRef.current = Date.now() + 520;
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    setPage(scrollRequest.index);
    ref.current?.scrollTo({ x, y: 0, animated: true });
  }, [scrollRequest?.seq, scrollRequest?.index]);

  const commitOffset = useCallback((x: number) => {
    if (Date.now() < programmaticUntilRef.current) return;
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    const idx = competeCarouselNearestOffsetIndex(x, latestOffsets.current);
    setPage(idx);
    latestOnSettle.current?.(idx);
  }, []);

  const onScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { x: scrollX } } }],
    {
      useNativeDriver: true,
      listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const x = event.nativeEvent.contentOffset.x;
        setPage(competeCarouselNearestOffsetIndex(x, latestOffsets.current));
        if (Date.now() < programmaticUntilRef.current) return;
        if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
        settleTimerRef.current = setTimeout(() => commitOffset(x), 150);
      },
    },
  );

  const onScrollEndDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.05) {
      commitOffset(event.nativeEvent.contentOffset.x);
    }
  };

  const onMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    commitOffset(event.nativeEvent.contentOffset.x);
  };

  return { ref, scrollX, page, onScroll, onScrollEndDrag, onMomentumScrollEnd };
}
