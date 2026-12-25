"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
<<<<<<< HEAD
import {
  COURSE_CHASE_PITCH,
  COURSE_MAX_ZOOM,
  courseReplayPose,
  courseTravelFraction,
  type CourseReplayFrame,
  courseAthleteDetail,
  courseAthleteSubdetail,
  createCourseCamera,
  raceEffortMetres,
  raceCoursePosition,
  raceCourseScene,
  raceCourseFinishCheckerFill,
  raceCourseFinishCoordinate,
  raceCourseFinishLabelFeature,
  raceCourseBenchmarkLabelTextSize,
  raceCourseLineWidthExpression,
  courseInitialZoom,
  MEDAL_GOLD,
  HYBRID_BUILDING_LAYER_IDS,
  buildHybridBuildingLayers,
  habitOf,
  hybridBasemapConfig,
  Spring,
  clampDt,
  unwrapAngleDeg,
  type CourseDistanceTarget,
  type RaceCourse,
  type ArenaSceneLane,
  type CourseCameraPose,
} from "@fitness-battle/shared";
import {
  MapboxTileGate,
  attachHybridFacades,
  attachMapboxHygiene,
  createMapboxRacersLayer,
  type MapboxRacersController,
} from "@fitness-battle/pursuit/racer";
=======
import { COURSE_CHASE_PITCH, COURSE_MAX_ZOOM, courseReplayPose, courseTravelFraction, type CourseReplayFrame, courseAthleteDetail, courseAthleteSubdetail, createCourseCamera, raceEffortMetres, raceCourseScene, raceCourseFinishCheckerFill, raceCourseFinishCoordinate, raceCourseFinishLabelFeature, raceCourseBenchmarkLabelTextSize, raceCourseLineWidthExpression, courseInitialZoom, MEDAL_GOLD, type CourseDistanceTarget, type MapboxLightPreset, type RaceCourse, type ArenaSceneLane, type CourseCameraPose } from "@fitness-battle/shared";
>>>>>>> aed794f73 (feat(replay): skip quiet time, fix activity window timing, and sync replay sky lighting)
import { CourseCallout } from "./course-callout";
import { CourseGoalPin } from "./course-goal-pin";
import { addMapboxAttribution, mapboxAttributionOptions } from "@/components/maps/mapbox-attribution";
import { useAppearanceMode } from "@/theme/appearance-provider";
import { colors as appearanceColors } from "@/theme/app-colors";
import { webEnv } from "@/lib/env";

