import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import Mapbox, { Camera, CircleLayer, LineLayer, MapView, ShapeSource, StyleImport, SymbolLayer } from "@rnmapbox/maps";
import {
  activityAtlasHeat, atlasHeatRanks, ATLAS_HEAT_COLORS, sportingWorldAngularDistanceRad, type AtlasRoute, type LngLat, type SportingWorldPin, type SportingAtlasRoute,
} from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useThemeColors } from "../theme";
import { useLocalLightPreset } from "../ui/use-local-light-preset";
import { useSceneActive } from "../ui/use-scene-active";
import { useReducedMotion } from "../ui/use-reduced-motion";

Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);

export interface AtlasCameraTarget {
  center: LngLat;
  zoom: number;
  duration?: number;
  heading?: number;
}

function AtlasReplayMarker({ lines, color, running, onFinish }: {
  lines: LngLat[][]; color: string; running: boolean; onFinish: () => void;
}) {
  const points = useMemo(() => lines.flat(), [lines]);
  const [position, setPosition] = useState(points[0]);
  const elapsed = useRef(0);
  const distances = useMemo(() => {
    const distances = [0];
    for (let index = 1; index < points.length; index++) {
      distances.push(distances[index - 1] + sportingWorldAngularDistanceRad(points[index - 1], points[index]));
    }
    return distances;
  }, [points]);
  useEffect(() => {
    if (!running) return;
    const total = distances[distances.length - 1];
    let previous: number | undefined;
    let last = -Infinity;
    let segment = 1;
    let frame: number;
    const tick = (time: number) => {
      elapsed.current += previous === undefined ? 0 : time - previous;
      previous = time;
      const progress = Math.min(1, elapsed.current / 6500);
      if (progress === 1) { onFinish(); return; }
      if (time - last >= 32) {
        last = time;
        const distance = progress * total;
        while (segment < points.length - 1 && distances[segment] <= distance) segment++;
        const span = distances[segment] - distances[segment - 1];
        const fraction = span > 0 ? (distance - distances[segment - 1]) / span : 0;
        const [lng, lat] = points[segment - 1];
        const [nextLng, nextLat] = points[segment];
        const delta = ((nextLng - lng + 540) % 360) - 180;
        setPosition([((lng + delta * fraction + 540) % 360) - 180, lat + (nextLat - lat) * fraction]);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [points, distances, running, onFinish]);

  return <ShapeSource id="atlas-replay-position" shape={{ type: "Point", coordinates: position }}>
    <CircleLayer id="atlas-replay-marker" slot="top" style={{
      circleColor: color, circleRadius: 6, circleStrokeColor: "#fff", circleStrokeWidth: 2, circleEmissiveStrength: 1,
    }} />
  </ShapeSource>;
}

export default function ActivityAtlasMap({
  routes, raceRoutes, selectedRaceRoute, onSelectRaceRoute, pins, layer, profile, initialCamera, target, selected, raceId, replay, onReplayFinish, onSelect, onSelectRace, onCameraIdle, paddingTop, paddingBottom, ornamentBottom, onMapPress, onClusterPress, onError,
}: {
  routes: AtlasRoute[];
  raceRoutes: readonly SportingAtlasRoute[];
  selectedRaceRoute: string;
  onSelectRaceRoute: (id: string) => void;
  pins: readonly SportingWorldPin[];
  layer: "activities" | "races";
  profile: { label: string; coordinate: LngLat } | null;
  initialCamera?: AtlasCameraTarget | null;
  target: AtlasCameraTarget | null;
  selected: string | null;
  onSelect: (id: string) => void;
  raceId: string;
  replay: "idle" | "playing" | "paused";
  onReplayFinish: () => void;
  onSelectRace: (id: string) => void;
  onCameraIdle: (target: AtlasCameraTarget) => void;
  paddingTop: number;
  paddingBottom: number;
  ornamentBottom: number;
  onMapPress: () => void;
  onClusterPress: (center: LngLat, zoom: number) => void;
  onError: () => void;
}) {
  const c = useThemeColors();
  const lightPreset = useLocalLightPreset();
  const reducedMotion = useReducedMotion();
  const sceneActive = useSceneActive();
  useEffect(() => {
    if (replay !== "idle" && (!sceneActive || reducedMotion)) onReplayFinish();
  }, [replay, sceneActive, reducedMotion, onReplayFinish]);
  const camera = useRef<ComponentRef<typeof Camera>>(null);
  const defaultCenter: LngLat = routes[0]?.lines[0][0] ?? profile?.coordinate ?? [0, 20];
  const initialCameraSettings = useMemo(() => {
    const center = initialCamera?.center ?? defaultCenter;
    const zoom = initialCamera?.zoom ?? 1.1;
    return {
      centerCoordinate: center,
      zoomLevel: zoom,
      heading: initialCamera?.heading ?? 0,
      padding: { paddingTop, paddingBottom, paddingLeft: 0, paddingRight: 0 },
    };
  // Frozen on initial mount so React re-renders never snap the Mapbox camera back to globe view.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [loaded, setLoaded] = useState(false);
  const appliedTarget = useRef<AtlasCameraTarget | null>(null);
  // ShapeSource serializes its geometry on render. Keep the full history stable
  // when the selection or camera changes and draw the highlight separately.
  const routeLayer = useMemo(() => {
    if (layer !== "activities") return null;
    const { detail, overview } = activityAtlasHeat(routes);
    const ranks = atlasHeatRanks(detail);
    const hasStreetDetail = detail !== overview;
    const scales = hasStreetDetail ? [overview, detail] : [overview];
    const paths: GeoJSON.FeatureCollection<GeoJSON.MultiLineString> = {
      type: "FeatureCollection",
      features: scales.flatMap<GeoJSON.Feature<GeoJSON.MultiLineString>>((lines, scale) => lines.map(({ activityId, visits, lines: coordinates }) => ({
        type: "Feature",
        properties: { id: activityId, visits, scale, intensity: ranks.get(visits) ?? 0 },
        geometry: { type: "MultiLineString", coordinates },
      }))),
    };
    return (
      <ShapeSource id="activity-atlas-routes" shape={paths} hitbox={{ width: 28, height: 28 }} onPress={event => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === "string") onSelect(id);
      }}>
        {scales.flatMap((_, scale) => [true, false].map(glow => (
          <LineLayer key={`${scale}-${glow}`} id={`activity-atlas-heat-${scale}-${glow ? "glow" : "line"}`} slot="middle"
            filter={["==", ["get", "scale"], scale]}
            minZoomLevel={scale === 1 ? 9 : undefined}
            maxZoomLevel={hasStreetDetail && scale === 0 ? 9 : undefined}
            style={{
              lineColor: ["interpolate", ["linear"], ["get", "intensity"],
                0, ATLAS_HEAT_COLORS.low, 0.5, ATLAS_HEAT_COLORS.medium, 1, ATLAS_HEAT_COLORS.high],
              lineSortKey: ["get", "visits"],
              lineWidth: glow ? ["interpolate", ["linear"], ["zoom"], 2, 12, 8, 10, 14, 8]
                : ["interpolate", ["linear"], ["zoom"], 2, 6, 8, 4.5, 14, 3, 18, 4],
              lineBlur: glow ? 3 : 0,
              lineOpacity: glow ? 0.48 : 1,
              lineEmissiveStrength: 1,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        )))}
      </ShapeSource>
    );
  }, [layer, onSelect, routes]);
  const clusterSource = useRef<ComponentRef<typeof ShapeSource>>(null);
  const starts = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => ({
    type: "FeatureCollection",
    features: routes.map(({ lines }) => ({
      type: "Feature",
      properties: {},
      geometry: { type: "Point", coordinates: lines[0][0] },
    })),
  }), [routes]);
  const raceLines = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString>>(() => ({
    type: "FeatureCollection",
    features: raceRoutes.map(({ id, coordinates, distanceM }) => ({
      type: "Feature", properties: { id, distanceM },
      geometry: { type: "LineString", coordinates },
    })),
  }), [raceRoutes]);
  const destinations = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => ({
    type: "FeatureCollection",
    features: pins.map(pin => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: pin.coordinate },
      properties: { id: pin.id, label: pin.shortLabel },
    })),
  }), [pins]);
  const highlight = selected ? routes.find(({ activity }) => activity.id === selected) : undefined;

  useEffect(() => {
    if (!target || !loaded || appliedTarget.current === target || !camera.current) return;
    const duration = reducedMotion ? 0 : (target.duration ?? 500);
    appliedTarget.current = target;
    camera.current.setCamera({
      centerCoordinate: target.center,
      zoomLevel: target.zoom,
      heading: target.heading,
      padding: { paddingTop, paddingBottom, paddingLeft: 0, paddingRight: 0 },
      animationMode: duration === 0 ? "none" : reducedMotion ? "none" : "easeTo",
      animationDuration: duration,
    });
  }, [target, loaded, paddingTop, paddingBottom, reducedMotion]);

  return (
    <MapView
      accessibilityLabel="Activity map. Drag to explore and pinch to zoom."
      style={{ flex: 1 }}
      styleURL="mapbox://styles/mapbox/standard"
      projection="globe"
      pitchEnabled={false}
      logoPosition={{ bottom: ornamentBottom, left: 12 }}
      attributionPosition={{ bottom: ornamentBottom, right: 12 }}
      onPress={onMapPress}
      onMapIdle={({ properties }) => {
        const [lng, lat] = properties.center;
        if (Number.isFinite(lng) && Number.isFinite(lat) && Number.isFinite(properties.zoom)) {
          onCameraIdle({ center: [lng, lat], zoom: properties.zoom, heading: properties.heading });
        }
      }}
      scaleBarEnabled={false}
      onDidFinishLoadingMap={() => setLoaded(true)}
      onMapLoadingError={event => { if (event?.type === "style") onError(); }}
    >
      <StyleImport id="basemap" existing config={{ lightPreset, theme: "default", showPointOfInterestLabels: false, showTransitLabels: false, show3dObjects: false }} />
      <Camera
        ref={camera}
        defaultSettings={initialCameraSettings}
        minZoomLevel={0}
        maxZoomLevel={19}
      />
      {routeLayer}
      {layer === "activities" && starts.features.length > 1 && (
        <ShapeSource id="atlas-activity-starts" ref={clusterSource} shape={starts} cluster clusterRadius={34} clusterMaxZoomLevel={10}
          onPress={async ({ features }) => {
            const cluster = features[0];
            const source = clusterSource.current;
            if (!source || cluster?.geometry.type !== "Point" || !cluster.properties?.point_count) return;
            try {
              const zoom = await source.getClusterExpansionZoom(cluster);
              if (source === clusterSource.current && Number.isFinite(zoom)) {
                const [lng, lat] = cluster.geometry.coordinates;
                onClusterPress([lng, lat], zoom);
              }
            } catch {
              // A period or style change can invalidate a cluster during the native lookup.
            }
          }}>
          <CircleLayer id="atlas-activity-clusters" slot="top" filter={["has", "point_count"]}
            style={{ circleRadius: 6, circleColor: c.podiumGold, circleStrokeColor: "#fff", circleStrokeWidth: 2, circleEmissiveStrength: 1 }} />
          <SymbolLayer id="atlas-activity-cluster-labels" slot="top" filter={["has", "point_count"]}
            style={{ textField: ["concat", ["to-string", ["get", "point_count"]], " activities"],
              textSize: 12, textOffset: [0, -1], textAnchor: "bottom", textColor: "#fff", textHaloColor: "#142b3b", textHaloWidth: 2 }} />
        </ShapeSource>
      )}
      {layer === "races" && raceLines.features.length > 0 && (
        <ShapeSource id="atlas-race-courses" shape={raceLines} onPress={({ features }) => {
          const id = features[0]?.properties?.id;
          if (typeof id === "string") onSelectRaceRoute(id);
        }}>
          <LineLayer id="atlas-race-course-lines" slot="middle" style={{
            lineColor: c.podiumGold, lineWidth: 4, lineEmissiveStrength: 1, lineCap: "round", lineJoin: "round",
            lineSortKey: ["-", 0, ["get", "distanceM"]],
          }} />
          <LineLayer id="atlas-race-course-highlight" slot="middle" filter={["==", ["get", "id"], selectedRaceRoute]} style={{
            lineColor: "#fff", lineWidth: 7, lineEmissiveStrength: 1, lineCap: "round", lineJoin: "round",
          }} />
          <LineLayer id="atlas-race-course-highlight-core" slot="middle" filter={["==", ["get", "id"], selectedRaceRoute]} style={{
            lineColor: c.podiumGold, lineWidth: 4, lineEmissiveStrength: 1, lineCap: "round", lineJoin: "round",
          }} />
        </ShapeSource>
      )}
      {layer === "races" && <ShapeSource id="atlas-race-destinations" shape={destinations} onPress={event => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === "string") onSelectRace(id);
      }}>
        <CircleLayer id="atlas-race-pins" slot="top" style={{
          circleColor: c.podiumGold, circleRadius: ["case", ["==", ["get", "id"], raceId], 8, 5],
          circleEmissiveStrength: 1, circleStrokeColor: c.white, circleStrokeWidth: 1.5,
        }} />
        <SymbolLayer id="atlas-race-labels" slot="top" style={{
          textField: ["get", "label"], textSize: 11, textAnchor: "bottom", textOffset: [0, -1],
          textColor: c.white, textHaloColor: "#142b3b", textHaloWidth: 2,
        }} />
      </ShapeSource>}
      {layer === "activities" && highlight && <ShapeSource id="activity-atlas-highlight" shape={{
        type: "MultiLineString", coordinates: highlight.lines,
      }}>
        <LineLayer id="activity-atlas-highlight-casing" slot="middle"
          style={{ lineColor: "#ffffff", lineWidth: 9, lineEmissiveStrength: 1, lineCap: "round", lineJoin: "round" }}
        />
        <LineLayer id="activity-atlas-highlight-line" slot="middle"
          style={{ lineColor: c.podiumGold, lineWidth: 5.5, lineEmissiveStrength: 1, lineCap: "round", lineJoin: "round" }}
        />
      </ShapeSource>}
      {loaded && sceneActive && !reducedMotion && replay !== "idle" && highlight && (
        <AtlasReplayMarker key={highlight.activity.id} lines={highlight.lines} running={replay === "playing"} color={c.podiumGold} onFinish={onReplayFinish} />
      )}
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
