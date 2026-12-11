import { useEffect, useRef, type ComponentRef } from "react";
import { Pressable, View } from "react-native";
import Mapbox, {
  Atmosphere,
  Camera,
  MapView,
  MarkerView,
  StyleImport,
} from "@rnmapbox/maps";
import type { SportingWorldPin } from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useThemeColors } from "../theme";
import { AppText } from "../ui/section";

Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);

export default function SportingWorldGlobeNative({
  pins,
  selectedId,
  zoom,
  mode,
  paperColor,
  onSelectPin,
  onZoomChange,
}: {
  pins: readonly SportingWorldPin[];
  selectedId: string;
  zoom: number;
  mode: "light" | "dark";
  paperColor: string;
  onSelectPin: (id: string) => void;
  onZoomChange?: (zoom: number) => void;
}) {
  const c = useThemeColors();
  const cameraRef = useRef<ComponentRef<typeof Camera>>(null);
  const selected = pins.find((p) => p.id === selectedId) ?? pins[0];
  const lastCenteredIdRef = useRef<string | null>(null);
  const lastReportedZoomRef = useRef(zoom);

  useEffect(() => {
    if (!selected) return;
    const pinChanged = lastCenteredIdRef.current !== selected.id;
    const programmaticZoom = Math.abs(lastReportedZoomRef.current - zoom) >= 0.05;
    if (!pinChanged && !programmaticZoom) {
      return;
    }
    lastCenteredIdRef.current = selected.id;
    lastReportedZoomRef.current = zoom;
    cameraRef.current?.setCamera({
      centerCoordinate: selected.coordinate,
      zoomLevel: zoom,
      pitch: 0,
      heading: 0,
      animationMode: "easeTo",
      animationDuration: 360,
    });
  }, [selected?.id, selected?.coordinate[0], selected?.coordinate[1], zoom]);

  if (!selected) return null;

  return (
    <MapView
      style={{ flex: 1 }}
      styleURL="mapbox://styles/mapbox/standard"
      projection="globe"
      logoEnabled={false}
      attributionEnabled={false}
      scaleBarEnabled={false}
      pitchEnabled={false}
      onCameraChanged={({ properties }) => {
        const nextZoom = properties?.zoom;
        if (typeof nextZoom === "number" && Number.isFinite(nextZoom)) {
          lastReportedZoomRef.current = nextZoom;
          onZoomChange?.(nextZoom);
        }
      }}
    >
      <StyleImport
        id="basemap"
        existing
        config={{ lightPreset: mode === "dark" ? "night" : "day" }}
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
                    backgroundColor: isSelected ? c.podiumGold : c.brandSilver,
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
