import { useEffect, useMemo, useRef, type ComponentRef } from "react";
import { Animated, Easing } from "react-native";
import Mapbox, {
  Atmosphere,
  Camera,
  CircleLayer,
  MapView,
  ShapeSource,
  StyleImport,
  SymbolLayer,
} from "@rnmapbox/maps";
import { selectNearestVisiblePin, type SportingWorldPin } from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useThemeColors } from "../theme";
import { useLocalLightPreset } from "../ui/use-local-light-preset";
import { useReducedMotion } from "../ui/use-reduced-motion";

Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);
const AnimatedCircleLayer = Animated.createAnimatedComponent(CircleLayer);

export default function SportingWorldGlobeNative({
  pins,
  selectedId,
  zoom,
  focusRequest = 0,
  onSelectPin,
  onAutoSelectPin,
  onZoomChange,
}: {
  pins: readonly SportingWorldPin[];
  selectedId: string;
  zoom: number;
  focusRequest?: number;
  onSelectPin: (id: string) => void;
  onAutoSelectPin?: (id: string) => void;
  onZoomChange?: (zoom: number) => void;
}) {
  const c = useThemeColors();
  const lightPreset = useLocalLightPreset();
  const reduced = useReducedMotion();
  const cameraRef = useRef<ComponentRef<typeof Camera>>(null);
  const selected = pins.find((p) => p.id === selectedId) ?? pins[0];
  const lastCenteredIdRef = useRef<string | null>(selected?.id ?? null);
  const lastFocusRequestRef = useRef(focusRequest);
  const lastReportedZoomRef = useRef(zoom);
  const autoSelectedIdRef = useRef<string | null>(null);
  const userGestureActiveRef = useRef(false);

  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) {
      pulse.setValue(0.35);
      return;
    }
    pulse.setValue(0);
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);

  const pulseRadius = useMemo(
    () =>
      pulse.interpolate({
        inputRange: [0, 1],
        outputRange: [7, 22],
      }),
    [pulse],
  );
  const pulseOpacity = useMemo(
    () =>
      reduced
        ? 0.35
        : pulse.interpolate({
            inputRange: [0, 0.7, 1],
            outputRange: [0.55, 0.2, 0],
          }),
    [pulse, reduced],
  );

  useEffect(() => {
    if (!selected) return;
    const explicitFocus = lastFocusRequestRef.current !== focusRequest;
    const wasAutoSelected = selected.id === autoSelectedIdRef.current;
    const externalPinChange = !wasAutoSelected && lastCenteredIdRef.current !== selected.id;
    const programmaticZoom = !userGestureActiveRef.current && Math.abs(lastReportedZoomRef.current - zoom) >= 0.08;
    if (!explicitFocus && !externalPinChange && !programmaticZoom) {
      return;
    }
    autoSelectedIdRef.current = null;
    userGestureActiveRef.current = false;
    lastCenteredIdRef.current = selected.id;
    lastFocusRequestRef.current = focusRequest;
    lastReportedZoomRef.current = zoom;
    cameraRef.current?.setCamera({
      centerCoordinate: selected.coordinate,
      zoomLevel: zoom,
      pitch: 0,
      heading: 0,
      animationMode: "easeTo",
      animationDuration: 360,
    });
  }, [selected?.id, selected?.coordinate[0], selected?.coordinate[1], zoom, focusRequest]);

  const pinShape = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: "FeatureCollection",
      features: pins.map((pin) => ({
        type: "Feature",
        id: pin.id,
        geometry: { type: "Point", coordinates: pin.coordinate },
        properties: {
          id: pin.id,
          shortLabel: pin.shortLabel,
          selected: pin.id === selected?.id ? 1 : 0,
        },
      })),
    }),
    [pins, selected?.id],
  );

  if (!selected) return null;

  return (
    <MapView
      transparent
      style={{ flex: 1, backgroundColor: "transparent" }}
      styleURL="mapbox://styles/mapbox/standard"
      projection="globe"
      logoEnabled
      logoPosition={{ bottom: 6, left: 16 }}
      attributionEnabled={false}
      scaleBarEnabled={false}
      pitchEnabled={false}
      onCameraChanged={({ properties, gestures }) => {
        const isUserGesture = Boolean(gestures?.isGestureActive);
        if (isUserGesture) userGestureActiveRef.current = true;
        const nextZoom = properties?.zoom;
        const resolvedZoom =
          typeof nextZoom === "number" && Number.isFinite(nextZoom)
            ? nextZoom
            : lastReportedZoomRef.current;
        if (typeof nextZoom === "number" && Number.isFinite(nextZoom)) {
          lastReportedZoomRef.current = nextZoom;
          onZoomChange?.(nextZoom);
        }
        if (!onAutoSelectPin || !userGestureActiveRef.current) return;
        const center = properties?.center;
        if (
          Array.isArray(center) &&
          center.length >= 2 &&
          typeof center[0] === "number" &&
          typeof center[1] === "number"
        ) {
          const nearestId = selectNearestVisiblePin(pins, [center[0], center[1]], selected.id, resolvedZoom);
          if (nearestId !== selected.id) {
            autoSelectedIdRef.current = nearestId;
            lastCenteredIdRef.current = nearestId;
            onAutoSelectPin(nearestId);
          }
        }
      }}
    >
      <StyleImport id="basemap" existing config={{ lightPreset }} />
      <Atmosphere
        style={{
          color: "rgba(0, 0, 0, 0)",
          highColor: "rgba(0, 0, 0, 0)",
          spaceColor: "rgba(0, 0, 0, 0)",
          starIntensity: 0,
          horizonBlend: 0,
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
      <ShapeSource
        id="sporting-world-cities"
        shape={pinShape}
        hitbox={{ width: 28, height: 28 }}
        onPress={(event) => {
          const hitId = event.features?.[0]?.properties?.id;
          if (typeof hitId === "string") onSelectPin(hitId);
        }}
      >
        <AnimatedCircleLayer
          id="sporting-world-pulse"
          slot="top"
          filter={["==", ["get", "selected"], 1]}
          style={{
            circleColor: c.podiumGold,
            circleRadius: pulseRadius as unknown as number,
            circleOpacity: pulseOpacity as unknown as number,
          }}
        />
        <CircleLayer
          id="sporting-world-dots"
          slot="top"
          style={{
            circleSortKey: ["case", ["==", ["get", "selected"], 1], 2, 1],
            circleRadius: ["case", ["==", ["get", "selected"], 1], 6, 4.5],
            circleColor: c.podiumGold,
            circleStrokeColor: c.white,
            circleStrokeWidth: 2,
          }}
        />
        <SymbolLayer
          id="sporting-world-label"
          slot="top"
          filter={["==", ["get", "selected"], 1]}
          style={{
            textField: ["get", "shortLabel"],
            textSize: 12.5,
            textFont: ["DIN Pro Bold", "Arial Unicode MS Bold"],
            textColor: c.white,
            textHaloColor: "#142b3b",
            textHaloWidth: 2.5,
            textAnchor: "bottom",
            textOffset: [0, -1.35],
            textAllowOverlap: true,
            textIgnorePlacement: true,
          }}
        />
      </ShapeSource>
    </MapView>
  );
}
