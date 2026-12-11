import { useRef } from "react";
import type { GestureResponderEvent, LayoutChangeEvent } from "react-native";

export function useReplayScrubber({
  enabled,
  onSeek,
  onStart,
  onEnd,
}: {
  enabled: boolean;
  onSeek: (progress: number) => void;
  onStart: () => void;
  onEnd: () => void;
}) {
  const width = useRef(0);
  const left = useRef(0);
  const seek = (event: GestureResponderEvent) => {
    const fraction = (event.nativeEvent.pageX - left.current) / width.current;
    if (Number.isFinite(fraction)) onSeek(Math.max(0, Math.min(1, fraction)));
  };

  return {
    onLayout: (event: LayoutChangeEvent) => { width.current = event.nativeEvent.layout.width; },
    onStartShouldSetResponder: () => enabled && width.current > 0,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (event: GestureResponderEvent) => {
      left.current = event.nativeEvent.pageX - event.nativeEvent.locationX;
      onStart();
      seek(event);
    },
    onResponderMove: seek,
    onResponderRelease: (event: GestureResponderEvent) => {
      seek(event);
      onEnd();
    },
    onResponderTerminate: onEnd,
  };
}
