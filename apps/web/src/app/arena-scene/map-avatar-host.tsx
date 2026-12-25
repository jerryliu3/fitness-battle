"use client";

import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { useEffect, useRef, useState } from "react";
import {
  EXPERIMENT_FLAGS,
  Spring,
  buildHybridBuildingLayers,
  clampDt,
  habitOf,
  hybridBasemapConfig,
  isExperimentEnabled,
  unwrapAngleDeg,
} from "@fitness-battle/shared";
import {
  MapboxTileGate,
  attachHybridFacades,
  attachMapboxHygiene,
  createMapboxRacersLayer,
  type MapboxRacerRunner,
  type MapboxRacersController,
  type Mode,
} from "@fitness-battle/pursuit/racer";
import { webEnv } from "@/lib/env";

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
  const controllerRef = useRef<MapboxRacersController | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [mode, setMode] = useState<Mode>("run");
  const [scale, setScale] = useState(8);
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
    controllerRef.current?.setVisualScale(scale);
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
    const gate = new MapboxTileGate();
    const map = new mapboxgl.Map({
      container,
      transformRequest: gate.ask as mapboxgl.RequestTransformFunction,
      style: "mapbox://styles/mapbox/standard",
      config: { basemap: hybridBasemapConfig(false) as Record<string, string | number | boolean> },
      center: start,
      zoom: 17.2,
      pitch: 62,
      bearing: 28,
      antialias: true,
    });
    const detachHygiene = attachMapboxHygiene(map as unknown as Parameters<typeof attachMapboxHygiene>[0]);

    const racers = createMapboxRacersLayer({
      origin: start,
      assetsBaseUrl: "/avatar",
      visualScale: scale,
      minZoom: 14,
    });
    controllerRef.current = racers;

    let detachFacades: (() => void) | null = null;
    let raf = 0;
    let disposed = false;

    map.on("style.load", () => {
      if (disposed) return;
      map.addSource("houses", {
        type: "vector",
        url: "mapbox://mapbox.mapbox-streets-v8",
      });
      detachFacades = attachHybridFacades(map, start[1], habitOf(start[0], start[1]), false);
      for (const layerSpec of buildHybridBuildingLayers(start[0], start[1], { nearZoom: 15 })) {
        map.addLayer(layerSpec as unknown as mapboxgl.AnyLayer);
      }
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
        slot: "middle",
        paint: {
          "line-color": "#c8ee3f",
          "line-width": 6,
          "line-opacity": 0.85,
        },
      });
      map.addLayer(racers.layer as unknown as mapboxgl.CustomLayerInterface);

      const lonSpring = new Spring(start[0], 0.14);
      const latSpring = new Spring(start[1], 0.14);
      const bearingSpring = new Spring(28, 0.16);
      let lastNow = performance.now();
      let elapsed = 0;
      const tick = (now: number) => {
        if (disposed) return;
        const dt = clampDt(now - lastNow);
        lastNow = now;
        elapsed += dt;
        const speed = modeRef.current === "drive" ? 0.03 : modeRef.current === "ride" ? 0.02 : 0.012;
        const base = elapsed * speed;

        const lead = lerpRoute(base);
        const second = lerpRoute(base - 0.022);
        const third = lerpRoute(base - 0.04);
        const pace = lerpRoute(base + 0.012);

        const list: MapboxRacerRunner[] = [
          {
            id: "you",
            lngLat: lead.lngLat,
            bearing: lead.bearing,
            distanceM: elapsed * 4.2,
            mode: modeRef.current,
            priority: true,
          },
          {
            id: "r2",
            lngLat: offsetRight(second.lngLat, second.bearing, 4.5),
            bearing: second.bearing,
            distanceM: elapsed * 3.9,
            mode: modeRef.current,
          },
          {
            id: "r3",
            lngLat: offsetRight(third.lngLat, third.bearing, -4.5),
            bearing: third.bearing,
            distanceM: elapsed * 3.6,
            mode: modeRef.current,
          },
          {
            id: "ghost",
            lngLat: offsetRight(pace.lngLat, pace.bearing, -2.5),
            bearing: pace.bearing,
            distanceM: elapsed * 4.4,
            mode: modeRef.current,
            ghost: true,
          },
        ];

        racers.setRunners(list);
        if (followRef.current) {
          const nextLon = lonSpring.to(unwrapAngleDeg(lonSpring.x, lead.lngLat[0]), dt);
          const nextLat = latSpring.to(lead.lngLat[1], dt);
          const nextBearing = bearingSpring.to(unwrapAngleDeg(bearingSpring.x, lead.bearing), dt);
          map.jumpTo({
            center: [nextLon, nextLat],
            bearing: nextBearing,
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
      detachFacades?.();
      detachHygiene();
      gate.close();
      racers.dispose();
      controllerRef.current = null;
      map.remove();
    };
  }, [enabled]);

  if (enabled === null) return null;
  if (!enabled) {
    return (
      <div style={centerMsgStyle}>
        3D city map view is turned off. Enable <strong>Enroll in experiments</strong> in
        Settings or set <code>NEXT_PUBLIC_EXPERIMENT_MAPBOX_3D_AVATARS=true</code>.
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
            min={2}
            max={24}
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
