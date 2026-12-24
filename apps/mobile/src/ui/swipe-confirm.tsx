import { createThemedStyles, useThemedStyles, useThemeColors } from "../theme";
import { textStyle } from "./section";
import { playCue } from "../lib/haptics";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
  type StyleProp,
} from "react-native";
import { SHELL_TYPOGRAPHY } from "@fitness-battle/shared";

const THUMB_SIZE = 56;
const THUMB_INSET = 4;
const GRAB_WIDTH = 64;
const CONFIRM_THRESHOLD = 0.85;

export function swipeConfirmTrackHeight(fontScale: number): number {
  return Math.max(66, Math.ceil(SHELL_TYPOGRAPHY.label.lineHeight * fontScale * 2 + 12));
}

const themes = createThemedStyles((c) => ({
  track: {
    borderRadius: 36,
    backgroundColor: c.segmentTrack,
    justifyContent: "center",
    position: "relative",
    overflow: "hidden",
  },
  label: {
    ...textStyle("label"),
    color: c.ink,
    textAlign: "center",
  },
  labelMuted: {
    color: c.muted,
  },
  thumb: {
    position: "absolute",
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: c.tennis,
    justifyContent: "center",
    alignItems: "center",
  },
  thumbGlyph: {
    ...textStyle("heading"),
    color: c.textOnAction,
  },
}));

export function SwipeConfirm({
  label,
  disabledLabel,
  disabled = false,
  busy = false,
  resetKey,
  accessibilityLabel,
  onConfirm,
  style,
}: {
  label: string;
  disabledLabel?: string;
  disabled?: boolean;
  busy?: boolean;
  /** Changing this value resets swipe progress (e.g. when selection changes). */
  resetKey?: string | number;
  accessibilityLabel: string;
  onConfirm: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(themes);
  const { fontScale } = useWindowDimensions();
  const trackHeight = swipeConfirmTrackHeight(fontScale);
  const [progress, setProgress] = useState(0);
  const [width, setWidth] = useState(280);
  const detent = useRef(0);
  const dragStart = useRef(0);
  const dragging = useRef(false);

  const travel = Math.max(1, width - THUMB_SIZE - THUMB_INSET);
  const copy = disabled && disabledLabel ? disabledLabel : label;

  useEffect(() => {
    setProgress(0);
    detent.current = 0;
  }, [resetKey]);

  const updateSwipe = (distance: number) => {
    const next = Math.min(1, Math.max(0, distance) / travel);
    const step = next >= 0.85 ? 3 : next >= 0.65 ? 2 : next >= 0.35 ? 1 : 0;
    if (step > detent.current) void playCue(step === 3 ? "light" : "selection");
    detent.current = Math.max(detent.current, step);
    setProgress(next);
  };

  const finish = () => {
    if (disabled || busy) return;
    setProgress(1);
    onConfirm();
  };

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[
        s.track,
        { height: trackHeight, opacity: disabled ? 0.45 : 1 },
        style,
      ]}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: progress * width,
          right: 0,
          top: 0,
          bottom: 0,
          overflow: "hidden",
          justifyContent: "center",
        }}
      >
        <Text
          style={[
            s.label,
            disabled && s.labelMuted,
            { width, paddingHorizontal: 60, marginLeft: -progress * width },
          ]}
        >
          {copy}
        </Text>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ busy, disabled }}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
        accessibilityActions={
          !disabled ? [{ name: "increment", label: "Confirm" }] : []
        }
        onAccessibilityAction={finish}
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={(e) =>
          !busy && !disabled && e.nativeEvent.locationX <= GRAB_WIDTH
        }
        onMoveShouldSetResponder={() => !busy && dragging.current}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          if (busy || disabled) return;
          void playCue("soft");
          detent.current = 0;
          dragging.current = true;
          dragStart.current = e.nativeEvent.pageX;
        }}
        onResponderMove={(e) => {
          if (busy || disabled) return;
          updateSwipe(Math.max(0, e.nativeEvent.pageX - dragStart.current));
        }}
        onResponderRelease={(e) => {
          if (busy || disabled) return;
          const distance = Math.max(0, e.nativeEvent.pageX - dragStart.current);
          dragging.current = false;
          if (distance / travel >= CONFIRM_THRESHOLD) finish();
          else setProgress(0);
        }}
        onResponderTerminate={() => {
          dragging.current = false;
          if (!busy) setProgress(0);
        }}
      >
        <View
          pointerEvents="none"
          style={[
            s.thumb,
            {
              top: (trackHeight - THUMB_SIZE) / 2,
              left: THUMB_INSET,
              transform: [{ translateX: progress * travel }],
            },
          ]}
        >
          {busy ? (
            <ActivityIndicator color={c.textOnAction} />
          ) : (
            <Text style={s.thumbGlyph}>→</Text>
          )}
        </View>
      </View>
    </View>
  );
}