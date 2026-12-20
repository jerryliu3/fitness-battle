import { useEffect, useRef } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { type SharedValue } from "react-native-reanimated";
import {
  SHELL_SPACING,
  sportingWorldEarthZoom,
  type SportingWorldModel,
  type SportingWorldPin,
} from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import { mobileEnv } from "../lib/env";
import { playCue } from "../lib/haptics";
import { useThemeColors } from "../theme";
import { AppText } from "../ui/section";
import { nativeCourseMapAvailable } from "./deferred-course-map";

const NativeGlobeModule = nativeCourseMapAvailable
  ? (require("./sporting-world-globe").default as typeof import("./sporting-world-globe").default)
  : null;

export function sportingWorldStageHeight(windowWidth: number): number {
  return Math.round(Math.min(360, Math.max(270, windowWidth * 0.82)));
}

export function SportingWorld({
  model,
  selectedPinId,
  focusRequest = 0,
  headerOffsetTop = 0,
  embeddedHeight,
  scrollY,
  pullOffset,
  onMapGestureEnd,
  onSelectPin,
}: {
  model: SportingWorldModel;
  selectedPinId: string;
  focusRequest?: number;
  headerOffsetTop?: number;
  embeddedHeight?: number;
  scrollY?: SharedValue<number>;
  pullOffset?: SharedValue<number>;
  onMapGestureEnd?: () => void;
  onSelectPin: (pin: SportingWorldPin, source: "tap" | "auto") => void;
}) {
  const c = useThemeColors();
  const { width: windowWidth } = useWindowDimensions();
  const { offlineMode } = useAuth();

  const activePin = model.pins.find((p) => p.id === selectedPinId) ?? model.pins[0];
  const stageHeight = embeddedHeight ?? sportingWorldStageHeight(windowWidth);
  const earthZoom = sportingWorldEarthZoom(
    embeddedHeight ? Math.round(embeddedHeight * 0.88) : Math.round(Math.min(stageHeight - 12, windowWidth * 0.85)),
  );
  const canRenderGlobe =
    Boolean(NativeGlobeModule) && Boolean(mobileEnv.mapboxAccessToken) && !offlineMode;
  const NativeGlobe = canRenderGlobe ? NativeGlobeModule : null;
  const globeCenterY = Math.max(0, headerOffsetTop) + stageHeight / 2 + 44;
  const halfSpan = Math.round(stageHeight / 2 + 24);
  const containerTop = globeCenterY - halfSpan;
  const containerHeight = halfSpan * 2;
  const logoPosition = embeddedHeight
    ? { bottom: 6, left: 12 }
    : { top: Math.max(12, halfSpan + stageHeight / 2 - 28), left: 16 };

  const selectedRef = useRef(selectedPinId);
  selectedRef.current = selectedPinId;
  useEffect(() => {
    selectedRef.current = selectedPinId;
  }, [selectedPinId]);

  const handlePinEvent = (pinId: string, source: "tap" | "auto") => {
    const pin = model.pins.find((p) => p.id === pinId);
    if (!pin) return;
    if (pin.id !== selectedRef.current) void playCue("selection");
    onSelectPin(pin, source);
  };

  if (NativeGlobe && activePin) {
    return (
      <View
        pointerEvents="box-none"
        style={
          embeddedHeight
            ? { width: "100%", height: embeddedHeight, overflow: "hidden", backgroundColor: "transparent" }
            : {
                position: "absolute",
                top: containerTop,
                left: 0,
                right: 0,
                height: containerHeight,
                zIndex: 1,
                backgroundColor: "transparent",
              }
        }
      >
        <NativeGlobe
          pins={model.pins}
          selectedId={activePin.id}
          highlightedId={activePin.id}
          focusRequest={focusRequest}
          zoom={earthZoom}
          earthZoom={earthZoom}
          scrollY={scrollY}
          pullOffset={pullOffset}
          logoPosition={logoPosition}
          onMapGestureEnd={onMapGestureEnd}
          onSelectPin={(pinId) => handlePinEvent(pinId, "tap")}
          onAutoSelectPin={(pinId) => handlePinEvent(pinId, "auto")}
        />
      </View>
    );
  }

  return (
    <View
      pointerEvents="box-none"
      style={
        embeddedHeight
          ? {
              width: "100%",
              height: embeddedHeight,
              paddingHorizontal: SHELL_SPACING.page,
              justifyContent: "center",
              alignItems: "center",
              gap: 10,
            }
          : {
              position: "absolute",
              top: Math.max(0, headerOffsetTop),
              left: 0,
              right: 0,
              height: stageHeight,
              zIndex: 2,
              paddingHorizontal: SHELL_SPACING.page,
              justifyContent: "center",
              alignItems: "center",
              gap: 10,
            }
      }
    >
      {activePin ? (
        <View
          style={{
            width: 132,
            height: 132,
            borderRadius: 66,
            borderWidth: 1.5,
            borderColor: c.podiumGold,
            backgroundColor: c.soft,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 10,
          }}
        >
          <AppText role="label" style={{ textAlign: "center" }}>
            {activePin.kind === "special" ? `★ ${activePin.shortLabel}` : activePin.shortLabel}
          </AppText>
          <AppText role="caption" secondary>
            {activePin.coordinate[1].toFixed(1)}°, {activePin.coordinate[0].toFixed(1)}°
          </AppText>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
        {model.pins.map((pin) => {
          const selected = pin.id === activePin?.id;
          return (
            <Pressable
              key={pin.id}
              accessibilityRole="button"
              accessibilityLabel={`${pin.shortLabel}, ${pin.sportName}`}
              accessibilityState={{ selected }}
              onPress={() => handlePinEvent(pin.id, "tap")}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: selected ? c.podiumGold : c.line,
                backgroundColor: selected ? c.actionSoft : c.paper,
              }}
            >
              <AppText role="caption">
                {pin.kind === "special" ? `★ ${pin.shortLabel}` : pin.shortLabel}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
