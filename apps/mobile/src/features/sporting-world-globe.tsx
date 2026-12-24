import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from "react";
import { Animated, Easing } from "react-native";
import Reanimated, { useAnimatedReaction, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Mapbox, {
  Atmosphere,
  Camera,
  CircleLayer,
  MapView,
  ShapeSource,
  StyleImport,
  SymbolLayer,
} from "@rnmapbox/maps";
import {
  adaptiveGlobeSpinDegPerSec,
  selectHorizonSpinPin,
  selectNearestVisiblePin,
  tickGlobeAutoSpin,
  type SportingWorldPin,
} from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useAppTheme, useThemeColors } from "../theme";
import { useLocalLightPreset } from "../ui/use-local-light-preset";
import { useReducedMotion } from "../ui/use-reduced-motion";

Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);
const AnimatedCircleLayer = Animated.createAnimatedComponent(CircleLayer);
const SCROLL_SHRINK_DISTANCE = 220;
/** Mapbox Standard labels on the welcome globe: ink fill + white halo (matches pre-carousel city pills). */
const GLOBE_PIN_LABEL_INK = "#142b3b";
const GLOBE_PIN_LABEL_HALO = "#ffffff";

export default function SportingWorldGlobeNative({
  pins,
  selectedId,
  highlightedId,
  focusRequest = 0,
  zoom,
  earthZoom,
  cameraDurationMs = 360,
  animationMode = "easeTo",
  lightPins = false,
  lightPreset: lightPresetOverride,
  interactive = true,
  autoSpin = false,
  showAllPinLabels = false,
  spinLatitude = 26,
  scrollY,
  pullOffset,
  paddingTop = 0,
  paddingBottom = 0,
  logoPosition = { bottom: 6, left: 16 },
  onMapGestureBegin,
  onMapReady,
  pulsePinId,
  onSelectPin,
  onAutoSelectPin,
  onZoomChange,
}: {
  pins: readonly SportingWorldPin[];
  selectedId: string;
  highlightedId?: string | null;
  focusRequest?: number;
  zoom: number;
  earthZoom: number;
  cameraDurationMs?: number;
  animationMode?: "easeTo" | "flyTo";
  lightPins?: boolean;
  lightPreset?: "day" | "night";
  interactive?: boolean;
  autoSpin?: boolean;
  /** Screen 0 horizon: label every pin; active ticker city uses solid gold text. */
  showAllPinLabels?: boolean;
  spinLatitude?: number;
  scrollY?: SharedValue<number>;
  pullOffset?: SharedValue<number>;
  paddingTop?: number;
  paddingBottom?: number;
  logoPosition?: ComponentProps<typeof MapView>["logoPosition"];
  onMapGestureBegin?: () => void;
  onMapReady?: () => void;
  /** When set, horizon ticker does not move the gold pulse (welcome launch). */
  pulsePinId?: string;
  onSelectPin: (id: string) => void;
  onAutoSelectPin?: (id: string) => void;
  onZoomChange?: (zoom: number, fromUserGesture: boolean) => void;
}) {
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const unregisteredFill = mode === "dark" ? c.white : "#142b3b";
  const localLightPreset = useLocalLightPreset();
  const lightPreset = lightPresetOverride ?? localLightPreset;
  const reduced = useReducedMotion();
  const cameraRef = useRef<ComponentRef<typeof Camera>>(null);
  const selected = pins.find((p) => p.id === selectedId) ?? pins[0];
  const [previewPinId, setPreviewPinId] = useState<string | null>(null);
  const activeHighlightId = previewPinId ?? (highlightedId === undefined ? selected?.id ?? null : highlightedId);

  // Track active pin & camera zoom synchronously to avoid 120Hz React prop races and infinite camera loops.
  const currentPinIdRef = useRef<string>(selected?.id ?? "");
  const currentZoomRef = useRef<number>(zoom);
  const zoomPropRef = useRef<number>(zoom);
  zoomPropRef.current = zoom;
  const programmaticCameraUntilRef = useRef<number>(0);
  const scrollBaseZoomRef = useRef<number | null>(null);
  const prevGestureActiveRef = useRef(false);
  const paddingRef = useRef({ paddingTop, paddingBottom, paddingLeft: 0, paddingRight: 0 });
  paddingRef.current = { paddingTop, paddingBottom, paddingLeft: 0, paddingRight: 0 };
  const cameraDurationRef = useRef(cameraDurationMs);
  cameraDurationRef.current = cameraDurationMs;
  const animationModeRef = useRef(animationMode);
  animationModeRef.current = animationMode;
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const onAutoSelectPinRef = useRef(onAutoSelectPin);
  onAutoSelectPinRef.current = onAutoSelectPin;
  const onMapReadyRef = useRef(onMapReady);
  onMapReadyRef.current = onMapReady;
  const mapReadyFiredRef = useRef(false);
  const mapStyleLoadedRef = useRef(false);
  const cameraFramedRef = useRef(false);

  const reportGlobeFramed = useCallback(() => {
    if (mapReadyFiredRef.current || !onMapReadyRef.current) return;
    if (!mapStyleLoadedRef.current || !cameraFramedRef.current) return;
    mapReadyFiredRef.current = true;
    onMapReadyRef.current();
  }, []);
  const autoSpinRef = useRef(autoSpin);
  autoSpinRef.current = autoSpin;
  const userAdjustedZoomRef = useRef(false);
  const spinLatitudeRef = useRef(spinLatitude);
  spinLatitudeRef.current = spinLatitude;
  const spinLngRef = useRef<number>(selected?.coordinate[0] ?? 0);

  useEffect(() => {
    if (selected?.id && Date.now() >= programmaticCameraUntilRef.current) {
      currentPinIdRef.current = selected.id;
      setPreviewPinId(null);
    }
  }, [selected?.id]);

  useEffect(() => {
    if (!interactive || autoSpin) userAdjustedZoomRef.current = false;
  }, [interactive, autoSpin]);

  useEffect(() => {
    if (focusRequest <= 0 || !selected) return;
    if (autoSpinRef.current) return;
    const targetZoom = !autoSpinRef.current && userAdjustedZoomRef.current ? currentZoomRef.current : zoomPropRef.current;
    currentPinIdRef.current = selected.id;
    currentZoomRef.current = targetZoom;
    spinLngRef.current = selected.coordinate[0];
    programmaticCameraUntilRef.current = Date.now() + cameraDurationRef.current + 180;
    scrollBaseZoomRef.current = null;
    cameraRef.current?.setCamera({
      centerCoordinate: selected.coordinate,
      zoomLevel: targetZoom,
      padding: paddingRef.current,
      pitch: 0,
      heading: 0,
      animationMode: animationModeRef.current,
      animationDuration: cameraDurationRef.current,
    });
    // Center only when focusRequest explicitly increments from selection/transition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  // Continuous native-interpolated spin for Screen 0: streams smooth linearTo segments to Mapbox UI thread.
  useEffect(() => {
    if (!autoSpin || reduced) return;
    const STEP_MS = 120;
    const SEGMENT_MS = 145;
    let lastTs = Date.now();
    let lastSwitchAt = lastTs;

    const step = () => {
      const now = Date.now();
      if (now < programmaticCameraUntilRef.current) {
        lastTs = now;
        return;
      }
      const dt = Math.min(240, Math.max(0, now - lastTs));
      lastTs = now;
      const center: readonly [number, number] = [spinLngRef.current, spinLatitudeRef.current];
      const speed = adaptiveGlobeSpinDegPerSec(pinsRef.current, center);
      const tick = tickGlobeAutoSpin(spinLngRef.current, dt, SEGMENT_MS, speed);
      spinLngRef.current = tick.centerLng;
      const targetLng = tick.cameraLng;
      const targetZoom = zoomPropRef.current;
      currentZoomRef.current = targetZoom;
      cameraRef.current?.setCamera({
        centerCoordinate: [targetLng, spinLatitudeRef.current],
        zoomLevel: targetZoom,
        padding: paddingRef.current,
        pitch: 0,
        heading: 0,
        animationMode: "linearTo",
        animationDuration: SEGMENT_MS,
      });

      if (onAutoSelectPinRef.current) {
        const nearestId = selectHorizonSpinPin(
          pinsRef.current,
          [spinLngRef.current, spinLatitudeRef.current],
          currentPinIdRef.current,
          targetZoom,
          now - lastSwitchAt,
          speed,
        );
        if (nearestId !== currentPinIdRef.current) {
          currentPinIdRef.current = nearestId;
          lastSwitchAt = now;
          onAutoSelectPinRef.current(nearestId);
        }
      }
    };

    step();
    const timer = setInterval(step, STEP_MS);
    return () => clearInterval(timer);
  }, [autoSpin, reduced]);

  const applyScrollCamera = (y: number) => {
    const basePadding = paddingRef.current;
    if (y <= 0.5) {
      if (scrollBaseZoomRef.current === null) return;
      const restoreZoom = scrollBaseZoomRef.current;
      scrollBaseZoomRef.current = null;
      programmaticCameraUntilRef.current = Date.now() + 120;
      currentZoomRef.current = restoreZoom;
      cameraRef.current?.setCamera({
        zoomLevel: restoreZoom,
        padding: basePadding,
        animationMode: "none",
        animationDuration: 0,
      });
      return;
    }
    if (scrollBaseZoomRef.current === null) {
      scrollBaseZoomRef.current = currentZoomRef.current;
    }
    const baseZoom = scrollBaseZoomRef.current;
    const progress = Math.max(0, Math.min(1, y / SCROLL_SHRINK_DISTANCE));
    const shrinkDelta = 1.05 + Math.max(0, baseZoom - earthZoom) * 0.75;
    const targetZoom = Math.max(0, baseZoom - progress * shrinkDelta);
    programmaticCameraUntilRef.current = Date.now() + 120;
    currentZoomRef.current = targetZoom;
    cameraRef.current?.setCamera({
      zoomLevel: targetZoom,
      padding: basePadding,
      animationMode: "none",
      animationDuration: 0,
    });
  };

  useAnimatedReaction(
    () => (scrollY && !reduced ? scrollY.value : -1),
    (next, prev) => {
      if (prev !== null && prev !== undefined && next >= 0 && next !== prev) {
        scheduleOnRN(applyScrollCamera, next);
      }
    },
  );

  const pullStyle = useAnimatedStyle(() => {
    if (!pullOffset) return {};
    return { transform: [{ translateY: Math.max(0, pullOffset.value) }] };
  }, [pullOffset]);

  const initialCameraSettings = useMemo(
    () => ({
      centerCoordinate: autoSpin
        ? [selected?.coordinate[0] ?? 0, spinLatitude]
        : (selected?.coordinate ?? [0, 20]),
      zoomLevel: zoom,
      padding: { paddingTop, paddingBottom, paddingLeft: 0, paddingRight: 0 },
      pitch: 0,
      heading: 0,
    }),
    // Frozen on initial mount so React re-renders never snap the Mapbox camera back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) {
      pulse.setValue(0);
      return;
    }
    pulse.setValue(0);
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1800,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
        Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: false }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [pulse, reduced]);

  // Expand outward while fading to fully transparent; restart from origin while invisible (no shrink).
  const pulseRadius = useMemo(
    () =>
      pulse.interpolate({
        inputRange: [0, 1],
        outputRange: [6.5, 28],
        extrapolate: "clamp",
      }),
    [pulse],
  );
  const pulseOpacity = useMemo(
    () =>
      reduced
        ? 0
        : pulse.interpolate({
            inputRange: [0, 0.06, 0.4, 1],
            outputRange: [0, 0.82, 0.28, 0],
            extrapolate: "clamp",
          }),
    [pulse, reduced],
  );

  const pinShape = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: "FeatureCollection",
      features: pins.map((pin) => ({
        type: "Feature",
        id: pin.id,
        geometry: { type: "Point", coordinates: pin.coordinate },
        properties: {
          id: pin.id,
          kind: pin.kind,
          registered: pin.registered ? 1 : 0,
          shortLabel: pin.kind === "special" ? `★ ${pin.shortLabel}` : pin.shortLabel,
          selected: pin.id === activeHighlightId ? 1 : 0,
        },
      })),
    }),
    [pins, activeHighlightId],
  );

  const pulseAnchorId = pulsePinId ?? selected?.id ?? activeHighlightId;
  const pulseShape = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => {
    const pin = pins.find((p) => p.id === pulseAnchorId);
    if (!pin) return { type: "FeatureCollection", features: [] };
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          id: "sporting-world-pulse-center",
          geometry: { type: "Point", coordinates: pin.coordinate },
          properties: {},
        },
      ],
    };
  }, [pins, pulseAnchorId]);

  return (
    <Reanimated.View pointerEvents="box-none" style={[{ flex: 1, backgroundColor: "transparent" }, pullStyle]}>
      <MapView
        transparent
        style={{ flex: 1, backgroundColor: "transparent" }}
        styleURL="mapbox://styles/mapbox/standard"
        projection="globe"
        onDidFinishLoadingMap={() => {
          mapStyleLoadedRef.current = true;
          programmaticCameraUntilRef.current =
            Date.now() + cameraDurationRef.current + 180;
          if (reduced) {
            cameraFramedRef.current = true;
            reportGlobeFramed();
          }
        }}
        logoEnabled
        logoPosition={logoPosition}
        attributionEnabled={false}
        scaleBarEnabled={false}
        pitchEnabled={false}
        scrollEnabled={interactive}
        zoomEnabled={interactive}
        rotateEnabled={interactive}
        onCameraChanged={({ properties, gestures }) => {
          const isUserGesture = Boolean(gestures?.isGestureActive);
          const gestureEnded = prevGestureActiveRef.current && !isUserGesture;
          if (isUserGesture && !prevGestureActiveRef.current) {
            onMapGestureBegin?.();
          }
          prevGestureActiveRef.current = isUserGesture;

          const programmatic = Date.now() < programmaticCameraUntilRef.current;
          const nextZoom = properties?.zoom;
          if (
            mapStyleLoadedRef.current &&
            !cameraFramedRef.current &&
            !isUserGesture &&
            !programmatic &&
            typeof nextZoom === "number" &&
            Math.abs(nextZoom - zoomPropRef.current) <= 0.25
          ) {
            cameraFramedRef.current = true;
            reportGlobeFramed();
          }
          if (!programmatic && typeof nextZoom === "number" && Number.isFinite(nextZoom)) {
            currentZoomRef.current = nextZoom;
            if (isUserGesture && Math.abs(nextZoom - zoomPropRef.current) > 0.25) {
              userAdjustedZoomRef.current = true;
            }
            if (!scrollY || scrollY.value <= 0.5) {
              scrollBaseZoomRef.current = null;
            }
            onZoomChange?.(nextZoom, isUserGesture);
          }

          const center = properties?.center;
          const hasCenter =
            Array.isArray(center) &&
            center.length >= 2 &&
            typeof center[0] === "number" &&
            typeof center[1] === "number";
          const nearestId = hasCenter
            ? selectNearestVisiblePin(
                pins,
                [center[0], center[1]],
                currentPinIdRef.current,
                currentZoomRef.current,
              )
            : null;

          if (isUserGesture && !programmatic && nearestId) {
            currentPinIdRef.current = nearestId;
            setPreviewPinId((current) => (current === nearestId ? current : nearestId));
            return;
          }

          if (gestureEnded && !programmatic && onAutoSelectPin && nearestId) {
            setPreviewPinId(null);
            currentPinIdRef.current = nearestId;
            onAutoSelectPin(nearestId);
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
          minZoomLevel={0}
          maxZoomLevel={13}
          defaultSettings={initialCameraSettings}
        />
        <ShapeSource
          id="sporting-world-cities"
          shape={pinShape}
          hitbox={{ width: 28, height: 28 }}
          onPress={(event) => {
            const hitId = event.features?.[0]?.properties?.id;
            if (typeof hitId !== "string") return;
            const tapped = pins.find((p) => p.id === hitId);
            if (!tapped) return;
            currentPinIdRef.current = tapped.id;
            setPreviewPinId(null);
            programmaticCameraUntilRef.current = Date.now() + 550;
            scrollBaseZoomRef.current = null;
            cameraRef.current?.setCamera({
              centerCoordinate: tapped.coordinate,
              zoomLevel: currentZoomRef.current,
              padding: paddingRef.current,
              pitch: 0,
              heading: 0,
              animationMode: animationModeRef.current,
              animationDuration: cameraDurationRef.current,
            });
            onSelectPin(hitId);
          }}
        >
          <CircleLayer
            id="sporting-world-dots"
            slot="top"
            style={{
              circleSortKey: ["case", ["==", ["get", "selected"], 1], 3, ["==", ["get", "registered"], 1], 2, 1],
              circleRadius: ["case", ["==", ["get", "selected"], 1], 6.5, 4.75],
              circleColor: lightPins
                ? ["case", ["==", ["get", "registered"], 1], c.podiumGold, c.white]
                : ["case", ["==", ["get", "registered"], 1], c.podiumGold, unregisteredFill],
              circleEmissiveStrength: 1,
              circleStrokeColor: lightPins
                ? ["case", ["==", ["get", "selected"], 1], c.podiumGold, c.white]
                : [
                    "case",
                    ["all", ["==", ["get", "selected"], 1], ["==", ["get", "registered"], 0]],
                    c.podiumGold,
                    c.white,
                  ],
              circleStrokeWidth: lightPins
                ? ["case", ["==", ["get", "selected"], 1], 2.5, 2]
                : 2,
            }}
          />
          <SymbolLayer
            id="sporting-world-label"
            slot="top"
            filter={showAllPinLabels ? undefined : ["==", ["get", "selected"], 1]}
            style={{
              textField: ["get", "shortLabel"],
              textSize: showAllPinLabels ? 11 : 12.5,
              textFont: ["DIN Pro Bold", "Arial Unicode MS Bold"],
              textColor: lightPins ? GLOBE_PIN_LABEL_INK : c.white,
              textHaloColor: lightPins ? GLOBE_PIN_LABEL_HALO : "#142b3b",
              textHaloWidth: 2.5,
              textAnchor: "bottom",
              textOffset: [0, -1.35],
              textAllowOverlap: showAllPinLabels,
              textIgnorePlacement: true,
              textOptional: !showAllPinLabels,
            }}
          />
        </ShapeSource>
        <ShapeSource id="sporting-world-pulse" shape={pulseShape}>
          <AnimatedCircleLayer
            id="sporting-world-pulse-ring"
            slot="top"
            style={{
              circleColor: c.podiumGold,
              circleEmissiveStrength: 1,
              circleRadius: pulseRadius as unknown as number,
              circleOpacity: pulseOpacity as unknown as number,
              circleStrokeWidth: 0,
              circlePitchAlignment: "map",
            }}
          />
        </ShapeSource>
      </MapView>
    </Reanimated.View>
  );
}