<<<<<<< HEAD
export default function CourseMap({ cardSessionKey, initialFlat = false, onFlatChange, onFollowChange, followAthlete = true, onReady, onSnapshot, replay, course, lanes, unit, selectedId, focusRequest, onSelect, controlsBottom = 8, extraControls, distanceTarget, onResumeFollow, finishRouteMetres = null, goalLabel = null, goalReached = false, stylizedHybrid = false }: {
=======
export default function CourseMap({ cardSessionKey, initialFlat = false, onFlatChange, onFollowChange, followAthlete = true, onReady, onSnapshot, replay, course, lanes, unit, selectedId, focusRequest, onSelect, controlsBottom = 8, extraControls, distanceTarget, onResumeFollow, finishRouteMetres = null, goalLabel = null, goalReached = false, lightPresetOverride, skipDeadspots, onToggleSkipDeadspots }: {
>>>>>>> aed794f73 (feat(replay): skip quiet time, fix activity window timing, and sync replay sky lighting)
  cardSessionKey?: string | number | boolean;
  initialFlat?: boolean; onFlatChange?: (flat: boolean) => void; followAthlete?: boolean; onFollowChange?: (following: boolean) => void;
  onReady?: () => void; onSnapshot?: (uri: string) => void; replay?: CourseReplayFrame; distanceTarget?: CourseDistanceTarget | null; onResumeFollow?: () => void;
  course: RaceCourse; lanes: ArenaSceneLane[]; unit: string; selectedId: string; focusRequest: number; onSelect(id: string): void; controlsBottom?: number; extraControls?: ReactNode;
  finishRouteMetres?: number | null;
  goalLabel?: string | null;
  goalReached?: boolean;
<<<<<<< HEAD
  stylizedHybrid?: boolean;
=======
  lightPresetOverride?: MapboxLightPreset;
  skipDeadspots?: boolean;
  onToggleSkipDeadspots?: () => void;
>>>>>>> aed794f73 (feat(replay): skip quiet time, fix activity window timing, and sync replay sky lighting)
}) {
  const container = useRef<HTMLDivElement>(null), map = useRef<mapboxgl.Map | null>(null);
  const racersRef = useRef<MapboxRacersController | null>(null);
  const [ready, setReady] = useState(false), [error, setError] = useState(""), [flat, setFlat] = useState(initialFlat), [following, setFollowing] = useState(true);
  const [cameraZoom, setCameraZoom] = useState<number>(() => courseInitialZoom(course.coordinates[0][1], 600, initialFlat ? 0 : COURSE_CHASE_PITCH));
  const mode = useAppearanceMode();
  const lightPreset = lightPresetOverride ?? (mode === "dark" ? "night" : "day");
  const wasHybridRef = useRef(false);
  useEffect(() => {
    if (!ready || !map.current) return;
    if (stylizedHybrid) {
      wasHybridRef.current = true;
      const cfg = hybridBasemapConfig(mode === "dark");
      for (const [key, val] of Object.entries(cfg)) {
        map.current.setConfigProperty("basemap", key, val);
      }
      if (lightPresetOverride) {
        map.current.setConfigProperty("basemap", "lightPreset", lightPresetOverride);
      }
    } else {
      if (wasHybridRef.current) {
        wasHybridRef.current = false;
        const resetCfg: Record<string, unknown> = {
          show3dBuildings: true,
          showPointOfInterestLabels: true,
          showAdminBoundaries: true,
          colorMode3dLandmarks: "default",
          colorLand: null,
          colorWater: null,
          colorGreenspace: null,
          colorBuildings: null,
          colorRoads: null,
          colorMotorways: null,
          colorTrunks: null,
          colorCommercial: null,
          colorIndustrial: null,
          colorEducation: null,
          colorMedical: null,
        };
        for (const [key, val] of Object.entries(resetCfg)) {
          map.current.setConfigProperty("basemap", key, val);
        }
      }
      map.current.setConfigProperty("basemap", "lightPreset", lightPreset);
    }
  }, [mode, ready, stylizedHybrid, lightPreset, lightPresetOverride]);
  const [sharedLane, setSharedLane] = useState(true);
  const earnedDistance = Math.max(0, ...lanes.filter(lane => !lane.ghost).map(lane => lane.value));
  const clampedTarget = distanceTarget ? Math.max(0, Math.min(distanceTarget.value, earnedDistance)) : undefined;
  const scene = useMemo(
    () => raceCourseScene(course, lanes, unit, selectedId, sharedLane, Boolean(replay) && replay?.historical !== false, finishRouteMetres, sharedLane ? replay?.passLaterals : undefined),
    [course, lanes, unit, selectedId, sharedLane, replay, replay?.passLaterals, finishRouteMetres],
  );
  const baselineGeoJson = useMemo(
    () => ({ type: "FeatureCollection" as const, features: [...scene.courseBaseline.features] }),
    [scene.courseBaseline],
  );
  const showRaceBenchmarks = !onSnapshot && scene.finishRouteMetres != null && scene.finishRouteMetres > 0;
  const startCheckerShape = useMemo(
    () => (showRaceBenchmarks ? raceCourseFinishCheckerFill(course, 0) : null),
    [course, showRaceBenchmarks],
  );
  const startLabelShape = useMemo(
    () => (showRaceBenchmarks ? raceCourseFinishLabelFeature(course, 0, flat, "Start") : null),
    [course, showRaceBenchmarks, flat],
  );
  const finishBenchmarkCoordinate = useMemo(
    () => (showRaceBenchmarks ? raceCourseFinishCoordinate(course, scene.finishRouteMetres!) : null),
    [course, showRaceBenchmarks, scene.finishRouteMetres],
  );
  const benchmarkLabelTextSize = useMemo(() => raceCourseBenchmarkLabelTextSize(), []);
  const latest = useRef({ scene, onSelect, onFollowChange, onReady, onSnapshot });
  latest.current = { scene, onSelect, onFollowChange, onReady, onSnapshot };
  const reduced = useRef(false);
  const camera = useRef<ReturnType<typeof createCourseCamera> | null>(null);
  useEffect(() => {
    if (!container.current) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    reduced.current = preference.matches;
    const initialPitch = initialFlat ? 0 : COURSE_CHASE_PITCH;
    const gate = new MapboxTileGate();
    let instance: mapboxgl.Map;
    try { instance = new mapboxgl.Map({ container: container.current, accessToken: webEnv.mapboxAccessToken,
      transformRequest: gate.ask as mapboxgl.RequestTransformFunction,
      preserveDrawingBuffer: Boolean(onSnapshot), interactive: !replay && !onSnapshot, style: "mapbox://styles/mapbox/standard", center: latest.current.scene.selected?.coordinate ?? course.coordinates[0], zoom: courseInitialZoom((latest.current.scene.selected?.coordinate ?? course.coordinates[0])[1], container.current.clientHeight, initialPitch) - (onSnapshot ? 0.8 : 0), pitch: initialPitch, minZoom: 0, maxZoom: COURSE_MAX_ZOOM,
      ...mapboxAttributionOptions, antialias: true }); }
    catch { gate.close(); setError("This browser could not start the 3D map."); return; }
    setReady(false);
    map.current = instance;
    const detachHygiene = attachMapboxHygiene(instance as unknown as Parameters<typeof attachMapboxHygiene>[0]);
    addMapboxAttribution(instance);
    const read = (): CourseCameraPose => ({ center: instance.getCenter().toArray(), zoom: instance.getZoom(), pitch: instance.getPitch(), bearing: instance.getBearing() });
    let sized = container.current.clientHeight > 0;
    let routeFrame = 0;
    let initialized = false;
    const buildCamera = () => { camera.current = createCourseCamera({ read, trace: (poseAt, duration) => { gate.passing = true; const start = performance.now(); const tick = () => { const elapsed = performance.now() - start, linear = Math.min(1, elapsed / duration), next = poseAt(courseTravelFraction(linear), elapsed); instance.jumpTo({ center: next.center, zoom: next.zoom, pitch: next.pitch, bearing: next.bearing }); if (elapsed < duration + 1200) routeFrame = requestAnimationFrame(tick); else { routeFrame = 0; gate.passing = false; } }; routeFrame = requestAnimationFrame(tick); }, fit: (bounds, duration) => { gate.passing = duration > 0; instance.fitBounds([bounds.sw, bounds.ne], { padding: 48, pitch: 0, bearing: 0, maxZoom: 20, duration }); }, stop: userGesture => { gate.passing = false; if (routeFrame) cancelAnimationFrame(routeFrame); routeFrame = 0; if (!userGesture) instance.stop(); }, move: (pose, duration) => instance.easeTo({ center: pose.center, zoom: pose.zoom, pitch: pose.pitch, bearing: pose.bearing, duration: initialized ? duration : 0 }) }, reduced.current, initialFlat ? "2d" : "3d"); };
    buildCamera();
    const preferenceChanged = () => { reduced.current = preference.matches; camera.current?.setReducedMotion(reduced.current); };
    preference.addEventListener("change", preferenceChanged);
    const interrupt = (event: { originalEvent?: unknown }) => { if (event.originalEvent) { sized = true; gate.passing = false; camera.current?.interrupt(); setFollowing(false); latest.current.onFollowChange?.(false); } };
    instance.on("movestart", interrupt);
    // Quantize mid-gesture zoom updates so React does not re-render on every animation frame.
    let lastSyncedZoom = Number.NaN;
    const syncCamera = (force = false) => {
      const z = instance.getZoom();
      if (!force && Number.isFinite(lastSyncedZoom) && Math.abs(z - lastSyncedZoom) < 0.2) return;
      lastSyncedZoom = z;
      setCameraZoom(z);
    };
    instance.on("zoom", () => syncCamera(false));
    instance.on("zoomend", () => syncCamera(true));
    instance.on("moveend", () => { gate.passing = false; syncCamera(true); });
    instance.on("error", (e: unknown) => {
      const err = e as { error?: { status?: number }; tile?: { tileID?: { canonical?: { z: number; x: number; y: number } } } };
      if (err?.error?.status === 429) {
        gate.refuse(instance, err.tile?.tileID?.canonical);
        return;
      }
      setError("Some map data could not load. Check your connection and Mapbox access.");
    });
    instance.on("idle", () => setError(""));
    instance.on("load", () => {
      const s = latest.current.scene;
      instance.addSource("course-baseline", { type: "geojson", data: { type: "FeatureCollection", features: [...s.courseBaseline.features] } });
      instance.addSource("completed", { type: "geojson", data: s.trails });
      instance.addLayer({ id: "course-baseline-line", type: "line", source: "course-baseline", slot: "middle", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": mode === "dark" ? "#e8edf0" : "#142b3b", "line-opacity": 0.25, "line-width": raceCourseLineWidthExpression(sharedLane) } });
      instance.addLayer({ id: "completed-line", type: "line", source: "completed", slot: "middle", layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "priority"] }, paint: { "line-color": ["get", "color"], "line-emissive-strength": 1, "line-width": raceCourseLineWidthExpression(sharedLane) } });
      setReady(true); setError(""); syncCamera(true);
      const prepared = () => { if (!initialized) { initialized = true; latest.current.onReady?.(); if (latest.current.onSnapshot) { try { latest.current.onSnapshot(instance.getCanvas().toDataURL("image/png")); } catch {} } } };
      instance.on("idle", prepared);
    });
    const observer = new ResizeObserver(() => {
      instance.resize();
      const height = container.current?.clientHeight ?? 0;
      if (!sized && height > 0) {
        sized = true;
        instance.jumpTo({ zoom: courseInitialZoom(instance.getCenter().lat, height, instance.getPitch()) - (onSnapshot ? 0.8 : 0) });
      }
    }); observer.observe(container.current);
    return () => { observer.disconnect(); preference.removeEventListener("change", preferenceChanged); camera.current?.interrupt(false); detachHygiene(); gate.close(); instance.remove(); map.current = null; camera.current = null; };
  }, [course]);
  useEffect(() => {
    const instance = map.current;
    const baseline = instance?.getSource("course-baseline") as mapboxgl.GeoJSONSource | undefined;
    if (!ready || !baseline) return;
    baseline.setData(baselineGeoJson);
  }, [ready, baselineGeoJson]);
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance?.getSource("completed")) return;
    (instance.getSource("completed") as mapboxgl.GeoJSONSource).setData(scene.trails);
  }, [ready, scene.trails]);
  useEffect(() => {
    const pathWidth = raceCourseLineWidthExpression(sharedLane);
    if (ready) {
      map.current?.setPaintProperty("completed-line", "line-width", pathWidth);
      map.current?.setPaintProperty("course-baseline-line", "line-width", pathWidth);
      map.current?.setPaintProperty("completed-line", "line-color", replay ? MEDAL_GOLD.srgb : ["get", "color"]);
      map.current?.setPaintProperty("completed-line", "line-opacity", 1);
    }
  }, [ready, sharedLane, replay]);
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance || !stylizedHybrid) return;
    const origin = course.coordinates[0]!;
    if (!instance.getSource("houses")) {
      instance.addSource("houses", {
        type: "vector",
        url: "mapbox://mapbox.mapbox-streets-v8",
      });
    }
    const detachFacades = attachHybridFacades(
      instance as unknown as Parameters<typeof attachHybridFacades>[0],
      origin[1],
      habitOf(origin[0], origin[1]),
      mode === "dark",
    );
    const layers = buildHybridBuildingLayers(origin[0], origin[1], {
      dark: mode === "dark",
      nearZoom: 15,
    });
    for (const id of HYBRID_BUILDING_LAYER_IDS) {
      if (instance.getLayer(id)) instance.removeLayer(id);
    }
    for (const layerSpec of layers) {
      instance.addLayer(layerSpec as unknown as mapboxgl.AnyLayer);
    }
    const racers = createMapboxRacersLayer({
      origin,
      assetsBaseUrl: "/avatar",
      visualScale: 7,
      minZoom: 15.8,
    });
    racersRef.current = racers;
    if (!instance.getLayer(racers.layer.id)) {
      instance.addLayer(racers.layer as unknown as mapboxgl.CustomLayerInterface);
    }
    return () => {
      detachFacades();
      try {
        if (instance.getLayer(racers.layer.id)) instance.removeLayer(racers.layer.id);
        for (const id of HYBRID_BUILDING_LAYER_IDS) {
          if (instance.getLayer(id)) instance.removeLayer(id);
        }
      } catch {
        /* Map instance may already be torn down on unmount. */
      }
      racers.dispose();
      racersRef.current = null;
    };
  }, [ready, stylizedHybrid, course, mode]);
  useEffect(() => {
    if (!stylizedHybrid || !racersRef.current) return;
    const byId = new Map(lanes.map((l) => [l.id, l]));
    racersRef.current.setRunners(
      scene.callouts.map((lane) => {
        const pos = raceCoursePosition(course, lane.metres);
        const raw = byId.get(lane.id);
        return {
          id: lane.id,
          lngLat: lane.coordinate,
          bearing: pos.heading,
          distanceM: lane.metres,
          recipe: raw?.avatar ?? null,
          ghost: Boolean(raw?.ghost),
          moving: Boolean(replay),
          priority: lane.id === selectedId || Boolean(raw?.you),
        };
      }),
    );
  }, [stylizedHybrid, scene.callouts, lanes, course, replay, selectedId]);
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    const removeStartBenchmark = () => {
      if (instance.getLayer("course-start-label-text")) instance.removeLayer("course-start-label-text");
      if (instance.getSource("course-start-label")) instance.removeSource("course-start-label");
      if (instance.getLayer("course-start-checker-fill")) instance.removeLayer("course-start-checker-fill");
      if (instance.getSource("course-start-checker")) instance.removeSource("course-start-checker");
    };
    if (!startCheckerShape || !startLabelShape) {
      removeStartBenchmark();
      return;
    }
    const checker = instance.getSource("course-start-checker") as mapboxgl.GeoJSONSource | undefined;
    if (checker) checker.setData(startCheckerShape);
    else {
      instance.addSource("course-start-checker", { type: "geojson", data: startCheckerShape });
      instance.addLayer({
        id: "course-start-checker-fill",
        type: "fill",
        source: "course-start-checker",
        slot: "top",
        paint: { "fill-color": ["get", "fill"], "fill-opacity": 1, "fill-emissive-strength": 1 },
      });
    }
    const label = instance.getSource("course-start-label") as mapboxgl.GeoJSONSource | undefined;
    if (label) label.setData(startLabelShape);
    else {
      instance.addSource("course-start-label", { type: "geojson", data: startLabelShape });
      instance.addLayer({
        id: "course-start-label-text",
        type: "symbol",
        source: "course-start-label",
        slot: "top",
        layout: {
          "text-field": ["get", "label"],
          "text-font": ["DIN Pro Bold", "Arial Unicode MS Bold"],
          "text-size": benchmarkLabelTextSize,
          "text-pitch-alignment": "map",
          "text-rotation-alignment": "map",
          "text-rotate": ["get", "bearing"],
          "text-anchor": "bottom",
          "text-offset": [0, -0.45],
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          "text-color": appearanceColors.ink,
          "text-halo-color": "#ffffff",
          "text-halo-width": 1.8,
          "text-emissive-strength": 1,
        },
      });
    }
    return removeStartBenchmark;
  }, [ready, startCheckerShape, startLabelShape, benchmarkLabelTextSize]);
  useEffect(() => { if (!followAthlete && camera.current?.following) { camera.current.interrupt(false); setFollowing(false); } }, [followAthlete]);
  const lastFocus = useRef<{ course: RaceCourse; id: string; request: number; following: boolean; session?: string | number | boolean } | null>(null);
  useEffect(() => {
    if (!ready || !scene.selected || replay) return;
    const previous = lastFocus.current;
    const explicit = !previous || previous.course !== course || previous.id !== selectedId || previous.request !== focusRequest || !previous.following || previous.session !== cardSessionKey;
    lastFocus.current = { course, id: selectedId, request: focusRequest, following: followAthlete, session: cardSessionKey };
    if (!followAthlete) return;
    camera.current?.focus(course, scene.selected.metres, !explicit, scene.selected.lateralMetres);
    if (explicit) setFollowing(true);
  }, [ready, course, selectedId, focusRequest, cardSessionKey, followAthlete, scene.selected?.metres, scene.selected?.lateralMetres, replay]);
  const replayTarget = useRef<CourseCameraPose | null>(null);
  replayTarget.current = replay && replay.historical !== false && scene.selected
    ? courseReplayPose(course, scene.selected, scene.callouts.find(lane => lane.id === replay.nearestId), reduced.current ? 0 : replay.focus, replay.zoomBoost,
      courseInitialZoom(scene.selected.coordinate[1], container.current?.clientHeight ?? 0, COURSE_CHASE_PITCH))
  : null;
  const replayActive = replay != null && replay.historical !== false;
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance?.getLayer("course-baseline-line")) return;
    instance.setPaintProperty("course-baseline-line", "line-opacity", replayActive ? 0 : 0.25);
  }, [ready, replayActive]);
  useEffect(() => {
    const instance = map.current;
    if (!ready || !replayActive || !instance) return;
    let raf = 0;
    let previous = performance.now();
    const initialCenter = instance.getCenter().toArray();
    const lonSpring = new Spring(initialCenter[0], 0.12);
    const latSpring = new Spring(initialCenter[1], 0.12);
    const zoomSpring = new Spring(instance.getZoom(), 0.14);
    const pitchSpring = new Spring(instance.getPitch(), 0.14);
    const bearingSpring = new Spring(instance.getBearing(), 0.14);
    const tick = () => {
      const target = replayTarget.current;
      if (!target) { raf = requestAnimationFrame(tick); return; }
      const now = performance.now();
      const dt = clampDt(now - previous);
      previous = now;
      const targetPitch = flat ? 0 : target.pitch;
      const targetLon = unwrapAngleDeg(lonSpring.x, target.center[0]);
      const targetBearing = unwrapAngleDeg(bearingSpring.x, target.bearing);
      const center: [number, number] = reduced.current
        ? [lonSpring.set(target.center[0]), latSpring.set(target.center[1])]
        : [lonSpring.to(targetLon, dt), latSpring.to(target.center[1], dt)];
      const zoom = reduced.current ? zoomSpring.set(target.zoom) : zoomSpring.to(target.zoom, dt);
      const pitch = reduced.current ? pitchSpring.set(targetPitch) : pitchSpring.to(targetPitch, dt);
      const bearing = reduced.current ? bearingSpring.set(target.bearing) : bearingSpring.to(targetBearing, dt);
      instance.jumpTo({ center, zoom, pitch, bearing });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready, course, replayActive, flat]);
  useEffect(() => {
    if (!ready || !distanceTarget) return;
    const metres = raceEffortMetres(clampedTarget ?? 0, unit);
    if (metres === null) return;
    if (followAthlete && (camera.current?.following ?? following)) {
      camera.current?.travelAlong(course, metres, scene.selected?.lateralMetres ?? 0);
    } else {
      camera.current?.seek(course, metres);
      setFollowing(false);
    }
  }, [ready, course, unit, distanceTarget?.value, distanceTarget?.request, clampedTarget, followAthlete, following, scene.selected?.lateralMetres]);
  const control = (label: string, action: () => void) => <button type="button" className="fb-btn-line" style={{ whiteSpace: "nowrap", minHeight: 38 }} onClick={() => { action(); const next = camera.current?.following ?? false; setFollowing(next); onFollowChange?.(next); }}>{label}</button>;
  return <div className="geographic-map" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", position: "relative", "--map-controls-bottom": `${controlsBottom}px` } as React.CSSProperties}>
    <div ref={container} aria-label="Geographic race course. Drag to explore; pinch or scroll to zoom." style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }} />
    {ready && map.current && showRaceBenchmarks && finishBenchmarkCoordinate ? (
      <CourseGoalPin
        map={map.current}
        coordinate={finishBenchmarkCoordinate}
        zoom={cameraZoom}
        label={goalLabel ?? "Goal"}
        reached={goalReached}
      />
    ) : null}
    {ready && map.current ? scene.callouts.map(lane => {
      const subdetail = courseAthleteSubdetail(lanes, lane, unit);
      const selected = lane.id === selectedId;
      return <CourseCallout spherical={!flat} anchorMode="shadow" hideCard zoom={cameraZoom} key={lane.id} map={map.current!} lane={lane} coordinate={lane.coordinate} layout={lane.callout} passStrength={reduced.current ? 0 : replay?.passEffects.find(pass => pass.id === lane.id)?.strength ?? 0} detail={courseAthleteDetail(lanes, lane, unit)} subdetail={subdetail} selected={selected} gold={selected} onSelect={onSelect} />;
    }) : null}
    {error ? <p role="alert" className="fb-copy" style={{ position: "absolute", left: 8, right: 8, bottom: controlsBottom + 100, padding: 12, background: "white" }}>{error}</p> : null}
    {!replay && <details className="geographic-map-controls">
      <summary className="geographic-map-controls-summary" aria-label="Course options">Course options ▾</summary>
      <div className="geographic-map-controls-panel">
        {extraControls}
        {control(following ? "Following" : "Recenter", () => { if (scene.selected) { camera.current?.focus(course, scene.selected.metres, false, scene.selected.lateralMetres); onResumeFollow?.(); onFollowChange?.(true); } })}
        {control(flat ? "3D chase" : "2D map", () => { camera.current?.dimension(flat ? "3d" : "2d", !(followAthlete && camera.current?.following && scene.selected)); setFlat(!flat); onFlatChange?.(!flat); if (followAthlete && camera.current?.following && scene.selected) camera.current.focus(course, scene.selected.metres, false, scene.selected.lateralMetres); })}
        {control(sharedLane ? "Shared lane: on" : "Shared lane: off", () => setSharedLane(value => !value))}
        {onToggleSkipDeadspots ? control(skipDeadspots ? "Skip quiet time: on" : "Skip quiet time: off", onToggleSkipDeadspots) : null}
        {control("Race overview", () => { camera.current?.overview({ coordinates: scene.overviewCoordinates }); setFlat(true); onFlatChange?.(true); })}
        <div className="geographic-map-controls-zoom">
          {control("Zoom in", () => camera.current?.zoom(1))}{control("Zoom out", () => camera.current?.zoom(-1))}
        </div>
      </div>
    </details>}
  </div>;
}
