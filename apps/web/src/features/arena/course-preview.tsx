"use client";
import { typographyStyle } from "@/ui/section";
import { useEffect, useRef, useState } from "react";
import { coursePreviewLanes, initialsFromName, type ArenaSceneLane, buildArenaModel, competitionTrack, competitionCourseWindow, competeNow, isMetricCompete, type CompeteState, type SportId } from "@fitness-battle/shared";
import { useCompetitionCourse } from "@/features/course/use-competition-course";
import { GeographicCourse } from "@/features/course/geographic-course";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { CompeteTimeSeriesChart } from "@/features/field/components/compete-time-series-chart";
const snapshotCache = new Map<string, string>();
const COURSE_RETRY_DELAYS_MS = [1200, 2400, 3600] as const;

function useRetriedCompetitionCourse(
  sport: SportId,
  periodStart: string,
  periodEnd: string,
  debug: boolean,
  enabled: boolean,
  optedIn = true,
) {
  const { offlineMode } = useAuth();
  const result = useCompetitionCourse(sport, periodStart, periodEnd, debug, enabled);
  const [retries, setRetries] = useState(0);
  const retryRef = useRef(result.retry);
  retryRef.current = result.retry;
  useEffect(() => {
    setRetries(0);
  }, [sport, periodStart, periodEnd, debug, optedIn]);
  useEffect(() => {
    if (result.course) {
      setRetries(0);
      return;
    }
    if (!enabled || offlineMode || !result.error || retries >= COURSE_RETRY_DELAYS_MS.length) return;
    const timer = setTimeout(() => {
      setRetries((count) => count + 1);
      retryRef.current();
    }, COURSE_RETRY_DELAYS_MS[retries]!);
    return () => clearTimeout(timer);
  }, [result.course, result.error, enabled, offlineMode, retries]);
  const retrying = !result.course && Boolean(result.error) && !offlineMode && retries < COURSE_RETRY_DELAYS_MS.length;
  return { ...result, error: retrying ? "" : result.error };
}

export function CoursePreview({ sport, queued, state, immersiveCover = false, discovery = false, periodStart, periodEnd }: {
  sport: SportId; queued: boolean; state: CompeteState; immersiveCover?: boolean; discovery?: boolean;
  /** Settled week bounds (e.g. week recap); defaults to the live competition course window. */
  periodStart?: string; periodEnd?: string;
}) {
  const { user, offlineMode } = useAuth();
  const { debugActive } = useCompete();
  const period = periodStart && periodEnd
    ? { startsAt: new Date(periodStart), endsAt: new Date(periodEnd) }
    : competitionCourseWindow(state, competeNow(state), sport);
  const optedIn = Boolean(
    state.ratings.some(r => r.sport === sport && r.optedIn) ||
    state.enrollments?.some(e => e.sport === sport),
  );
  const { course, error: courseError } = useRetriedCompetitionCourse(sport, period.startsAt.toISOString(), period.endsAt.toISOString(), Boolean(debugActive), true, optedIn);
  const model = buildArenaModel(state, undefined, competitionTrack(sport), sport), lane = model?.lanes.find(lane => lane.you);

  if (!queued && isMetricCompete(sport)) {
    return (
      <div
        className="compete-event-preview"
        style={{
          position: "relative",
          borderRadius: immersiveCover ? 0 : 12,
          overflow: "hidden",
          border: immersiveCover ? "0" : "1px solid var(--line)",
          background: "var(--paper)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          paddingBottom: immersiveCover ? 68 : 0,
          boxSizing: "border-box",
        }}
      >
        <CompeteTimeSeriesChart state={state} sport={sport} track={competitionTrack(sport)} compact />
      </div>
    );
  }

  const previewLanes = queued ? [{ id: "you", name: lane?.name ?? state.name, initials: "", you: true, value: 0 }, ...Array.from({ length: model?.lanes.filter(l => l.mystery).length ?? 0 }, (_, i) => ({ id: `mystery-${i}`, name: `Athlete #${i + 1}`, initials: "?", mystery: true, value: 0 }))] : coursePreviewLanes((model?.lanes ?? []).map(lane => ({ id: lane.id, name: lane.name, initials: lane.mystery ? "?" : initialsFromName(lane.name), avatarUrl: lane.avatarUrl, you: lane.you, ghost: lane.ghost, mystery: lane.mystery, value: lane.values[2] })), model?.unit ?? "");
  const effectiveUnit = model?.unit || (state.units === "metric" ? "km" : "mi");
  const cacheKey = `race-card-local-v9:${JSON.stringify(discovery ? [] : previewLanes)}:${discovery}:${queued}:${user?.id}:${sport}:${course?.name}:${course?.length}:${lane?.values[2]}:${state.units}`;
  const canLoadCourse = Boolean(user && !offlineMode && !courseError);
  return <div style={{ position: "relative", borderRadius: immersiveCover ? 0 : 12, overflow: "hidden" }}><Snapshot key={cacheKey} cacheKey={cacheKey} course={course} canLoadCourse={canLoadCourse} lanes={discovery ? [] : previewLanes} unit={effectiveUnit} discovery={discovery} />{course ? <small style={{ ...typographyStyle("nav"), position: "absolute", zIndex: 3, ...(immersiveCover ? { top: 8, right: 8 } : { bottom: 4, right: 6 }), textAlign: "right", background: "rgba(255,255,255,.85)", color: "#142b3b", padding: "0 4px", borderRadius: 4 }}><a href="https://www.mapbox.com/about/maps" onClick={event => event.stopPropagation()}>© Mapbox</a> · <a href="https://www.openstreetmap.org/copyright" onClick={event => event.stopPropagation()}>© OpenStreetMap</a> · <a href="https://apps.mapbox.com/feedback/" title="Improve this map" aria-label="Improve this map" onClick={event => event.stopPropagation()}>ⓘ</a></small> : null}</div>;
}
function Snapshot({ cacheKey, course, canLoadCourse, lanes, unit, discovery = false }: { cacheKey: string; course: ReturnType<typeof useCompetitionCourse>["course"]; canLoadCourse: boolean; lanes: ArenaSceneLane[]; unit: string; discovery?: boolean }) {
  const [uri, setUri] = useState(() => snapshotCache.get(cacheKey) ?? "");
  const capture = (value: string) => { if (snapshotCache.size >= 32) snapshotCache.delete(snapshotCache.keys().next().value!); snapshotCache.set(cacheKey, value); setUri(value); };
  return <div className="compete-event-preview" style={{ position: "relative", pointerEvents: "none" }}>
    {uri ? <img src={uri} alt="3D snapshot of your current race position" style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} /> : course && (lanes.length > 0 || discovery) && (unit === "mi" || unit === "km") ? <GeographicCourse course={course} lanes={lanes} unit={unit} selectedId={lanes.find(lane => lane.you)?.id ?? ""} focusRequest={0} onSelect={() => {}} onSnapshot={capture} /> : <small>{unit === "hrs" || unit === "steps" ? "Chart preview" : canLoadCourse && (lanes.length > 0 || discovery) ? "Loading course…" : "Preview unavailable"}</small>}
  </div>;
}
