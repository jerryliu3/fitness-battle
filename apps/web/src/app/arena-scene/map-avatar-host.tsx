"use client";

import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { useEffect, useRef, useState } from "react";
import {
  EXPERIMENT_FLAGS,
  isExperimentEnabled,
} from "@fitness-battle/shared";
import type { Mode } from "@fitness-battle/pursuit/racer";
import { webEnv } from "@/lib/env";
import { MapboxAvatarLayer, type MapAvatarRunner } from "./mapbox-avatar-layer";

// Real Central Park West Drive coordinates for evaluating city-street scale & lighting.
const CITY_ROUTE: [number, number][] = [
  [-73.9735, 40.7681],
  [-73.9721, 40.7699],
  [-73.9708, 40.7717],
  [-73.9693, 40.7736],
  [-73.9679, 40.7755],
  [-73.9668, 40.7774],
  [-73.9658, 40.7793],
  [-73.9645, 40.7812],
];

function lerpRoute(t: number): { lngLat: [number, number]; bearing: number } {
  const n = CITY_ROUTE.length - 1;
  const clamped = ((t % 1) + 1) % 1;
  const f = clamped * n;
  const i = Math.min(n - 1, Math.floor(f));
  const local = f - i;
  const [lng1, lat1] = CITY_ROUTE[i]!;
  const [lng2, lat2] = CITY_ROUTE[i + 1]!;
  const lng = lng1 + (lng2 - lng1) * local;
  const lat = lat1 + (lat2 - lat1) * local;
  const dLng = (lng2 - lng1) * Math.cos((lat * Math.PI) / 180);
  const dLat = lat2 - lat1;
  const bearing = (Math.atan2(dLng, dLat) * 180) / Math.PI;
  return { lngLat: [lng, lat], bearing };
}

function offsetRight(
  [lng, lat]: [number, number],
  bearingDeg: number,
  metersRight: number,
): [number, number] {
  const rad = ((bearingDeg + 90) * Math.PI) / 180;
  const dEast = Math.sin(rad) * metersRight;
  const dNorth = Math.cos(rad) * metersRight;
  const dLat = dNorth / 111_320;
  const dLng = dEast / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [lng + dLng, lat + dLat];
}

function checkEnabled(): boolean {
  const params = new URLSearchParams(window.location.search);
  const userId = params.get("userId");
  const enrolled = params.get("enrolled") === "true";
  const w = window as unknown as {
    posthog?: { isFeatureEnabled?: (key: string) => boolean | undefined };
  };
  const remote = w.posthog?.isFeatureEnabled?.(EXPERIMENT_FLAGS.mapbox3dAvatars);
  return isExperimentEnabled({
    enrolled,
    enabled: webEnv.experimentMapbox3dAvatars,
    allowlist: webEnv.experimentMapbox3dAvatarsUsers,
    userId,
    remoteFlag: typeof remote === "boolean" ? remote : null,
  });
}

