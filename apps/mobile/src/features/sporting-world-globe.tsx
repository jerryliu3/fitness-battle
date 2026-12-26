import { useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from "react";
import { Easing } from "react-native";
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
  MEDAL_GOLD,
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
const PULSE_DURATION_MS = 1800;
const easePulse = Easing.out(Easing.quad);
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
  horizon = false,
  spinLatitude = 26,
  scrollY,
  pullOffset,
  paddingTop = 0,
  paddingBottom = 0,
  logoPosition = { bottom: 6, left: 16 },
  onMapGestureBegin,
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
  /** Screen 0 labels every city and uses gold-outlined pins. */
  horizon?: boolean;
  spinLatitude?: number;
  scrollY?: SharedValue<number>;
  pullOffset?: SharedValue<number>;
  paddingTop?: number;
  paddingBottom?: number;
  logoPosition?: ComponentProps<typeof MapView>["logoPosition"];
  onMapGestureBegin?: () => void;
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
  const mapRef = useRef<ComponentRef<typeof MapView>>(null);
  const viewportRef = useRef({ width: 0, height: 0 });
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

    let stopped = false;
    let projecting = false;

    const step = async () => {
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

      const map = mapRef.current;
      if (projecting || !map || viewportRef.current.width <= 0 || !onAutoSelectPinRef.current) return;
      const currentId = currentPinIdRef.current;
      const nextId = selectHorizonSpinPin(
        pinsRef.current,
        [spinLngRef.current, spinLatitudeRef.current],
        currentId,
        targetZoom,
        now - lastSwitchAt,
        speed,
      );
      if (nextId === currentId) return;

      const nextPin = pinsRef.current.find((pin) => pin.id === nextId);
      if (!nextPin) return;
      projecting = true;
      try {
        const [x, y] = await map.getPointInView(nextPin.coordinate);
        if (stopped || !autoSpinRef.current || currentPinIdRef.current !== currentId ||
            !pinsRef.current.includes(nextPin)) return;

        // The live camera projection accounts for globe curvature, zoom, and padding.
        const { width, height } = viewportRef.current;
        if (!(x >= 0 && x <= width * (2 / 3) && y >= 0 && y < height)) return;
        currentPinIdRef.current = nextId;
        lastSwitchAt = Date.now();
        onAutoSelectPinRef.current?.(nextId);
      } catch {
        // Projection can be unavailable while the native map loads. Retry on the next tick.
      } finally {
        projecting = false;
      }
    };

    void step();
    const timer = setInterval(step, STEP_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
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

  const pulseShape = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => {
    const pin = pins.find((p) => p.id === activeHighlightId);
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
  }, [pins, activeHighlightId]);

  return (
    <Reanimated.View
      pointerEvents="box-none"
      onLayout={({ nativeEvent: { layout } }) => { viewportRef.current = layout; }}
      style={[{ flex: 1, backgroundColor: "transparent" }, pullStyle]}
    >
      <MapView
        ref={mapRef}
        transparent
        style={{ flex: 1, backgroundColor: "transparent" }}
        styleURL="mapbox://styles/mapbox/standard"
        projection="globe"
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
              circleColor: [
                "case",
                ["==", ["get", horizon ? "selected" : "registered"], 1],
                c.podiumGold,
                horizon || lightPins ? c.white : unregisteredFill,
              ],
              circleEmissiveStrength: 1,
              circleStrokeColor: horizon
                ? c.podiumGold
                : lightPins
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
            filter={horizon ? undefined : ["==", ["get", "selected"], 1]}
            style={{
              textField: ["get", "shortLabel"],
              textSize: horizon ? 11 : 12.5,
              textFont: ["DIN Pro Bold", "Arial Unicode MS Bold"],
              textColor: lightPins ? GLOBE_PIN_LABEL_INK : c.white,
              textHaloColor: lightPins ? GLOBE_PIN_LABEL_HALO : "#142b3b",
              textHaloWidth: 2.5,
              textAnchor: "bottom",
              textOffset: [0, -1.35],
              textAllowOverlap: horizon,
              textIgnorePlacement: true,
              textOptional: !horizon,
            }}
          />
        </ShapeSource>
        <ShapeSource id="sporting-world-pulse" shape={pulseShape}>
          <CityPulseLayer lightPins={lightPins} reduced={reduced} />
        </ShapeSource>
      </MapView>
    </Reanimated.View>
  );
}

function CityPulseLayer({ sourceID, lightPins, reduced }: {
  sourceID?: string;
  lightPins: boolean;
  reduced: boolean;
}) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    setProgress(0);
    if (reduced) return;

    let start: number | undefined;
    let frame: number;
    const tick = (now: number) => {
      start ??= now;
      setProgress(easePulse(((now - start) % PULSE_DURATION_MS) / PULSE_DURATION_MS));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  // Fade in at the origin, then fade out as the pulse expands.
  const opacity = progress <= 0.06
    ? (progress / 0.06) * 0.82
    : progress <= 0.4
      ? 0.82 - ((progress - 0.06) / 0.34) * 0.54
      : ((1 - progress) / 0.6) * 0.28;

  // Animated's imperative style updates can omit static paint, exposing Mapbox defaults.
  return (
    <CircleLayer
      id="sporting-world-pulse-ring"
      sourceID={sourceID}
      slot="top"
      style={{
        circleColor: MEDAL_GOLD.srgb,
        circleEmissiveStrength: lightPins ? 0 : 1,
        circleRadius: 6.5 + progress * (28 - 6.5),
        circleOpacity: reduced ? 0 : opacity,
        circleStrokeWidth: 0,
        circlePitchAlignment: "map",
      }}
    />
  );
}
