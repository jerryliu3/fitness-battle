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
  fillParent = false,
  zoomScale = 1,
  zoomOverride,
  cameraDurationMs = 360,
  animationMode = "easeTo",
  lightPins = false,
  lightPreset,
  paddingTop = 0,
  paddingBottom = 0,
  interactive = true,
  autoSpin = false,
  spinLatitude = 26,
  scrollY,
  pullOffset,
  onMapGestureBegin,
  onMapReady,
  pulsePinId,
  onSelectPin,
}: {
  model: SportingWorldModel;
  selectedPinId: string;
  focusRequest?: number;
  headerOffsetTop?: number;
  embeddedHeight?: number;
  fillParent?: boolean;
  zoomScale?: number;
  zoomOverride?: number;
  cameraDurationMs?: number;
  animationMode?: "easeTo" | "flyTo";
  lightPins?: boolean;
  lightPreset?: "day" | "night";
  paddingTop?: number;
  paddingBottom?: number;
  interactive?: boolean;
  autoSpin?: boolean;
  spinLatitude?: number;
  scrollY?: SharedValue<number>;
  pullOffset?: SharedValue<number>;
  onMapGestureBegin?: () => void;
  /** Fires once when the Mapbox globe is interactive or when the fallback placeholder lays out. */
  onMapReady?: () => void;
  pulsePinId?: string;
  onSelectPin: (pin: SportingWorldPin, source: "tap" | "auto") => void;
}) {
  const c = useThemeColors();
  const { width: windowWidth } = useWindowDimensions();
  const { offlineMode } = useAuth();

  const activePin = model.pins.find((p) => p.id === selectedPinId) ?? model.pins[0];
  const stageHeight = embeddedHeight ?? sportingWorldStageHeight(windowWidth);
  const baseEarthZoom = sportingWorldEarthZoom(
    fillParent
      ? Math.round(windowWidth * 0.92)
      : embeddedHeight
        ? Math.round(Math.min(embeddedHeight * 0.92, windowWidth * 0.92))
        : Math.round(Math.min(stageHeight - 12, windowWidth * 0.85)),
  );
  const earthZoom = zoomOverride ?? Number((baseEarthZoom + Math.log2(Math.max(0.5, zoomScale))).toFixed(2));
  const canRenderGlobe =
    Boolean(NativeGlobeModule) && Boolean(mobileEnv.mapboxAccessToken) && !offlineMode;
  const NativeGlobe = canRenderGlobe ? NativeGlobeModule : null;
  const globeCenterY = Math.max(0, headerOffsetTop) + stageHeight / 2 + 44;
  const halfSpan = Math.round(stageHeight / 2 + 24);
  const containerTop = globeCenterY - halfSpan;
  const containerHeight = halfSpan * 2;
  const logoPosition = fillParent || embeddedHeight
    ? { bottom: 6, left: 12 }
    : { top: Math.max(12, halfSpan + stageHeight / 2 - 28), left: 16 };

  const selectedRef = useRef(selectedPinId);
  selectedRef.current = selectedPinId;
  useEffect(() => {
    selectedRef.current = selectedPinId;
  }, [selectedPinId]);

  const mapReadyFired = useRef(false);
  const fireMapReady = () => {
    if (mapReadyFired.current || !onMapReady) return;
    mapReadyFired.current = true;
    onMapReady();
  };

  const handlePinEvent = (pinId: string, source: "tap" | "auto") => {
    const pin = model.pins.find((p) => p.id === pinId);
    if (!pin) return;
    if (pin.id !== selectedRef.current) void playCue("selection");
    onSelectPin(pin, source);
  };

  if (NativeGlobe && activePin) {
    return (
      <View
        pointerEvents={interactive ? "box-none" : "none"}
        style={
          fillParent
            ? { flex: 1, width: "100%", overflow: "hidden", backgroundColor: "transparent" }
            : embeddedHeight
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
          earthZoom={baseEarthZoom}
          cameraDurationMs={cameraDurationMs}
          animationMode={animationMode}
          lightPins={lightPins}
          lightPreset={lightPreset}
          paddingTop={paddingTop}
          paddingBottom={paddingBottom}
          interactive={interactive}
          autoSpin={autoSpin}
          showAllPinLabels={autoSpin}
          spinLatitude={spinLatitude}
          scrollY={scrollY}
          pullOffset={pullOffset}
          logoPosition={logoPosition}
          onMapGestureBegin={onMapGestureBegin}
          onMapReady={fireMapReady}
          pulsePinId={pulsePinId}
          onSelectPin={(pinId) => handlePinEvent(pinId, "tap")}
          onAutoSelectPin={(pinId) => handlePinEvent(pinId, "auto")}
        />
      </View>
    );
  }

  return (
    <View
      pointerEvents="box-none"
      onLayout={(event) => {
        if (event.nativeEvent.layout.width > 0 && event.nativeEvent.layout.height > 0) {
          fireMapReady();
        }
      }}
      style={
        fillParent
          ? {
              flex: 1,
              width: "100%",
              paddingHorizontal: SHELL_SPACING.page,
              justifyContent: "center",
              alignItems: "center",
              gap: 10,
            }
          : embeddedHeight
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