export function MapAvatarHost() {
  const containerRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<MapboxAvatarLayer | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [mode, setMode] = useState<Mode>("run");
  const [scale, setScale] = useState(14);
  const [follow, setFollow] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const modeRef = useRef<Mode>(mode);
  const followRef = useRef(follow);
  modeRef.current = mode;
  followRef.current = follow;

  useEffect(() => {
    setEnabled(checkEnabled());
  }, []);

  useEffect(() => {
    layerRef.current?.setVisualScale(scale);
  }, [scale]);

  useEffect(() => {
    if (!enabled) return;
    if (!webEnv.mapboxAccessToken) {
      setError("Map access token is not configured.");
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    mapboxgl.accessToken = webEnv.mapboxAccessToken;
    const start = CITY_ROUTE[0]!;
    const map = new mapboxgl.Map({
      container,
      style: "mapbox://styles/mapbox/standard",
      center: start,
      zoom: 17.2,
      pitch: 62,
      bearing: 28,
      antialias: true,
    });

    const layer = new MapboxAvatarLayer({
      origin: start,
      assetsBaseUrl: "/avatar",
      visualScale: scale,
    });
    layerRef.current = layer;

    let raf = 0;
    let disposed = false;

    map.on("style.load", () => {
      if (disposed) return;
      map.addLayer(layer);
      map.addSource("city-route", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: CITY_ROUTE },
        },
      });
      map.addLayer({
        id: "city-route-line",
        type: "line",
        source: "city-route",
        paint: {
          "line-color": "#c8ee3f",
          "line-width": 6,
          "line-opacity": 0.78,
        },
      });

      const t0 = performance.now();
      const tick = (now: number) => {
        if (disposed) return;
        const elapsed = (now - t0) / 1000;
        const speed = modeRef.current === "drive" ? 0.03 : modeRef.current === "ride" ? 0.02 : 0.012;
        const base = elapsed * speed;

        const lead = lerpRoute(base);
        const second = lerpRoute(base - 0.022);
        const third = lerpRoute(base - 0.04);
        const pace = lerpRoute(base + 0.012);

        const runners: MapAvatarRunner[] = [
          {
            id: "you",
            name: "You",
            lngLat: lead.lngLat,
            bearing: lead.bearing,
            distanceM: elapsed * 18,
            mode: modeRef.current,
          },
          {
            id: "r2",
            name: "Runner 2",
            lngLat: offsetRight(second.lngLat, second.bearing, 5.5),
            bearing: second.bearing,
            distanceM: elapsed * 16.5,
            mode: modeRef.current,
          },
          {
            id: "r3",
            name: "Runner 3",
            lngLat: offsetRight(third.lngLat, third.bearing, -5.5),
            bearing: third.bearing,
            distanceM: elapsed * 15,
            mode: modeRef.current,
          },
          {
            id: "ghost",
            name: "Pace",
            lngLat: offsetRight(pace.lngLat, pace.bearing, -2.5),
            bearing: pace.bearing,
            distanceM: elapsed * 18.5,
            mode: modeRef.current,
            ghost: true,
          },
        ];

        layer.setRunners(runners);
        if (followRef.current) {
          map.jumpTo({
            center: lead.lngLat,
            bearing: lead.bearing,
            pitch: 62,
          });
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      layerRef.current = null;
      map.remove();
    };
  }, [enabled]);

  if (enabled === null) return null;
  if (!enabled) {
    return (
      <div style={centerMsgStyle}>
        3D city map view is turned off. Enable the <code>mapbox_3d_avatars</code>{" "}
        experiment flag or set <code>NEXT_PUBLIC_EXPERIMENT_MAPBOX_3D_AVATARS=true</code>.
      </div>
    );
  }
  if (error) return <div style={centerMsgStyle}>{error}</div>;

  return (
    <div style={{ position: "fixed", inset: 0, overflow: "hidden" }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      <div style={toolbarStyle}>
        {(["run", "ride", "drive"] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            style={chipStyle(mode === m)}
          >
            {m[0]!.toUpperCase() + m.slice(1)}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={follow}
          onClick={() => setFollow((f) => !f)}
          style={chipStyle(follow)}
        >
          {follow ? "Follow" : "Free camera"}
        </button>
        <label style={sliderLabelStyle}>
          <span>Scale {scale}×</span>
          <input
            type="range"
            min={4}
            max={28}
            step={1}
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}

const centerMsgStyle: React.CSSProperties = {
  height: "100dvh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 24,
  textAlign: "center",
  fontFamily: "system-ui, -apple-system, sans-serif",
  fontSize: 14,
  color: "#4e5854",
  background: "#eef1ec",
  gap: 6,
  flexWrap: "wrap",
};

const toolbarStyle: React.CSSProperties = {
  position: "fixed",
  left: 12,
  right: 12,
  bottom: 20,
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  padding: "10px 12px",
  borderRadius: 16,
  background: "rgba(255,255,255,0.92)",
  boxShadow: "0 6px 24px rgba(22,27,24,0.16)",
  fontFamily: "system-ui, -apple-system, sans-serif",
};

const chipStyle = (active: boolean): React.CSSProperties => ({
  borderRadius: 999,
  padding: "6px 12px",
  fontSize: 12,
  fontWeight: 700,
  border: active ? "1px solid #161b18" : "1px solid #d5dcd3",
  background: active ? "#161b18" : "#ffffff",
  color: active ? "#d4f24a" : "#161b18",
  cursor: "pointer",
});

const sliderLabelStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  fontSize: 12,
  fontWeight: 600,
  color: "#161b18",
};
