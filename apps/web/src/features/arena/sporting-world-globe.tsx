"use client";

import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { getAppColors, type SportingWorldPin } from "@fitness-battle/shared";
import { webEnv } from "@/lib/env";
import { addMapboxAttribution, mapboxAttributionOptions } from "@/components/maps/mapbox-attribution";

function fogPaperColor(dark: boolean) {
  return getAppColors(dark ? "dark" : "light").paper;
}

export default function SportingWorldGlobeWeb({
  pins,
  selectedId,
  zoom,
  dark,
  onSelectPin,
  onZoomChange,
}: {
  pins: readonly SportingWorldPin[];
  selectedId: string;
  zoom: number;
  dark: boolean;
  onSelectPin: (id: string) => void;
  onZoomChange: (zoom: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const readyRef = useRef(false);
  const markersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const callbacksRef = useRef({ onSelectPin, onZoomChange });
  callbacksRef.current = { onSelectPin, onZoomChange };
  const darkRef = useRef(dark);
  darkRef.current = dark;

  const selected = pins.find((p) => p.id === selectedId) ?? pins[0];
  const lastCenteredIdRef = useRef(selected?.id ?? "");
  const lastReportedZoomRef = useRef(zoom);

  useEffect(() => {
    if (!container.current || !webEnv.mapboxAccessToken || !selected) return;
    let map: mapboxgl.Map;
    try {
      map = new mapboxgl.Map({
        container: container.current,
        accessToken: webEnv.mapboxAccessToken,
        style: "mapbox://styles/mapbox/standard",
        projection: "globe",
        center: selected.coordinate,
        zoom,
        pitch: 0,
        bearing: 0,
        minZoom: 0.2,
        maxZoom: 13,
        pitchWithRotate: false,
        antialias: true,
        ...mapboxAttributionOptions,
      });
    } catch {
      return;
    }
    mapRef.current = map;
    addMapboxAttribution(map);

    map.on("load", () => {
      readyRef.current = true;
      const isDark = darkRef.current;
      const paper = fogPaperColor(isDark);
      try {
        map.setConfigProperty("basemap", "lightPreset", isDark ? "night" : "day");
        map.setFog({
          color: paper,
          "high-color": paper,
          "space-color": paper,
          "horizon-blend": 0.04,
          "star-intensity": 0,
        });
      } catch {}
    });

    map.on("zoomend", () => {
      const nextZoom = map.getZoom();
      lastReportedZoomRef.current = nextZoom;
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
    const paper = fogPaperColor(dark);
    try {
      map.setConfigProperty("basemap", "lightPreset", dark ? "night" : "day");
      map.setFog({
        color: paper,
        "high-color": paper,
        "space-color": paper,
        "horizon-blend": 0.04,
        "star-intensity": 0,
      });
    } catch {}
  }, [dark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selected) return;
    const pinChanged = selected.id !== lastCenteredIdRef.current;
    const programmaticZoom = Math.abs(zoom - lastReportedZoomRef.current) > 0.08;
    if (!pinChanged && !programmaticZoom) return;
    lastCenteredIdRef.current = selected.id;
    lastReportedZoomRef.current = zoom;
    map.easeTo({ center: selected.coordinate, zoom, duration: 380 });
  }, [selected?.id, selected?.coordinate[0], selected?.coordinate[1], zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();

    for (const pin of pins) {
      const isSelected = pin.id === selected?.id;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sporting-world-marker";
      btn.dataset.selected = isSelected ? "true" : "false";
      btn.setAttribute("aria-label", `${pin.shortLabel}, ${pin.status}`);
      btn.onclick = (e) => {
        e.stopPropagation();
        callbacksRef.current.onSelectPin(pin.id);
      };
      if (isSelected) {
        const label = document.createElement("span");
        label.className = "sporting-world-marker-pill";
        label.textContent = pin.shortLabel;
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
  }, [pins, selected?.id]);

  return <div ref={container} className="sporting-world-canvas" />;
}
