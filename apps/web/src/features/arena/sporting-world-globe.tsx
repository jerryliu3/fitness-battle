"use client";

import { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import {
  adaptiveGlobeSpinDegPerSec,
  normalizeLongitude,
  selectHorizonSpinPin,
  selectNearestVisiblePin,
  unwrapLongitudeNear,
  type SportingWorldPin,
} from "@fitness-battle/shared";
import { webEnv } from "@/lib/env";
import { addMapboxAttribution, mapboxAttributionOptions } from "@/components/maps/mapbox-attribution";

export default function SportingWorldGlobeWeb({
  pins,
  selectedId,
  highlightedId,
  focusRequest = 0,
  zoom,
  cameraDurationMs = 360,
  animationMode = "easeTo",
  lightPins = false,
  paddingTop = 0,
  paddingBottom = 0,
  interactive = true,
  autoSpin = false,
  showAllPinLabels = false,
  spinLatitude = 26,
  dark,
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
  cameraDurationMs?: number;
  animationMode?: "easeTo" | "flyTo";
  lightPins?: boolean;
  paddingTop?: number;
  paddingBottom?: number;
  interactive?: boolean;
  autoSpin?: boolean;
  showAllPinLabels?: boolean;
  spinLatitude?: number;
  dark: boolean;
  onMapGestureBegin?: () => void;
  onSelectPin: (id: string) => void;
  onAutoSelectPin?: (id: string) => void;
  onZoomChange: (zoom: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const readyRef = useRef(false);
  const markersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const selected = pins.find((p) => p.id === selectedId) ?? pins[0];
  const [previewPinId, setPreviewPinId] = useState<string | null>(null);
  const activeHighlight = previewPinId ?? (highlightedId === undefined ? selected?.id ?? null : highlightedId);
  const callbacksRef = useRef({ onSelectPin, onAutoSelectPin, onZoomChange, onMapGestureBegin });
  callbacksRef.current = { onSelectPin, onAutoSelectPin, onZoomChange, onMapGestureBegin };
  const cameraDurationRef = useRef(cameraDurationMs);
  cameraDurationRef.current = cameraDurationMs;
  const animationModeRef = useRef(animationMode);
  animationModeRef.current = animationMode;
  const currentPinIdRef = useRef(activeHighlight ?? selected?.id ?? "");
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const darkRef = useRef(dark);
  darkRef.current = dark;

  const programmaticUntilRef = useRef(0);
  const lastReportedZoomRef = useRef(zoom);
  const userInteractedRef = useRef(false);
  const zoomPropRef = useRef(zoom);
  zoomPropRef.current = zoom;
  const paddingRef = useRef({ top: paddingTop, bottom: paddingBottom, left: 0, right: 0 });
  paddingRef.current = { top: paddingTop, bottom: paddingBottom, left: 0, right: 0 };
  const autoSpinRef = useRef(autoSpin);
  autoSpinRef.current = autoSpin;
  const userAdjustedZoomRef = useRef(false);
  const spinLatitudeRef = useRef(spinLatitude);
  spinLatitudeRef.current = spinLatitude;
  const spinLngRef = useRef(selected?.coordinate[0] ?? 0);
  const spinCameraLngRef = useRef(selected?.coordinate[0] ?? 0);

  useEffect(() => {
    const nextId = activeHighlight ?? selected?.id ?? "";
    if (nextId && Date.now() >= programmaticUntilRef.current) {
      currentPinIdRef.current = nextId;
    }
  }, [activeHighlight, selected?.id]);

  useEffect(() => {
    if (!container.current || !webEnv.mapboxAccessToken || !selected) return;
    let map: mapboxgl.Map;
    try {
      map = new mapboxgl.Map({
        container: container.current,
        accessToken: webEnv.mapboxAccessToken,
        style: "mapbox://styles/mapbox/standard",
        projection: "globe",
        center: autoSpin ? [selected.coordinate[0], spinLatitude] : selected.coordinate,
        zoom,
        pitch: 0,
        bearing: 0,
        minZoom: 0,
        maxZoom: 13,
        pitchWithRotate: false,
        antialias: true,
        ...mapboxAttributionOptions,
      });
    } catch {
      return;
    }
    mapRef.current = map;
    map.setPadding(paddingRef.current);
    addMapboxAttribution(map);

    map.on("load", () => {
      readyRef.current = true;
      try {
        map.setConfigProperty("basemap", "lightPreset", darkRef.current ? "night" : "day");
        map.setFog({
          color: "rgba(0,0,0,0)",
          "high-color": "rgba(0,0,0,0)",
          "space-color": "rgba(0,0,0,0)",
          "horizon-blend": 0,
          "star-intensity": 0,
        });
      } catch {}
    });

    map.on("movestart", (event) => {
      userInteractedRef.current = Boolean(event.originalEvent);
      if (event.originalEvent) callbacksRef.current.onMapGestureBegin?.();
    });

    map.on("moveend", () => {
      if (
        userInteractedRef.current &&
        callbacksRef.current.onAutoSelectPin &&
        Date.now() >= programmaticUntilRef.current
      ) {
        const center = map.getCenter();
        const nearestId = selectNearestVisiblePin(
          pinsRef.current,
          [center.lng, center.lat],
          currentPinIdRef.current,
          map.getZoom(),
        );
        currentPinIdRef.current = nearestId;
        callbacksRef.current.onAutoSelectPin(nearestId);
      }
      userInteractedRef.current = false;
      setPreviewPinId(null);
    });

    map.on("move", () => {
      if (autoSpinRef.current && !userInteractedRef.current && Date.now() >= programmaticUntilRef.current) {
        const c = map.getCenter();
        spinCameraLngRef.current = unwrapLongitudeNear(spinCameraLngRef.current, c.lng);
        spinLngRef.current = normalizeLongitude(spinCameraLngRef.current);
      }
      if (!userInteractedRef.current || Date.now() < programmaticUntilRef.current) {
        return;
      }
      const center = map.getCenter();
      const nearestId = selectNearestVisiblePin(
        pinsRef.current,
        [center.lng, center.lat],
        currentPinIdRef.current,
        map.getZoom(),
      );
      if (nearestId !== currentPinIdRef.current) {
        currentPinIdRef.current = nearestId;
        setPreviewPinId(nearestId);
      }
    });

    map.on("zoomend", () => {
      const nextZoom = map.getZoom();
      lastReportedZoomRef.current = nextZoom;
      if (Date.now() >= programmaticUntilRef.current && Math.abs(nextZoom - zoomPropRef.current) > 0.25) {
        userAdjustedZoomRef.current = true;
      }
      callbacksRef.current.onZoomChange(nextZoom);
    });

    return () => {
      readyRef.current = false;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    try {
      map.setConfigProperty("basemap", "lightPreset", dark ? "night" : "day");
    } catch {}
  }, [dark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (interactive) {
      map.dragPan.enable();
      map.scrollZoom.enable();
      map.touchZoomRotate.enable();
      map.doubleClickZoom.enable();
    } else {
      userAdjustedZoomRef.current = false;
      map.dragPan.disable();
      map.scrollZoom.disable();
      map.touchZoomRotate.disable();
      map.doubleClickZoom.disable();
    }
  }, [interactive]);

  useEffect(() => {
    if (focusRequest === 0) return;
    const map = mapRef.current;
    if (!map || !selected) return;
    if (autoSpinRef.current) return;
    const targetZoom = !autoSpinRef.current && userAdjustedZoomRef.current ? map.getZoom() : zoomPropRef.current;
    currentPinIdRef.current = selected.id;
    spinLngRef.current = selected.coordinate[0];
    spinCameraLngRef.current = selected.coordinate[0];
    programmaticUntilRef.current = Date.now() + cameraDurationRef.current + 180;
    lastReportedZoomRef.current = targetZoom;
    const opts = {
      center: selected.coordinate,
      zoom: targetZoom,
      padding: paddingRef.current,
      duration: cameraDurationRef.current,
    };
    if (animationModeRef.current === "flyTo") map.flyTo(opts);
    else map.easeTo(opts);
  }, [focusRequest]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || interactive || Date.now() < programmaticUntilRef.current) return;
    lastReportedZoomRef.current = zoom;
    map.jumpTo({ zoom, padding: { top: paddingTop, bottom: paddingBottom, left: 0, right: 0 } });
  }, [zoom, paddingTop, paddingBottom, interactive]);

  useEffect(() => {
    if (!autoSpin) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    spinCameraLngRef.current = unwrapLongitudeNear(spinCameraLngRef.current, spinLngRef.current);
    const STEP_MS = 120;
    const SEGMENT_MS = 145;
    let lastTs = performance.now();
    let lastSwitchAt = lastTs;

    const step = () => {
      const map = mapRef.current;
      const now = performance.now();
      if (!map || !readyRef.current || Date.now() < programmaticUntilRef.current) {
        lastTs = now;
        return;
      }
      const dt = Math.min(240, Math.max(0, now - lastTs));
      lastTs = now;
      spinLngRef.current = normalizeLongitude(spinCameraLngRef.current);
      const center: [number, number] = [spinLngRef.current, spinLatitudeRef.current];
      const speed = adaptiveGlobeSpinDegPerSec(pinsRef.current, center);
      const dtDeg = (speed * dt) / 1000;
      const segDeg = (speed * SEGMENT_MS) / 1000;
      spinCameraLngRef.current += dtDeg;
      spinLngRef.current = normalizeLongitude(spinCameraLngRef.current);
      const targetLng = spinCameraLngRef.current + segDeg;
      const targetZoom = zoomPropRef.current;
      lastReportedZoomRef.current = targetZoom;
      map.easeTo({
        center: [targetLng, spinLatitudeRef.current],
        zoom: targetZoom,
        padding: paddingRef.current,
        duration: SEGMENT_MS,
        easing: (t) => t,
      });

      if (callbacksRef.current.onAutoSelectPin) {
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
          callbacksRef.current.onAutoSelectPin(nearestId);
        }
      }
    };

    step();
    const timer = window.setInterval(step, STEP_MS);
    return () => window.clearInterval(timer);
  }, [autoSpin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();

    for (const pin of pins) {
      const isSelected = pin.id === activeHighlight;
      const labelText = pin.kind === "special" ? `★ ${pin.shortLabel}` : pin.shortLabel;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sporting-world-marker";
      btn.dataset.kind = pin.kind;
      btn.dataset.registered = pin.registered ? "true" : "false";
      btn.dataset.selected = isSelected ? "true" : "false";
      if (lightPins) btn.dataset.lightPins = "true";
      if (showAllPinLabels) btn.dataset.showAllLabels = "true";
      btn.setAttribute("aria-label", `${labelText}, ${pin.status ?? "Open"}`);
      btn.onclick = (e) => {
        e.stopPropagation();
        currentPinIdRef.current = pin.id;
        setPreviewPinId(null);
        programmaticUntilRef.current = Date.now() + cameraDurationRef.current + 180;
        userInteractedRef.current = false;
        const opts = { center: pin.coordinate, zoom: lastReportedZoomRef.current, duration: cameraDurationRef.current };
        if (animationModeRef.current === "flyTo") map.flyTo(opts);
        else map.easeTo(opts);
        callbacksRef.current.onSelectPin(pin.id);
      };
      if (isSelected || showAllPinLabels) {
        const label = document.createElement("span");
        label.className = "sporting-world-marker-pill";
        label.textContent = labelText;
        btn.appendChild(label);
      }
      const dot = document.createElement("span");
      dot.className = "sporting-world-marker-dot";
      btn.appendChild(dot);

      const marker = new mapboxgl.Marker({ element: btn, anchor: "bottom" })
        .setLngLat(pin.coordinate)
        .addTo(map);
      markersRef.current.set(pin.id, marker);
    }
  }, [pins, activeHighlight, showAllPinLabels, lightPins]);

  return <div ref={container} className="sporting-world-canvas" />;
}
