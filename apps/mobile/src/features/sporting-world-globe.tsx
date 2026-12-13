import { useEffect, useRef, type ComponentRef } from "react";
import { Pressable, View } from "react-native";
import Mapbox, {
  Atmosphere,
  Camera,
  MapView,
  MarkerView,
  StyleImport,
} from "@rnmapbox/maps";
import { selectNearestVisiblePin, type SportingWorldPin } from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useThemeColors } from "../theme";
import { AppText } from "../ui/section";
import { useLocalLightPreset } from "../ui/use-local-light-preset";

Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);

export default function SportingWorldGlobeNative({
  pins,
  selectedId,
  zoom,
  focusRequest = 0,
  mode,
  paperColor,
  onSelectPin,
  onAutoSelectPin,
  onZoomChange,
}: {
  pins: readonly SportingWorldPin[];
  selectedId: string;
  zoom: number;
  focusRequest?: number;
  mode: "light" | "dark";
  paperColor: string;
  onSelectPin: (id: string) => void;
  onAutoSelectPin?: (id: string) => void;
  onZoomChange?: (zoom: number) => void;
}) {
  const c = useThemeColors();
  const lightPreset = useLocalLightPreset();
  const cameraRef = useRef<ComponentRef<typeof Camera>>(null);
  const selected = pins.find((p) => p.id === selectedId) ?? pins[0];
  const lastCenteredIdRef = useRef<string | null>(selected?.id ?? null);
  const lastFocusRequestRef = useRef(focusRequest);
  const lastReportedZoomRef = useRef(zoom);
  const programmaticUntilRef = useRef(0);

  useEffect(() => {
    if (!selected) return;
    const pinChanged = lastCenteredIdRef.current !== selected.id;
    const explicitFocus = lastFocusRequestRef.current !== focusRequest;
    const programmaticZoom = Math.abs(lastReportedZoomRef.current - zoom) >= 0.05;
    if (!pinChanged && !explicitFocus && !programmaticZoom) {
      return;
    }
    lastCenteredIdRef.current = selected.id;
    lastFocusRequestRef.current = focusRequest;
    lastReportedZoomRef.current = zoom;
    programmaticUntilRef.current = Date.now() + 420;
    cameraRef.current?.setCamera({
      centerCoordinate: selected.coordinate,
      zoomLevel: zoom,
      pitch: 0,
      heading: 0,
      animationMode: "easeTo",
      animationDuration: 360,
    });
  }, [selected?.id, selected?.coordinate[0], selected?.coordinate[1], zoom, focusRequest]);

  if (!selected) return null;

  return (
    <MapView
      style={{ flex: 1 }}
      styleURL="mapbox://styles/mapbox/standard"
      projection="globe"
      logoEnabled
      logoPosition={{ bottom: 6, left: 8 }}
      attributionEnabled={false}
      scaleBarEnabled={false}
      pitchEnabled={false}
      onCameraChanged={({ properties, gestures }) => {
        const nextZoom = properties?.zoom;
        const resolvedZoom = typeof nextZoom === "number" && Number.isFinite(nextZoom)
          ? nextZoom
          : lastReportedZoomRef.current;
        if (typeof nextZoom === "number" && Number.isFinite(nextZoom)) {
          lastReportedZoomRef.current = nextZoom;
          onZoomChange?.(nextZoom);
        }
        const userMoved = Boolean(gestures?.isGestureActive || properties?.isUserInteraction);
        if (userMoved) programmaticUntilRef.current = 0;
        if (!onAutoSelectPin || Date.now() < programmaticUntilRef.current) return;
        const center = properties?.center;
        if (
          Array.isArray(center) &&
          center.length >= 2 &&
          typeof center[0] === "number" &&
          typeof center[1] === "number"
        ) {
          const nearestId = selectNearestVisiblePin(pins, [center[0], center[1]], selected.id, resolvedZoom);
          if (nearestId !== selected.id) {
            lastCenteredIdRef.current = nearestId;
            onAutoSelectPin(nearestId);
          }
        }
      }}
    >
      <StyleImport
        id="basemap"
        existing
        config={{ lightPreset }}
      />
      <Atmosphere
        style={{
          color: paperColor,
          highColor: paperColor,
          spaceColor: paperColor,
          starIntensity: 0,
          horizonBlend: 0.04,
        }}
      />
      <Camera
        ref={cameraRef}
        minZoomLevel={0.2}
        maxZoomLevel={13}
        defaultSettings={{
          centerCoordinate: selected.coordinate,
          zoomLevel: zoom,
          pitch: 0,
          heading: 0,
        }}
      />
      {pins.map((pin) => {
        const isSelected = pin.id === selected.id;
        return (
          <MarkerView key={pin.id} coordinate={pin.coordinate} allowOverlap>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${pin.shortLabel}, ${pin.status}`}
              onPress={() => onSelectPin(pin.id)}
              hitSlop={10}
              style={{ alignItems: "center" }}
            >
              {isSelected ? (
                <View
                  style={{
                    marginBottom: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 999,
                    backgroundColor: "#1b222a",
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.18)",
                  }}
                >
                  <AppText role="caption" style={{ color: c.white }}>
                    {pin.shortLabel}
                  </AppText>
                </View>
              ) : null}
              <View
                style={{
                  width: isSelected ? 22 : 12,
                  height: isSelected ? 22 : 12,
                  borderRadius: 999,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: isSelected
                    ? "rgba(255, 184, 0, 0.28)"
                    : "transparent",
                }}
              >
                <View
                  style={{
                    width: isSelected ? 11 : 9,
                    height: isSelected ? 11 : 9,
                    borderRadius: 999,
                    backgroundColor: c.podiumGold,
                    borderWidth: 1.5,
                    borderColor: "#142b3b",
                  }}
                />
              </View>
            </Pressable>
          </MarkerView>
        );
      })}
    </MapView>
  );
}
