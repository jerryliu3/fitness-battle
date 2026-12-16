"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { COURSE_CHASE_PITCH, COURSE_MAX_ZOOM, courseReplayPose, courseTravelFraction, type CourseReplayFrame, courseAthleteDetail, courseAthleteSubdetail, createCourseCamera, raceEffortMetres, raceCourseScene, raceCourseFinishCoordinate, raceCourseFinishHeading, raceFinishMarkerVisibleAlongRoute, courseInitialZoom, MEDAL_GOLD, RACE_OVERLAY_WIDTH_PIXELS, raceCoursePathWidthPixels, RACE_SEPARATE_WIDTH_PIXELS, RACE_SELECTED_RADIUS_PIXELS, RACE_ATHLETE_RADIUS_PIXELS, type CourseDistanceTarget, type RaceCourse, type ArenaSceneLane, type CourseCameraPose } from "@fitness-battle/shared";
import { createRaceFinishMarkerElement } from "./race-finish-marker";
import { CourseCallout } from "./course-callout";
import { addMapboxAttribution, mapboxAttributionOptions } from "@/components/maps/mapbox-attribution";
import { useAppearanceMode } from "@/theme/appearance-provider";
import { webEnv } from "@/lib/env";

export default function CourseMap({ cardSessionKey, initialFlat = false, onFlatChange, onFollowChange, followAthlete = true, onReady, onSnapshot, replay, course, lanes, unit, selectedId, focusRequest, onSelect, controlsBottom = 8, extraControls, distanceTarget, onResumeFollow, finishRouteMetres = null }: {
  cardSessionKey?: string | number | boolean;
  initialFlat?: boolean; onFlatChange?: (flat: boolean) => void; followAthlete?: boolean; onFollowChange?: (following: boolean) => void;
  onReady?: () => void; onSnapshot?: (uri: string) => void; replay?: CourseReplayFrame; distanceTarget?: CourseDistanceTarget | null; onResumeFollow?: () => void;
  course: RaceCourse; lanes: ArenaSceneLane[]; unit: string; selectedId: string; focusRequest: number; onSelect(id: string): void; controlsBottom?: number; extraControls?: ReactNode;
  finishRouteMetres?: number | null;
}) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  useEffect(() => { setDismissed([]); }, [course, cardSessionKey]);
  useEffect(() => { setDismissed(ids => ids.filter(id => id !== selectedId)); }, [selectedId, focusRequest]);
  const container = useRef<HTMLDivElement>(null), map = useRef<mapboxgl.Map | null>(null);
  const [ready, setReady] = useState(false), [error, setError] = useState(""), [flat, setFlat] = useState(initialFlat), [following, setFollowing] = useState(true);
  const [cameraZoom, setCameraZoom] = useState<number>(() => courseInitialZoom(course.coordinates[0][1], 600, initialFlat ? 0 : COURSE_CHASE_PITCH));
  const mode = useAppearanceMode();
  useEffect(() => {
    if (ready) map.current?.setConfigProperty("basemap", "lightPreset", mode === "dark" ? "night" : "day");
  }, [mode, ready]);
  const [sharedLane, setSharedLane] = useState(true);
  const earnedDistance = Math.max(0, ...lanes.filter(lane => !lane.ghost).map(lane => lane.value));
  const clampedTarget = distanceTarget ? Math.max(0, Math.min(distanceTarget.value, earnedDistance)) : undefined;
  const scene = useMemo(
    () => raceCourseScene(course, lanes, unit, selectedId, sharedLane, Boolean(replay), finishRouteMetres),
    [course, lanes, unit, selectedId, sharedLane, replay, finishRouteMetres],
  );
  const baselineGeoJson = useMemo(
    () => ({ type: "FeatureCollection" as const, features: [...scene.courseBaseline.features] }),
    [scene.courseBaseline],
  );
  const latest = useRef({ scene, onSelect, onFollowChange, onReady, onSnapshot }); latest.current = { scene, onSelect, onFollowChange, onReady, onSnapshot };
  const reduced = useRef(false);
  const camera = useRef<ReturnType<typeof createCourseCamera> | null>(null);
  useEffect(() => {
    if (!container.current) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    reduced.current = preference.matches;
    const initialPitch = initialFlat ? 0 : COURSE_CHASE_PITCH;
    let instance: mapboxgl.Map;
    try { instance = new mapboxgl.Map({ container: container.current, accessToken: webEnv.mapboxAccessToken,
      preserveDrawingBuffer: Boolean(onSnapshot), interactive: !replay && !onSnapshot, style: "mapbox://styles/mapbox/standard", center: latest.current.scene.selected?.coordinate ?? course.coordinates[0], zoom: courseInitialZoom((latest.current.scene.selected?.coordinate ?? course.coordinates[0])[1], container.current.clientHeight, initialPitch) - (onSnapshot ? 0.8 : 0), pitch: initialPitch, minZoom: 0, maxZoom: COURSE_MAX_ZOOM,
      ...mapboxAttributionOptions, antialias: true }); }
    catch { setError("This browser could not start the 3D map."); return; }
    setReady(false);
    map.current = instance;
    addMapboxAttribution(instance);
    const read = (): CourseCameraPose => ({ center: instance.getCenter().toArray(), zoom: instance.getZoom(), pitch: instance.getPitch(), bearing: instance.getBearing() });
    let sized = container.current.clientHeight > 0;
    let routeFrame = 0;
    let initialized = false;
    const buildCamera = () => { camera.current = createCourseCamera({ read, trace: (poseAt, duration) => { const start = performance.now(); const tick = () => { const elapsed = performance.now() - start, linear = Math.min(1, elapsed / duration), next = poseAt(courseTravelFraction(linear), elapsed); instance.jumpTo({ center: next.center, zoom: next.zoom, pitch: next.pitch, bearing: next.bearing }); if (elapsed < duration + 1200) routeFrame = requestAnimationFrame(tick); else routeFrame = 0; }; routeFrame = requestAnimationFrame(tick); }, fit: (bounds, duration) => { instance.fitBounds([bounds.sw, bounds.ne], { padding: 48, pitch: 0, bearing: 0, maxZoom: 20, duration }); }, stop: userGesture => { if (routeFrame) cancelAnimationFrame(routeFrame); routeFrame = 0; if (!userGesture) instance.stop(); }, move: (pose, duration) => instance.easeTo({ center: pose.center, zoom: pose.zoom, pitch: pose.pitch, bearing: pose.bearing, duration: initialized ? duration : 0 }) }, reduced.current, initialFlat ? "2d" : "3d"); };
    buildCamera();
    const preferenceChanged = () => { reduced.current = preference.matches; camera.current?.setReducedMotion(reduced.current); };
    preference.addEventListener("change", preferenceChanged);
    const interrupt = (event: { originalEvent?: unknown }) => { if (event.originalEvent) { sized = true; camera.current?.interrupt(); setFollowing(false); latest.current.onFollowChange?.(false); } };
    instance.on("movestart", interrupt);
    instance.on("zoomend", () => setCameraZoom(instance.getZoom()));
    instance.on("error", () => setError("Some map data could not load. Check your connection and Mapbox access."));
    instance.on("idle", () => setError(""));
    instance.on("load", () => {
      const s = latest.current.scene;
      instance.addSource("course-baseline", { type: "geojson", data: { type: "FeatureCollection", features: [...s.courseBaseline.features] } });
      instance.addSource("completed", { type: "geojson", data: s.trails });
      instance.addSource("athletes", { type: "geojson", data: s.markers });
      instance.addLayer({ id: "course-baseline-line", type: "line", source: "course-baseline", slot: "middle", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": mode === "dark" ? "#e8edf0" : "#142b3b", "line-opacity": 0.25, "line-width": sharedLane ? RACE_OVERLAY_WIDTH_PIXELS + 2 : RACE_SEPARATE_WIDTH_PIXELS + 2 } });
      instance.addLayer({ id: "completed-line", type: "line", source: "completed", slot: "middle", layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "priority"] }, paint: { "line-color": ["get", "color"], "line-emissive-strength": 1, "line-width": sharedLane ? RACE_OVERLAY_WIDTH_PIXELS : RACE_SEPARATE_WIDTH_PIXELS } });
      instance.addLayer({ id: "athlete-dots", type: "circle", source: "athletes", slot: "top", filter: ["!=", ["get", "mystery"], true], layout: { "circle-sort-key": ["case", ["get", "selected"], 2, ["get", "you"], 1, 0], visibility: sharedLane ? "none" : "visible" }, paint: { "circle-radius": ["case", ["get", "selected"], RACE_SELECTED_RADIUS_PIXELS, RACE_ATHLETE_RADIUS_PIXELS], "circle-color": ["get", "color"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 1 } });
      instance.on("click", "athlete-dots", event => { const id = event.features?.[0]?.properties?.id; if (typeof id === "string") latest.current.onSelect(id); });
      setReady(true); setError(""); setCameraZoom(instance.getZoom());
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
    return () => { observer.disconnect(); preference.removeEventListener("change", preferenceChanged); camera.current?.interrupt(false); instance.remove(); map.current = null; camera.current = null; };
  }, [course]);
  useEffect(() => {
    const instance = map.current;
    const baseline = instance?.getSource("course-baseline") as mapboxgl.GeoJSONSource | undefined;
    if (!ready || !baseline) return;
    baseline.setData(baselineGeoJson);
  }, [ready, baselineGeoJson]);
  const finishMarker = useRef<mapboxgl.Marker | null>(null);
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    finishMarker.current?.remove();
    finishMarker.current = null;
    if (scene.finishRouteMetres == null || scene.finishRouteMetres <= 0) return;
    const progress = scene.selected?.metres ?? 0;
    const pitch = instance.getPitch();
    const visible = raceFinishMarkerVisibleAlongRoute(progress, scene.finishRouteMetres, cameraZoom, pitch);
    if (!visible) return;
    const coordinate = raceCourseFinishCoordinate(course, scene.finishRouteMetres);
    if (!coordinate) return;
    const heading = raceCourseFinishHeading(course, scene.finishRouteMetres);
    const ink = mode === "dark" ? "#e8edf0" : "#142b3b";
    const paper = mode === "dark" ? "#15171d" : "#fafaf7";
    const pathWidth = replay ? raceCoursePathWidthPixels(cameraZoom) : RACE_OVERLAY_WIDTH_PIXELS;
    const element = createRaceFinishMarkerElement(heading, cameraZoom, ink, paper, pathWidth);
    finishMarker.current = new mapboxgl.Marker({ element, anchor: "bottom" }).setLngLat(coordinate).addTo(instance);
    return () => { finishMarker.current?.remove(); finishMarker.current = null; };
  }, [ready, course, scene.finishRouteMetres, scene.selected?.metres, cameraZoom, mode, replay]);
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance?.getSource("completed")) return;
    (instance.getSource("completed") as mapboxgl.GeoJSONSource).setData(scene.trails);
  }, [ready, scene.trails]);
  useEffect(() => {
    const instance = map.current;
    const athletes = instance?.getSource("athletes") as mapboxgl.GeoJSONSource | undefined;
    if (!ready || !athletes) return;
    athletes.setData(scene.markers);
  }, [ready, scene.markers]);
  useEffect(() => {
    const pathWidth = replay
      ? raceCoursePathWidthPixels(cameraZoom)
      : sharedLane ? RACE_OVERLAY_WIDTH_PIXELS : RACE_SEPARATE_WIDTH_PIXELS;
    if (ready) {
      map.current?.setPaintProperty("completed-line", "line-width", pathWidth);
      map.current?.setPaintProperty("completed-line", "line-color", replay ? MEDAL_GOLD.srgb : ["get", "color"]);
      map.current?.setPaintProperty("completed-line", "line-opacity", 1);
    }
  }, [ready, sharedLane, replay, cameraZoom]);
  useEffect(() => {
    if (ready) map.current?.setLayoutProperty("athlete-dots", "visibility", sharedLane ? "none" : "visible");
  }, [ready, sharedLane]);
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
  replayTarget.current = replay && scene.selected
    ? courseReplayPose(course, scene.selected, scene.callouts.find(lane => lane.id === replay.nearestId), reduced.current ? 0 : replay.focus, replay.zoomBoost,
      courseInitialZoom(scene.selected.coordinate[1], container.current?.clientHeight ?? 0, COURSE_CHASE_PITCH))
  : null;
  const replayActive = Boolean(replay);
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
    let current: CourseCameraPose = { center: instance.getCenter().toArray(), zoom: instance.getZoom(), pitch: instance.getPitch(), bearing: instance.getBearing() };
    const tick = () => {
      const target = replayTarget.current;
      if (!target) { raf = requestAnimationFrame(tick); return; }
      const now = performance.now();
      const blend = reduced.current ? 1 : 1 - Math.exp(-Math.min(64, Math.max(1, now - previous)) / 120);
      previous = now;
      const angle = (from: number, to: number) => from + (((to - from) % 360 + 540) % 360 - 180) * blend;
      current = {
        center: [angle(current.center[0], target.center[0]), current.center[1] + (target.center[1] - current.center[1]) * blend],
        zoom: current.zoom + (target.zoom - current.zoom) * blend,
        pitch: current.pitch + ((flat ? 0 : target.pitch) - current.pitch) * blend,
        bearing: angle(current.bearing, target.bearing),
      };
      instance.jumpTo({ center: current.center, zoom: current.zoom, pitch: current.pitch, bearing: current.bearing });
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
    {ready && map.current ? scene.callouts.map(lane => {
      const subdetail = courseAthleteSubdetail(lanes, lane, unit);
      const selected = lane.id === selectedId;
      const profileNodes = sharedLane || Boolean(lane.mystery);
      return <CourseCallout spherical={!flat} anchorMode={profileNodes ? "shadow" : "center"} hideCard={profileNodes} zoom={cameraZoom} key={lane.id} map={map.current!} lane={lane} coordinate={lane.coordinate} layout={lane.callout} passStrength={reduced.current ? 0 : replay?.passEffects.find(pass => pass.id === lane.id)?.strength ?? 0} detail={courseAthleteDetail(lanes, lane, unit)} subdetail={subdetail} selected={profileNodes ? selected : selected && !dismissed.includes(lane.id)} gold={selected} profileNodes={profileNodes} onDismiss={!onSnapshot && !profileNodes && selected ? () => setDismissed(ids => [...ids, lane.id]) : undefined} onSelect={onSelect} />;
    }) : null}
    {error ? <p role="alert" className="fb-copy" style={{ position: "absolute", left: 8, right: 8, bottom: controlsBottom + 100, padding: 12, background: "white" }}>{error}</p> : null}
    {!replay && <details className="geographic-map-controls">
      <summary className="geographic-map-controls-summary" aria-label="Course options">Course options ▾</summary>
      <div className="geographic-map-controls-panel">
        {extraControls}
        {control(following ? "Following" : "Recenter", () => { if (scene.selected) { camera.current?.focus(course, scene.selected.metres, false, scene.selected.lateralMetres); onResumeFollow?.(); onFollowChange?.(true); } })}
        {control(flat ? "3D chase" : "2D map", () => { camera.current?.dimension(flat ? "3d" : "2d", !(followAthlete && camera.current?.following && scene.selected)); setFlat(!flat); onFlatChange?.(!flat); if (followAthlete && camera.current?.following && scene.selected) camera.current.focus(course, scene.selected.metres, false, scene.selected.lateralMetres); })}
        {control(sharedLane ? "Shared lane: on" : "Shared lane: off", () => setSharedLane(value => !value))}
        {control("Race overview", () => { camera.current?.overview({ coordinates: scene.overviewCoordinates }); setFlat(true); onFlatChange?.(true); })}
        <div className="geographic-map-controls-zoom">
          {control("Zoom in", () => camera.current?.zoom(1))}{control("Zoom out", () => camera.current?.zoom(-1))}
        </div>
      </div>
    </details>}
  </div>;
}
