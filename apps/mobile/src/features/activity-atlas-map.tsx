import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import Mapbox, { Camera, CircleLayer, LineLayer, MapView, ShapeSource, StyleImport, SymbolLayer } from "@rnmapbox/maps";
import {
  sportingWorldEarthZoom, type AtlasRoute, type LngLat,
} from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useThemeColors } from "../theme";
import { useLocalLightPreset } from "../ui/use-local-light-preset";
import { useReducedMotion } from "../ui/use-reduced-motion";

Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);

export interface AtlasCameraTarget {
  center: LngLat;
  zoom?: number;
}

export default function ActivityAtlasMap({
  routes, width, profile, target, selected, onSelect, onError,
}: {
  routes: AtlasRoute[];
  width: number;
  profile: { label: string; coordinate: LngLat } | null;
  target: AtlasCameraTarget | null;
  selected: string | null;
  onSelect: (id: string) => void;
  onError: () => void;
}) {
  const c = useThemeColors();
  const lightPreset = useLocalLightPreset();
  const reducedMotion = useReducedMotion();
  const camera = useRef<ComponentRef<typeof Camera>>(null);
  const earthZoom = sportingWorldEarthZoom(Math.min(width, 330));
  const defaultCenter: LngLat = routes[0]?.lines[0][0] ?? profile?.coordinate ?? [0, 20];
  const initial = useRef({ centerCoordinate: defaultCenter, zoomLevel: earthZoom });
  const [loaded, setLoaded] = useState(false);
  const appliedTarget = useRef<AtlasCameraTarget | null>(null);
  // ShapeSource serializes its geometry on render. Keep the full history stable
  // when the selection or camera changes and draw the highlight separately.
  const routeLayer = useMemo(() => {
    const paths: GeoJSON.FeatureCollection<GeoJSON.MultiLineString> = {
      type: "FeatureCollection",
      features: routes.map(({ activity, lines }) => ({
        type: "Feature",
        id: activity.id,
        properties: { id: activity.id },
        geometry: { type: "MultiLineString", coordinates: lines },
      })),
    };
    return (
      <ShapeSource id="activity-atlas-routes" shape={paths} hitbox={{ width: 28, height: 28 }} onPress={event => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === "string") onSelect(id);
      }}>
        <LineLayer id="activity-atlas-route-lines" slot="middle"
          style={{
            lineColor: ["interpolate", ["linear"], ["zoom"], 4, c.tennis, 9, c.secondary],
            lineWidth: ["interpolate", ["linear"], ["zoom"], 2, 4.5, 10, 2.5],
            lineOpacity: 0.75,
            lineEmissiveStrength: 1,
            lineCap: "round",
            lineJoin: "round",
          }}
        />
      </ShapeSource>
    );
  }, [c.tennis, c.secondary, onSelect, routes]);
  const highlight = selected ? routes.find(({ activity }) => activity.id === selected) : undefined;

  useEffect(() => {
    if (!target || !loaded || appliedTarget.current === target || !camera.current) return;
    appliedTarget.current = target;
    camera.current.setCamera({
      centerCoordinate: target.center,
      zoomLevel: target.zoom ?? earthZoom,
      animationMode: reducedMotion ? "none" : "easeTo",
      animationDuration: reducedMotion ? 0 : 500,
    });
  }, [target, earthZoom, loaded, reducedMotion]);

  return (
    <MapView
      accessibilityLabel="Activity map. Drag to explore and pinch to zoom."
      style={{ flex: 1 }}
      styleURL="mapbox://styles/mapbox/standard"
      projection="globe"
      pitchEnabled={false}
      scaleBarEnabled={false}
      onDidFinishLoadingMap={() => setLoaded(true)}
      onMapLoadingError={event => { if (event?.type === "style") onError(); }}
    >
      <StyleImport id="basemap" existing config={{ lightPreset }} />
      <Camera
        ref={camera}
        defaultSettings={initial.current}
        minZoomLevel={0}
        maxZoomLevel={19}
      />
      {routeLayer}
      {highlight && <ShapeSource id="activity-atlas-highlight" shape={{
        type: "MultiLineString", coordinates: highlight.lines,
      }}>
        <LineLayer id="activity-atlas-highlight-line" slot="middle"
          style={{ lineColor: c.podiumGold, lineWidth: 5, lineEmissiveStrength: 1, lineCap: "round", lineJoin: "round" }}
        />
      </ShapeSource>}
      {profile && <ShapeSource id="activity-atlas-profile" shape={{
        type: "Feature", properties: { label: profile.label },
        geometry: { type: "Point", coordinates: profile.coordinate },
      }}>
        <CircleLayer id="activity-atlas-profile-pin" slot="top"
          style={{ circleRadius: 5, circleColor: c.podiumGold, circleStrokeColor: c.white, circleStrokeWidth: 1.5, circleEmissiveStrength: 1 }}
        />
        <SymbolLayer id="activity-atlas-profile-label" slot="top" maxZoomLevel={13}
          style={{ textField: ["get", "label"], textSize: 11, textAnchor: "bottom", textOffset: [0, -1], textColor: c.white, textHaloColor: "#142b3b", textHaloWidth: 2 }}
        />
      </ShapeSource>}
    </MapView>
  );
}
