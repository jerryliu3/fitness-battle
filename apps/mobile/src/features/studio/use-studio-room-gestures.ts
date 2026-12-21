import { useCallback, useMemo, type MutableRefObject } from "react";
import { Gesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";

const ZOOM_OUT_TAP_MAX_DISTANCE = 14;
const ROOM_PAGE_SWIPE_PX = 36;

/** Pan to change deck page vs tap to zoom the room back out — never both. */
export function useStudioRoomGestures({
  pageIndexRef,
  zoomedRef,
  goToPage,
  zoomOut,
  verticalScroll,
}: {
  pageIndexRef: MutableRefObject<number>;
  zoomedRef: MutableRefObject<boolean>;
  goToPage: (next: number, zoom?: boolean) => void;
  zoomOut: () => void;
  verticalScroll: ReturnType<typeof Gesture.Native>;
}) {
  const roomZoomOutTap = useMemo(
    () => Gesture.Tap()
      .maxDuration(280)
      .maxDistance(ZOOM_OUT_TAP_MAX_DISTANCE)
      .onEnd((_event, success) => {
        if (success) scheduleOnRN(zoomOut);
      }),
    [zoomOut],
  );

  const pageFromSwipe = useCallback((delta: number) => {
    goToPage(pageIndexRef.current + delta, zoomedRef.current);
  }, [goToPage, pageIndexRef, zoomedRef]);

  const sceneGestures = useMemo(
    () => Gesture.Exclusive(
      Gesture.Pan()
        .activeOffsetX([-20, 20])
        .failOffsetY([-12, 12])
        .simultaneousWithExternalGesture(verticalScroll)
        .onEnd((event, success) => {
          if (!success || Math.abs(event.translationX) <= ROOM_PAGE_SWIPE_PX) return;
          const delta = event.translationX < 0 ? 1 : -1;
          scheduleOnRN(pageFromSwipe, delta);
        }),
      roomZoomOutTap,
    ),
    [pageFromSwipe, roomZoomOutTap, verticalScroll],
  );

  return { roomZoomOutTap, sceneGestures, zoomOutTapMaxDistance: ZOOM_OUT_TAP_MAX_DISTANCE };
}
