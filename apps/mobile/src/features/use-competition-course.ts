import { useCallback, useEffect, useRef, useState } from "react";
import {
  raceCourseFromAssignment,
  DEMO_RACE_COURSE,
  isWeeklyCompeteEventKey,
  type RaceCourse,
} from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import { mobileEnv } from "../lib/env";
import { requestApi } from "../lib/api";
import { useNetworkStatus } from "../lib/network";

// Share an in-flight read between the card, prefetch, and fullscreen map.
const COURSE_REQUEST_OPTIONS = { cacheMs: 0 };
const courseCache = new Map<string, RaceCourse>();

export function clearCourseCache() {
  courseCache.clear();
}

export async function prefetchCompetitionCourse(
  sport: string,
  periodStart: string,
  periodEnd: string,
  accessToken: string,
): Promise<RaceCourse | null> {
  const cacheKey = `${accessToken}:${sport}:${periodStart}:${periodEnd}`;
  if (courseCache.has(cacheKey)) return courseCache.get(cacheKey)!;
  try {
    const query = `sport=${encodeURIComponent(sport)}&start=${encodeURIComponent(periodStart)}&end=${encodeURIComponent(periodEnd)}`;
    const data = await requestApi(mobileEnv.apiUrl, accessToken, `/api/compete/course?${query}`, COURSE_REQUEST_OPTIONS);
    const course = raceCourseFromAssignment(data, periodStart, periodEnd);
    if (course) courseCache.set(cacheKey, course);
    return course;
  } catch {
    return null;
  }
}

export function useCompetitionCourse(sport: string, periodStart: string, periodEnd: string, debug = false, enabled = true) {
  const { user, accessToken, offlineMode } = useAuth();
  const { isOnline } = useNetworkStatus();
  const [attempt, setAttempt] = useState(0);
  const [connectionRevision, setConnectionRevision] = useState(0);
  const online = useRef(isOnline);
  useEffect(() => {
    const recovered = !online.current && isOnline;
    online.current = isOnline;
    if (recovered) setConnectionRevision(value => value + 1);
  }, [isOnline]);
  const cacheKey = `${accessToken}:${sport}:${periodStart}:${periodEnd}`;
  const key = `${user?.id ?? ""}:${sport}:${periodStart}:${periodEnd}:${attempt}`;
  const [result, setResult] = useState<{ key: string; course: RaceCourse | null; error: string } | null>(null);
  const demo = user?.mode === "demo" || debug;
  const weeklyEvent = isWeeklyCompeteEventKey(sport);
  useEffect(() => {
    if (!enabled || demo || !weeklyEvent || !user || offlineMode || !online.current || !accessToken || !periodStart || !periodEnd) return;
    if (attempt === 0 && courseCache.has(cacheKey)) return;
    let cancelled = false;
    const query = `sport=${encodeURIComponent(sport)}&start=${encodeURIComponent(periodStart)}&end=${encodeURIComponent(periodEnd)}`;
    void requestApi(mobileEnv.apiUrl, accessToken, `/api/compete/course?${query}`, COURSE_REQUEST_OPTIONS)
      .then(data => raceCourseFromAssignment(data, periodStart, periodEnd))
      .then(course => {
        if (course) { const cached = courseCache.get(cacheKey); if (cached && JSON.stringify(cached) === JSON.stringify(course)) course = cached; courseCache.set(cacheKey, course); }
        if (!cancelled) setResult({ key, course, error: "" });
      })
      .catch(() => { if (!cancelled) setResult({ key, course: null, error: "Course unavailable." }); });
    return () => { cancelled = true; };
  }, [key, cacheKey, attempt, sport, periodStart, periodEnd, demo, weeklyEvent, enabled, user?.id, accessToken, offlineMode, connectionRevision]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  if (!enabled || !weeklyEvent || !periodStart || !periodEnd) return { course: null, error: "", retry };
  if (demo) return { course: DEMO_RACE_COURSE, error: "", retry };
  const currentCourse = result?.key === key ? result.course : (attempt === 0 ? courseCache.get(cacheKey) ?? null : null);
  if (offlineMode || !isOnline) {
    return {
      course: currentCourse,
      error: currentCourse ? "" : "Weekly course needs a connection.",
      retry,
    };
  }
  return { course: currentCourse, error: result?.key === key ? result.error : "", retry };
}
