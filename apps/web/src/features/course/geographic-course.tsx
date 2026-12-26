"use client";
import { useEffect, useRef, useState } from "react";
import { useBootLoading } from "@/shell/boot-readiness";

import dynamic from "next/dynamic";
import { isGeographicCourseMapUnit, type CourseReplayFrame, type CourseDistanceTarget, type MapboxLightPreset, type RaceCourse, type ArenaSceneLane } from "@fitness-battle/shared";
import { webEnv } from "@/lib/env";
import { useExperiments } from "@/lib/use-experiments";

const CourseMap = dynamic(() => import("./course-map"), { ssr: false, loading: () => <p className="fb-copy">Loading map…</p> });

/** The weekly course is assigned by the competition, never selected by an athlete. */
export function GeographicCourse({ allowNonGpsUnit = false, cardSessionKey, initialFlat, onFlatChange, onFollowChange, followAthlete, onReady, onSnapshot, replay, lanes, unit, selectedId, focusRequest, onSelect, course, error = "", onRetry, controlsBottom = 8, distanceTarget, onResumeFollow, finishRouteMetres = null, goalLabel = null, goalReached = false, lightPresetOverride, skipDeadspots, onToggleSkipDeadspots, stylizedHybrid }: {
  allowNonGpsUnit?: boolean;
  lanes: ArenaSceneLane[]; unit: string; selectedId: string; focusRequest: number; onSelect(id: string): void;
  cardSessionKey?: string | number | boolean;
  initialFlat?: boolean; onFlatChange?: (flat: boolean) => void; followAthlete?: boolean; onFollowChange?: (following: boolean) => void;
  onReady?: () => void; onSnapshot?: (uri: string) => void; replay?: CourseReplayFrame;
  distanceTarget?: CourseDistanceTarget | null; onResumeFollow?: () => void;
  finishRouteMetres?: number | null;
  goalLabel?: string | null;
  goalReached?: boolean;
  stylizedHybrid?: boolean;
  lightPresetOverride?: MapboxLightPreset;
  skipDeadspots?: boolean;
  onToggleSkipDeadspots?: () => void;
  course: RaceCourse | null; error?: string; onRetry?: () => void; controlsBottom?: number;
}) {
  const { mapbox3dAvatars } = useExperiments();
  const preparation = useRef({ expired: false, attempt: 0 });
  const [settled, setSettled] = useState(false);
  const [expired, setExpired] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useBootLoading(!onSnapshot && Boolean(webEnv.mapboxAccessToken) && !settled && !expired && !error);
  useEffect(() => {
    if (!webEnv.mapboxAccessToken || error) return;
    const timer = setTimeout(() => { preparation.current.expired = true; setExpired(true); }, 15000);
    return () => clearTimeout(timer);
  }, [attempt, error]);
  const prepared = () => { if (preparation.current.expired || preparation.current.attempt !== attempt) return; setSettled(true); onReady?.(); };

  if (!allowNonGpsUnit && !isGeographicCourseMapUnit(unit)) return null;
  if (expired && !settled) return <div className="fb-copy" role="status" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: 24, height: "100%" }}>The field could not finish loading. <button type="button" className="fb-btn-line" onClick={() => { preparation.current = { expired: false, attempt: attempt + 1 }; setExpired(false); setAttempt(value => value + 1); onRetry?.(); }}>Retry field</button></div>;
  return <div className="geographic-field-scene" style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, position: "relative" }}>
    {!webEnv.mapboxAccessToken ? <p className="fb-copy">Mapbox access is not configured.</p> : !course ?
      <div className="fb-copy" role="status" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: 24 }}>{error || "Loading this competition’s course…"}{error && onRetry ? <button type="button" className="fb-btn-line" onClick={onRetry}>Retry</button> : null}</div> :
      <CourseMap stylizedHybrid={stylizedHybrid ?? mapbox3dAvatars} cardSessionKey={cardSessionKey} initialFlat={initialFlat} onFlatChange={onFlatChange} followAthlete={followAthlete} onFollowChange={onFollowChange} onReady={prepared} onSnapshot={onSnapshot} replay={replay} key={course.name + course.length} course={course} lanes={lanes} unit={unit} selectedId={selectedId} focusRequest={focusRequest} onSelect={onSelect} distanceTarget={distanceTarget} onResumeFollow={onResumeFollow} finishRouteMetres={finishRouteMetres} goalLabel={goalLabel} goalReached={goalReached} lightPresetOverride={lightPresetOverride} skipDeadspots={skipDeadspots} onToggleSkipDeadspots={onToggleSkipDeadspots} controlsBottom={controlsBottom} extraControls={<span className="fb-btn-line" style={{ whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", cursor: "default" }}>Course: {course.name}</span>} />}
  </div>;
}
