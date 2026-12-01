"use client";

import { AppHeading, AppText, typographyStyle } from "@/ui/section";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import {
  analyzeRaceSplits,
  APP_ICON_PATHS,
  buildCompiledReplayField,
  buildReplayCourseIndex,
  compileReplayRunner,
  evaluateFieldDistances,
  fillMercatorPositions,
  formatRaceReplayWallClock,
  inferRaceReplayTimeZone,
  loadReplayCompactField,
  pickNearestRunnerId,
  RACE_DISTANCES,
  RACE_METERS,
  raceClock,
  raceEventGroups,
  raceSourceUrl,
  replayCoordinateAt,
  replayDistance,
  replayFeatures,
  replayLateralOffsetM,
  replayOvertaken,
  replayOvertakes,
  replayScrubberBounds,
  selectFieldRankSlice,
  validateReplayCourse,
  type CompiledReplayRunner,
  type RaceCoverage,
  type ReplayCompactPage,
  type ReplayCourseIndex,
  type ReplayData,
  type ReplayOvertake,
} from "@fitness-battle/shared";
import { webEnv } from "@/lib/env";
import { useAuth } from "@/components/auth-context";
import { addMapboxAttribution, mapboxAttributionOptions } from "@/components/maps/mapbox-attribution";
import { useRaceFavorites } from "../favorites";
import { coursePreviewsMemoryCache, coverageMemoryCache, formatEditionDisplay, RaceRouteArt } from "../race-explorer";
import { RequestRaceCta } from "../request-race-cta";
import { SegmentedToggle } from "../segmented-toggle";
import { computeSplitMetrics, SportFilterBar, SPORTS, type SportId } from "../sport-filter-bar";
import { FieldWebGLLayer } from "./field-webgl-layer";

const replayDataMemoryCache = new Map<string, ReplayData>();

function computeCourseBearing(courseIndex: ReplayCourseIndex, metres: number): number {
  const before = replayCoordinateAt(courseIndex, Math.max(0, metres - 40));
  const after = replayCoordinateAt(courseIndex, metres + 40);
  const dLon = ((after[0] - before[0]) * Math.PI) / 180;
  const lat1 = (before[1] * Math.PI) / 180;
  const lat2 = (after[1] * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return Number.isFinite(brng) ? (brng + 360) % 360 : 0;
}

type PulseKind = "overtake" | "overtaken";

type ActiveOvertakePulse = {
  key: string;
  kind: PulseKind;
  otherId: number;
  startedAt: number;
  coord: [number, number] | null;
  el: HTMLDivElement;
  ringEl: HTMLSpanElement;
  badgeEl: HTMLDivElement;
};

const OVERTAKE_PULSE_DURATION_MS = 1500;
const MAX_CONCURRENT_PULSES = 28;
const MAX_PULSES_PER_FRAME = 5;

function applyPulseVisuals(pulse: ActiveOvertakePulse, progress: number, zoom: number) {
  const ringScale = Math.max(0.32, Math.min(1.45, 0.32 + (zoom - 10.5) * 0.24));
  const badgeScale = Math.max(1, Math.min(1.65, 1 + (zoom - 11.5) * 0.18));
  const size = (8 + progress * 32) * ringScale;
  pulse.el.style.opacity = String(1 - progress);
  pulse.ringEl.style.width = `${size}px`;
  pulse.ringEl.style.height = `${size}px`;
  pulse.badgeEl.style.fontSize = `${(15 * badgeScale).toFixed(1)}px`;
}

function countOvertakesAt(events: ReadonlyArray<{ timeMs: number }>, targetMs: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (events[mid].timeMs <= targetMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function visiblePageWindow(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i);
  const pages: Array<number | "ellipsis"> = [0];
  const start = Math.max(1, current - 1);
  const end = Math.min(total - 2, current + 1);
  if (start > 1) pages.push("ellipsis");
  for (let i = start; i <= end; i++) pages.push(i);
  if (end < total - 2) pages.push("ellipsis");
  pages.push(total - 1);
  return pages;
}

function applyRunnerLayerPaint(
  instance: mapboxgl.Map,
  pinnedIds: number[],
  cameraTargetId: number | null,
  challengerId: number,
) {
  const focusId = cameraTargetId ?? -1;
  const pinnedList = pinnedIds.length > 0 ? pinnedIds : [-1];
  if (instance.getLayer("runners-halo")) {
    instance.setPaintProperty("runners-halo", "circle-radius", [
      "case",
      ["==", ["get", "id"], focusId],
      16,
      ["in", ["get", "id"], ["literal", pinnedList]],
      13,
      ["==", ["get", "id"], challengerId],
      12,
      0,
    ]);
    instance.setPaintProperty("runners-halo", "circle-color", [
      "case",
      ["==", ["get", "id"], focusId],
      "#FFB800",
      ["in", ["get", "id"], ["literal", pinnedList]],
      "#FFB800",
      "#24765c",
    ]);
  }
  if (instance.getLayer("runners")) {
    instance.setLayoutProperty("runners", "circle-sort-key", [
      "case",
      ["==", ["get", "id"], focusId],
      3,
      ["in", ["get", "id"], ["literal", pinnedList]],
      2,
      ["==", ["get", "id"], challengerId],
      2,
      0,
    ]);
    instance.setPaintProperty("runners", "circle-radius", [
      "case",
      ["==", ["get", "id"], focusId],
      8.5,
      ["in", ["get", "id"], ["literal", pinnedList]],
      7,
      ["==", ["get", "id"], challengerId],
      7,
      ["interpolate", ["linear"], ["zoom"], 10, 1.8, 12.5, 2.7, 15, 4.4],
    ]);
    instance.setPaintProperty("runners", "circle-color", [
      "case",
      ["==", ["get", "id"], focusId],
      "#FFB800",
      ["in", ["get", "id"], ["literal", pinnedList]],
      "#FFB800",
      ["==", ["get", "id"], challengerId],
      "#24765c",
      "#1c3547",
    ]);
    instance.setPaintProperty("runners", "circle-opacity", [
      "case",
      ["==", ["get", "id"], focusId],
      1,
      ["in", ["get", "id"], ["literal", pinnedList]],
      1,
      ["==", ["get", "id"], challengerId],
      1,
      0.42,
    ]);
    instance.setPaintProperty("runners", "circle-blur", [
      "case",
      ["==", ["get", "id"], focusId],
      0,
      ["in", ["get", "id"], ["literal", pinnedList]],
      0,
      ["==", ["get", "id"], challengerId],
      0,
      0.15,
    ]);
    instance.setPaintProperty("runners", "circle-stroke-width", [
      "case",
      ["==", ["get", "id"], focusId],
      2.6,
      ["in", ["get", "id"], ["literal", pinnedList]],
      2.2,
      ["==", ["get", "id"], challengerId],
      2.2,
      0,
    ]);
    instance.setPaintProperty("runners", "circle-stroke-color", "#ffffff");
  }
}

function ProgressiveSplitSignature({
  runner,
  distanceSlug,
  currentDistM,
  totalDistM,
  active,
}: {
  runner: CompiledReplayRunner;
  distanceSlug: string;
  currentDistM: number;
  totalDistM: number;
  active: boolean;
}) {
  const analysis = useMemo(() => analyzeRaceSplits(runner.splits, distanceSlug), [runner.splits, distanceSlug]);
  if (analysis.status !== "ready") return <span className="ovt-hint">—</span>;
  const validRows = analysis.rows.filter(r => r.paceMsPerKm !== null && Number.isFinite(r.paceMsPerKm));
  if (validRows.length < 2) return <span className="ovt-hint">—</span>;

  const paces = validRows.map(r => r.paceMsPerKm!);
  const mean = paces.reduce((a, b) => a + b, 0) / paces.length;
  const minP = Math.min(...paces, mean * 0.91);
  const maxP = Math.max(...paces, mean * 1.09);
  const span = Math.max(1, maxP - minP);

  const pts: [number, number][] = [
    { distanceM: 0, pace: paces[0] },
    ...validRows.map(r => ({ distanceM: r.distanceM, pace: r.paceMsPerKm! })),
  ].map(pt => [
    5 + (Math.max(0, Math.min(totalDistM, pt.distanceM)) / Math.max(1, totalDistM)) * 100,
    4 + ((pt.pace - minP) / span) * 16,
  ]);

  const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const frac = totalDistM > 0 ? Math.max(0, Math.min(1, currentDistM / totalDistM)) : 0;
  const clipWidth = 5 + frac * 100;

  let dotY = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (clipWidth <= b[0] || i === pts.length - 1) {
      const w = b[0] > a[0] ? Math.max(0, Math.min(1, (clipWidth - a[0]) / (b[0] - a[0]))) : 0;
      dotY = a[1] + (b[1] - a[1]) * w;
      break;
    }
  }

  const clipId = `replay-sig-${runner.id}`;
  const { stroke, badge, tone } = computeSplitMetrics(analysis, runner.splits.finishMs);
  return (
    <span className="ovt-split-cell" title={tone === "negative" ? `Negative split (${badge})` : tone === "positive" ? `Positive split (${badge})` : "Even split"}>
      <svg
        className="ovt-replay-micro"
        viewBox="0 0 110 25"
        aria-label="Recorded split pace signature progressively revealed with elapsed time"
      >
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width={clipWidth.toFixed(2)} height="25" />
          </clipPath>
        </defs>
        <path d={path} fill="none" stroke="#d0dad7" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path
          d={path}
          fill="none"
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          clipPath={`url(#${clipId})`}
        />
        <circle
          cx={clipWidth.toFixed(2)}
          cy={dotY.toFixed(2)}
          r="2.9"
          fill={stroke}
          stroke="#142b3b"
          strokeWidth="1.2"
          opacity={active ? 1 : 0}
        />
      </svg>
      {badge && <span className={`ovt-split-badge ${tone}`}>{badge}</span>}
    </span>
  );
}

type RunnerWithDistance = {
  runner: CompiledReplayRunner;
  distM: number;
  finished: boolean;
  finishMs: number;
};

function DuelAthleteCard({
  roleLabel,
  roleColor,
  entry,
  runners,
  excludeId,
  onSelect,
  onClear,
}: {
  roleLabel: string;
  roleColor: string;
  entry: RunnerWithDistance | null;
  runners: CompiledReplayRunner[];
  excludeId: number | null;
  onSelect: (id: number) => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const filtered = useMemo(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase().replace(/^#/, "");
    const out: CompiledReplayRunner[] = [];
    for (let i = 0; i < runners.length; i++) {
      const r = runners[i];
      if (r.id === excludeId) continue;
      if (
        !q ||
        r.name.toLowerCase().includes(q) ||
        (r.bib && r.bib.toLowerCase().includes(q)) ||
        raceClock(r.splits.finishMs).includes(q)
      ) {
        out.push(r);
        if (out.length >= 60) break;
      }
    }
    return out;
  }, [open, runners, excludeId, query]);

  return (
    <div ref={cardRef} className={`ovt-duel-side ${entry ? "" : "is-empty"}`}>
      <div className="ovt-duel-card-head">
        <AppText role="label" as="small" style={{ color: roleColor }}>● {roleLabel}</AppText>
        {entry && (
          <button
            type="button"
            className="ovt-duel-clear"
            onClick={() => {
              onClear();
              setQuery("");
            }}
            aria-label={`Clear ${roleLabel} athlete`}
            title={`Clear ${roleLabel}`}
          >
            ×
          </button>
        )}
      </div>

      {entry ? (
        <>
          <b>
            {entry.runner.name}
            {entry.runner.bib ? ` · #${entry.runner.bib}` : ""}
          </b>
          <small>
            {(entry.distM / 1000).toFixed(2)} km · Finish {raceClock(entry.finishMs)}
          </small>
        </>
      ) : (
        <span className="ovt-duel-empty-title">No athlete selected</span>
      )}

      <div className="ovt-duel-search-wrap">
        <input
          type="search"
          className="ovt-duel-search-input"
          placeholder={entry ? "Search name or bib to switch…" : `Search ${roleLabel.toLowerCase()} by name or bib…`}
          aria-label={`Search ${roleLabel} athlete by name or bib`}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={e => {
            setQuery(e.target.value);
            setOpen(true);
          }}
        />
        {open && (
          <div className="ovt-duel-search-results" role="listbox" aria-label={`${roleLabel} athlete results`}>
            {filtered.length === 0 ? (
              <div className="ovt-duel-search-empty">No matching athletes</div>
            ) : (
              filtered.map(r => {
                const isSelected = entry?.runner.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`ovt-pill-option ${isSelected ? "is-selected" : ""}`}
                    onClick={() => {
                      onSelect(r.id);
                      setQuery("");
                      setOpen(false);
                    }}
                  >
                    <span className="ovt-pill-option-text">
                      <span>
                        {r.name}
                        {r.bib ? ` (#${r.bib})` : ""}
                      </span>
                      <small>{raceClock(r.splits.finishMs)}</small>
                    </span>
                    {isSelected && <span className="ovt-pill-check">✓</span>}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function parseReplayEditionId(raw: string | undefined | null): number | null {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function ReplayPlayer({
  scope,
  initialIds,
  initialCoverage = null,
  initialCoursePreviews,
  active = true,
}: {
  scope: { edition: string; distance: string; sex: string; clock: string };
  initialIds: string;
  initialCoverage?: RaceCoverage[] | null;
  initialCoursePreviews?: Record<string, [number, number][]>;
  active?: boolean;
}) {
  const { user } = useAuth();
  const saved = useRaceFavorites();

  const [coverage, setCoverage] = useState<RaceCoverage[] | null>(() => {
    if (initialCoverage) {
      coverageMemoryCache.data = initialCoverage;
      return initialCoverage;
    }
    return coverageMemoryCache.data;
  });
  useEffect(() => {
    if (coverage !== null) return;
    fetch("/api/rankings/coverage")
      .then(r => (r.ok ? r.json() : null))
      .then((c: RaceCoverage[] | null) => {
        if (Array.isArray(c)) {
          coverageMemoryCache.data = c;
          setCoverage(c);
        }
      })
      .catch(() => {});
  }, [coverage]);

  const [coursePreviews, setCoursePreviews] = useState<Record<string, [number, number][]> | null>(() => {
    if (initialCoursePreviews) {
      coursePreviewsMemoryCache.data = initialCoursePreviews;
      return initialCoursePreviews;
    }
    return coursePreviewsMemoryCache.data;
  });
  const [hideIneligible, setHideIneligible] = useState(false);

  useEffect(() => {
    if (coursePreviews !== null) return;
    fetch("/api/rankings/courses")
      .then(r => (r.ok ? r.json() : null))
      .then((p: Record<string, [number, number][]> | null) => {
        if (p && typeof p === "object") {
          coursePreviewsMemoryCache.data = p;
          setCoursePreviews(p);
        }
      })
      .catch(() => {});
  }, [coursePreviews]);

  const [sport, setSport] = useState<SportId>("running");
  const [sportFormat, setSportFormat] = useState<string>(scope.distance || "marathon");
  const [editionId, setEditionId] = useState<number | null>(() => parseReplayEditionId(scope.edition));
  const [distanceSlug, setDistanceSlug] = useState<string>(scope.distance || "marathon");
  const [category, setCategory] = useState(scope.sex);
  const clock = "chip";
  const [ids, setIds] = useState<string | null>(initialIds ? initialIds : null);
  const [attempt, setAttempt] = useState(0);
  const [runnerSearch, setRunnerSearch] = useState("");

  const activeSportObj = SPORTS.find(s => s.id === sport) ?? SPORTS[0];
  const isRunningSport = sport === "running";

  useEffect(() => {
    const nextEd = parseReplayEditionId(scope.edition);
    if (nextEd !== editionId) setEditionId(nextEd);
    if (scope.distance && scope.distance !== distanceSlug) {
      setDistanceSlug(scope.distance);
      setSportFormat(scope.distance);
    }
    if (scope.sex && scope.sex !== category) setCategory(scope.sex);
    setIds(initialIds ? initialIds : null);
  }, [scope.edition, scope.distance, scope.sex, initialIds]);

  const [data, setData] = useState<ReplayData | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  const [time, setTime] = useState(0);
  const [rankTime, setRankTime] = useState(0);
  const timeRef = useRef(0);
  const hudClockRef = useRef<HTMLElement | null>(null);
  const scrubberClockRef = useRef<HTMLSpanElement | null>(null);
  const scrubberInputRef = useRef<HTMLInputElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [mapTheme, setMapTheme] = useState<"light" | "dark">("light");
  const [camHintOpen, setCamHintOpen] = useState(false);
  const [showOvertakes, setShowOvertakes] = useState(true);
  const [showOvertakenCounter, setShowOvertakenCounter] = useState(false);
  const [showOvertakenOnMap, setShowOvertakenOnMap] = useState(true);
  const [cropToRaceTime, setCropToRaceTime] = useState(false);
  const [overtakeHudDismissed, setOvertakeHudDismissed] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const focusDotRef = useRef<HTMLDivElement | null>(null);
  const focusCoordRef = useRef<[number, number] | null>(null);
  const pinnedDotRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pinnedCoordsRef = useRef<Record<number, [number, number]>>({});
  const trailPathRef = useRef<SVGPathElement | null>(null);
  const trailCoordsRef = useRef<[number, number][]>([]);
  const overtakeLayerRef = useRef<HTMLDivElement | null>(null);
  const activePulsesRef = useRef<ActiveOvertakePulse[]>([]);
  const overtakeCountRef = useRef<HTMLElement | null>(null);
  const overtakenCountRef = useRef<HTMLElement | null>(null);
  const prevTargetTimeRef = useRef<number>(0);
  const [wall, setWall] = useState(true);
  const [includeWheelchair, setIncludeWheelchair] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [mapError, setMapError] = useState("");
  const [mapAttempt, setMapAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);

  // Multi-athlete pinning + single camera focus target among pinned athletes
  const [cameraMode, setCameraMode] = useState<"field" | "follow" | "chase3d">("field");
  const [pinnedIds, setPinnedIds] = useState<number[]>([]);
  const [cameraTargetId, setCameraTargetId] = useState<number | null>(null);

  // Head-to-head duel slots (both empty by default unless athletes are pinned or sent from Duel)
  const [duelPrimaryId, setDuelPrimaryId] = useState<number | null>(null);
  const [peerId, setPeerId] = useState<number | null>(null);

  const [replayMode, setReplayMode] = useState<"field" | "finish" | "duel">("field");
  const [page, setPage] = useState(0);
  const pageSize = 9;

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");

  const abort = useRef<AbortController | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);

  const distanceObj = useMemo(
    () => RACE_DISTANCES.find(d => d.slug === distanceSlug) ?? RACE_DISTANCES[3],
    [distanceSlug],
  );
  const storedDistance = distanceObj.stored;
  const totalMeters = RACE_METERS[storedDistance] ?? 42195;

  const allRaceEditions = useMemo(() => raceEventGroups(coverage ?? [], "all"), [coverage]);

  const activeRaceMeta = useMemo(
    () =>
      editionId !== null
        ? (allRaceEditions.find(g => g.edition_id === editionId && g.distance_slug === storedDistance) ??
          allRaceEditions.find(g => g.edition_id === editionId) ??
          null)
        : null,
    [allRaceEditions, editionId, storedDistance],
  );

  const replayWallTimeZone = useMemo(() => {
    if (data?.timeZone) return data.timeZone;
    if (activeRaceMeta) return inferRaceReplayTimeZone(activeRaceMeta.event_name);
    return null;
  }, [data?.timeZone, activeRaceMeta]);

  function emitReplayScope(nextEd: number | null, nextDist: string, nextSex: string, nextIds: string | null) {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("ovt:replay-scope", {
        detail: {
          edition: nextEd !== null ? String(nextEd) : "",
          distance: nextDist,
          sex: nextSex,
          ids: nextIds ?? "",
        },
      }),
    );
  }

  function selectRaceEdition(nextEditionId: number, nextDistanceStored?: string) {
    const distObj = nextDistanceStored
      ? (RACE_DISTANCES.find(d => d.stored === nextDistanceStored) ?? distanceObj)
      : distanceObj;
    setEditionId(nextEditionId);
    setDistanceSlug(distObj.slug);
    setSportFormat(distObj.slug);
    setIds(null);
    setPage(0);
    setPickerOpen(false);
    emitReplayScope(nextEditionId, distObj.slug, category, null);
  }

  function togglePinRunner(id: number) {
    setPinnedIds(prev => {
      const exists = prev.includes(id);
      if (exists) {
        const next = prev.filter(x => x !== id);
        setCameraTargetId(curr => (curr === id ? (next[0] ?? null) : curr));
        if (next.length === 0) setCameraMode("field");
        return next;
      }
      const next = [...prev, id];
      setCameraTargetId(id);
      if (prev.length === 0) setCameraMode("follow");
      return next;
    });
  }

  const scopeKey = useMemo(() => {
    const params = new URLSearchParams({
      distance: distanceSlug,
      sex: category,
      clock,
    });
    if (editionId !== null) params.set("edition", String(editionId));
    if (includeWheelchair) params.set("wheelchair", "1");
    return params.toString();
  }, [editionId, distanceSlug, category, clock, includeWheelchair]);

  useEffect(() => {
    if (active && map.current) {
      requestAnimationFrame(() => map.current?.resize());
    } else if (!active && playing) {
      setPlaying(false);
    }
  }, [active, playing, mapExpanded]);

  useEffect(() => {
    if (editionId === null) {
      abort.current?.abort();
      setBusy(false);
      setData(null);
      setError("");
      setProgress(0);
      timeRef.current = 0;
      setTime(0);
      setRankTime(0);
      setPlaying(false);
      return;
    }

    const cacheKey = `${scopeKey}|${ids ?? ""}`;
    const cached = replayDataMemoryCache.get(cacheKey);
    if (cached) {
      setData(cached);
      setBusy(false);
      setError("");
      return;
    }

    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setData(null);
    setError("");
    setProgress(0);
    timeRef.current = 0;
    setTime(0);
    setRankTime(0);
    setPlaying(false);
    setWall(true);
    void loadReplayCompactField(
      async after => {
        const params = new URLSearchParams(scopeKey);
        params.set("after", String(after));
        params.set("format", "compact");
        if (ids !== null && ids.trim() !== "") params.set("ids", ids);
        const response = await fetch(`/api/rankings/replay?${params}`, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(
            response.status === 404
              ? "Reviewed course and checkpoint timing profiles are not yet available for this race edition."
              : "Replay could not load.",
          );
        }
        return response.json() as Promise<ReplayCompactPage>;
      },
      () => controller.signal.aborted,
      setProgress,
      partial => {
        if (!controller.signal.aborted && validateReplayCourse(partial.course, storedDistance)) {
          setData(partial);
        }
      },
    )
      .then(value => {
        if (!controller.signal.aborted) {
          if (!validateReplayCourse(value.course, storedDistance)) {
            throw new Error("Course alignment needs review.");
          }
          replayDataMemoryCache.set(cacheKey, value);
          setData(value);
        }
      })
      .catch(e => {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "Replay unavailable.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [scopeKey, ids, attempt, storedDistance]);

  const runners = useMemo(
    () =>
      data?.runners.flatMap(r => {
        const compiled = compileReplayRunner(r, storedDistance);
        return compiled ? [compiled] : [];
      }) ?? [],
    [data, storedDistance],
  );
  const hasCheckpointSplits = useMemo(() => runners.some(r => r.points.length > 2), [runners]);

  // Preserve valid selections on field change once streaming completes, never auto-select default athletes
  useEffect(() => {
    if (busy) return;
    if (!runners.length) {
      setPinnedIds([]);
      setCameraTargetId(null);
      setDuelPrimaryId(null);
      setPeerId(null);
      return;
    }
    const idSet = new Set(runners.map(r => r.id));
    setPinnedIds(prev => prev.filter(id => idSet.has(id)));
    setCameraTargetId(prev => (prev !== null && idSet.has(prev) ? prev : null));
    setDuelPrimaryId(prev => (prev !== null && idSet.has(prev) ? prev : null));
    setPeerId(prev => (prev !== null && idSet.has(prev) ? prev : null));
  }, [runners, busy]);

  const savedInFieldIds = useMemo(() => {
    const idSet = new Set(runners.map(r => r.id));
    return saved.ids.filter(id => idSet.has(id));
  }, [runners, saved.ids]);

  const allSavedPinnedInReplay = useMemo(
    () => savedInFieldIds.length > 0 && savedInFieldIds.every(id => pinnedIds.includes(id)),
    [savedInFieldIds, pinnedIds],
  );

  function toggleSavedAthletesPinned() {
    if (!user) {
      window.dispatchEvent(
        new CustomEvent("ovt:require-auth", {
          detail: { action: "save", target: "your saved results" },
        }),
      );
      return;
    }
    if (!savedInFieldIds.length) return;
    setPinnedIds(prev => {
      if (allSavedPinnedInReplay) {
        const removeSet = new Set(savedInFieldIds);
        const next = prev.filter(id => !removeSet.has(id));
        setCameraTargetId(curr => (curr !== null && removeSet.has(curr) ? (next[0] ?? null) : curr));
        if (next.length === 0) setCameraMode("field");
        return next;
      }
      const next = Array.from(new Set([...prev, ...savedInFieldIds]));
      setCameraTargetId(curr => curr ?? savedInFieldIds[0] ?? null);
      return next;
    });
  }

  const course = data?.course ?? null;
  const courseIndex = useMemo(() => (course ? buildReplayCourseIndex(course) : null), [course]);
  const field = useMemo(() => buildCompiledReplayField(runners, wall), [runners, wall]);
  const timeline = useMemo(
    () => ({ wallAvailable: field.wallAvailable, origin: field.wallOrigin, duration: field.duration }),
    [field],
  );

  const [expandedOvertakeId, setExpandedOvertakeId] = useState<number | null>(null);
  const activeOvertakeRunner = useMemo(() => {
    const targetId = cameraTargetId ?? duelPrimaryId ?? pinnedIds[0] ?? null;
    if (targetId === null) return null;
    return runners.find(r => r.id === targetId) ?? null;
  }, [cameraTargetId, duelPrimaryId, pinnedIds, runners]);
  const overtakes = useMemo(
    () => (activeOvertakeRunner ? replayOvertakes(activeOvertakeRunner, runners, timeline.origin) : []),
    [activeOvertakeRunner, runners, timeline.origin],
  );
  const overtaken = useMemo(
    () => (activeOvertakeRunner && showOvertakenCounter ? replayOvertaken(activeOvertakeRunner, runners, timeline.origin) : []),
    [activeOvertakeRunner, showOvertakenCounter, runners, timeline.origin],
  );
  const expandedOvertakes = useMemo(() => {
    if (expandedOvertakeId === null) return [];
    const r = runners.find(x => x.id === expandedOvertakeId);
    return r ? replayOvertakes(r, runners, timeline.origin) : [];
  }, [expandedOvertakeId, runners, timeline.origin]);
  const scrubberBounds = useMemo(
    () => replayScrubberBounds(activeOvertakeRunner, timeline.origin, timeline.duration, cropToRaceTime),
    [activeOvertakeRunner, timeline.origin, timeline.duration, cropToRaceTime],
  );
  const athleteSpan = useMemo(() => {
    if (scrubberBounds.athleteStartMs === null || scrubberBounds.athleteEndMs === null || timeline.duration <= 0) {
      return null;
    }
    const denom = Math.max(timeline.duration, 1);
    return {
      startMs: scrubberBounds.athleteStartMs,
      endMs: scrubberBounds.athleteEndMs,
      startPct: (100 * scrubberBounds.athleteStartMs) / denom,
      endPct: (100 * scrubberBounds.athleteEndMs) / denom,
    };
  }, [scrubberBounds.athleteStartMs, scrubberBounds.athleteEndMs, timeline.duration]);

  const clearActivePulses = (kind?: PulseKind) => {
    if (!kind) {
      for (const p of activePulsesRef.current) {
        p.el.remove();
      }
      activePulsesRef.current = [];
      return;
    }
    const list = activePulsesRef.current;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].kind === kind) {
        list[i].el.remove();
        list.splice(i, 1);
      }
    }
  };

  const reprojectActivePulses = (instance: mapboxgl.Map) => {
    const nowPerf = performance.now();
    const zoom = instance.getZoom();
    for (const p of activePulsesRef.current) {
      if (!p.coord) continue;
      const px = instance.project(p.coord);
      p.el.style.transform = `translate3d(${px.x}px, ${px.y}px, 0)`;
      const progress = Math.max(0, Math.min(1, (nowPerf - p.startedAt) / OVERTAKE_PULSE_DURATION_MS));
      applyPulseVisuals(p, progress, zoom);
    }
  };

  const spawnOvertakePulse = (key: string, otherId: number, nowPerf: number, kind: PulseKind = "overtake") => {
    const layer = overtakeLayerRef.current;
    if (!layer) return;
    const list = activePulsesRef.current;
    if (list.some(p => p.key === key)) return;
    while (list.length >= MAX_CONCURRENT_PULSES) {
      const oldest = list.shift();
      oldest?.el.remove();
    }
    const el = document.createElement("div");
    el.className = kind === "overtaken" ? "ovt-overtake-overlay is-overtaken" : "ovt-overtake-overlay";
    const ringEl = document.createElement("span");
    ringEl.className = kind === "overtaken" ? "ovt-overtake-ring is-overtaken" : "ovt-overtake-ring";
    const badgeEl = document.createElement("div");
    badgeEl.className = kind === "overtaken" ? "ovt-overtake-plus1 is-overtaken" : "ovt-overtake-plus1";
    badgeEl.textContent = "+1";
    el.appendChild(ringEl);
    el.appendChild(badgeEl);
    layer.appendChild(el);
    list.push({ key, kind, otherId, startedAt: nowPerf, coord: null, el, ringEl, badgeEl });
  };

  const emitCrossingsInWindow = (
    events: ReadonlyArray<ReplayOvertake>,
    prevT: number,
    targetTime: number,
    nowPerf: number,
    kind: PulseKind,
  ) => {
    if (events.length === 0) return;
    if (targetTime > prevT) {
      let lo = 0;
      let hi = events.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (events[mid].timeMs <= prevT) lo = mid + 1;
        else hi = mid;
      }
      const crossed: ReplayOvertake[] = [];
      for (let i = lo; i < events.length && events[i].timeMs <= targetTime; i++) {
        crossed.push(events[i]);
      }
      if (crossed.length > 0) {
        const step = Math.max(1, Math.ceil(crossed.length / MAX_PULSES_PER_FRAME));
        for (let i = 0; i < crossed.length; i += step) {
          const ev = crossed[i];
          spawnOvertakePulse(`${kind}:${ev.otherId}-${ev.timeMs}`, ev.otherId, nowPerf, kind);
        }
      }
    } else if (!activePulsesRef.current.some(p => p.kind === kind)) {
      const nearPass = events.find(e => targetTime >= e.timeMs - 200 && targetTime <= e.timeMs + 400);
      if (nearPass) {
        spawnOvertakePulse(`${kind}:${nearPass.otherId}-${nearPass.timeMs}`, nearPass.otherId, nowPerf, kind);
      }
    }
  };

  useEffect(() => {
    setOvertakeHudDismissed(false);
    clearActivePulses();
  }, [activeOvertakeRunner?.id]);

  useEffect(() => {
    if (!showOvertakes) clearActivePulses("overtake");
  }, [showOvertakes]);

  useEffect(() => {
    if (!showOvertakenCounter || !showOvertakenOnMap) clearActivePulses("overtaken");
  }, [showOvertakenCounter, showOvertakenOnMap]);

  useEffect(() => {
    clearActivePulses();
  }, [wall, course]);

  useEffect(() => {
    if (!mapExpanded) {
      setMobileSheetOpen(false);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMapExpanded(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mapExpanded]);

  const seekToTime = (rawTime: number, pause = false) => {
    const minBound = timeline.duration > 0 ? scrubberBounds.minMs : 0;
    const maxBound = timeline.duration > 0 ? scrubberBounds.maxMs : 0;
    const nextTime = Math.max(minBound, Math.min(maxBound, rawTime));
    if (pause) setPlaying(false);
    timeRef.current = nextTime;
    setTime(nextTime);
    setRankTime(nextTime);
    if (scrubberInputRef.current) scrubberInputRef.current.value = String(nextTime);
    if (scrubberClockRef.current) {
      scrubberClockRef.current.textContent = raceClock(Math.max(0, nextTime - scrubberBounds.minMs));
    }
    if (hudClockRef.current) {
      hudClockRef.current.textContent =
        timeline.origin !== null
          ? formatRaceReplayWallClock(timeline.origin + nextTime, replayWallTimeZone)
          : raceClock(nextTime);
    }
    if (overtakeCountRef.current) {
      overtakeCountRef.current.textContent = countOvertakesAt(overtakes, nextTime).toLocaleString();
    }
    if (overtakenCountRef.current) {
      overtakenCountRef.current.textContent = countOvertakesAt(overtaken, nextTime).toLocaleString();
    }
    if (ready && map.current && data) {
      pushMapFrameRef.current(nextTime);
    }
  };

  useEffect(() => {
    if (timeline.duration <= 0) return;
    if (scrubberBounds.cropped && (timeRef.current < scrubberBounds.minMs || timeRef.current > scrubberBounds.maxMs)) {
      seekToTime(Math.max(scrubberBounds.minMs, Math.min(scrubberBounds.maxMs, timeRef.current)));
      return;
    }
    if (scrubberClockRef.current) {
      scrubberClockRef.current.textContent = raceClock(Math.max(0, timeRef.current - scrubberBounds.minMs));
    }
    if (scrubberInputRef.current) {
      scrubberInputRef.current.value = String(timeRef.current);
    }
  }, [scrubberBounds.cropped, scrubberBounds.minMs, scrubberBounds.maxMs, timeline.duration]);

  const jumpToPass = (moment: number) => {
    seekToTime(moment - 1000);
  };

  // Highlighted subset (pinned / camera target / duel) rendered as crisp Mapbox circles above the WebGL field
  const highlightedRunners = useMemo(() => {
    const idSet = new Set<number>(pinnedIds);
    if (cameraTargetId !== null) idSet.add(cameraTargetId);
    if (replayMode === "duel") {
      if (duelPrimaryId !== null) idSet.add(duelPrimaryId);
      if (peerId !== null) idSet.add(peerId);
    }
    const list: CompiledReplayRunner[] = [];
    for (const id of idSet) {
      const idx = field.idToIndex.get(id);
      if (idx !== undefined && runners[idx]) list.push(runners[idx]);
    }
    return list;
  }, [pinnedIds, cameraTargetId, replayMode, duelPrimaryId, peerId, field, runners]);

  const fieldLayerRef = useRef<FieldWebGLLayer | null>(null);
  const fieldDistancesRef = useRef<Float32Array>(new Float32Array(0));
  const mercatorXYRef = useRef<Float32Array>(new Float32Array(0));
  if (fieldDistancesRef.current.length !== field.count) {
    fieldDistancesRef.current = new Float32Array(field.count);
    mercatorXYRef.current = new Float32Array(field.count * 2);
  }

  const pushMapFrameRef = useRef<(targetTime: number) => void>(() => {});
  pushMapFrameRef.current = (targetTime: number) => {
    const instance = map.current;
    if (!instance || !data || !courseIndex) return;
    if (fieldLayerRef.current) {
      evaluateFieldDistances(field, targetTime, fieldDistancesRef.current);
      // Exclude highlighted/pinned runners from WebGL field layer so they are only drawn once (crisp Float64 Mapbox layer)
      for (const hr of highlightedRunners) {
        const idx = field.idToIndex.get(hr.id);
        if (idx !== undefined) fieldDistancesRef.current[idx] = -1;
      }
      const activeCount = fillMercatorPositions(
        courseIndex,
        field,
        fieldDistancesRef.current,
        mercatorXYRef.current,
      );
      fieldLayerRef.current.updatePositions(
        mercatorXYRef.current,
        activeCount,
        courseIndex.originMx,
        courseIndex.originMy,
      );
    }
    const pinnedSrc = instance.getSource("runners") as mapboxgl.GeoJSONSource | undefined;
    if (pinnedSrc) {
      pinnedSrc.setData({ type: "FeatureCollection", features: [] });
    }

    // Update synchronous main-thread dots for ALL pinned/highlighted runners (zero worker lag / zero jitter)
    const nextPinnedCoords: Record<number, [number, number]> = {};
    for (const hr of highlightedRunners) {
      if (hr.id === cameraTargetId) continue;
      const eff =
        targetTime - (timeline.origin !== null && Number.isFinite(hr.startMs) ? hr.startMs - timeline.origin : 0);
      const distM = replayDistance(hr, Math.max(0, eff)) ?? 0;
      const coord = replayCoordinateAt(courseIndex, distM, replayLateralOffsetM(hr.id, distM));
      nextPinnedCoords[hr.id] = coord;
      const el = pinnedDotRefs.current[hr.id];
      if (el) {
        const px = instance.project(coord);
        el.style.transform = `translate3d(${px.x}px, ${px.y}px, 0)`;
        el.style.opacity = "1";
      }
    }
    pinnedCoordsRef.current = nextPinnedCoords;

    // Update synchronous main-thread focus dot (zero GeoJSON worker lag / zero jitter)
    if (cameraTargetId !== null) {
      const idx = field.idToIndex.get(cameraTargetId);
      const r = idx !== undefined ? runners[idx] : undefined;
      if (r) {
        const eff =
          targetTime - (timeline.origin !== null && Number.isFinite(r.startMs) ? r.startMs - timeline.origin : 0);
        const distM = replayDistance(r, Math.max(0, eff)) ?? 0;
        const coord = replayCoordinateAt(courseIndex, distM);
        focusCoordRef.current = coord;
        if (focusDotRef.current) {
          const px = instance.project(coord);
          focusDotRef.current.style.transform = `translate3d(${px.x}px, ${px.y}px, 0)`;
          focusDotRef.current.style.opacity = "1";
        }
      }
    } else {
      focusCoordRef.current = null;
      if (focusDotRef.current) focusDotRef.current.style.opacity = "0";
    }

    // Gold trail behind the active/pinned athlete:
    // Use Mapbox's native 3D GPU line layer in tilted POV (pitch > 0), and synchronous SVG in 2D (pitch === 0) for zero jitter
    const trailSrc = instance.getSource("pinned-trail") as mapboxgl.GeoJSONSource | undefined;
    if (activeOvertakeRunner) {
      const eff =
        targetTime -
        (timeline.origin !== null && Number.isFinite(activeOvertakeRunner.startMs)
          ? activeOvertakeRunner.startMs - timeline.origin
          : 0);
      const distM = replayDistance(activeOvertakeRunner, Math.max(0, eff)) ?? 0;
      const coords: [number, number][] = [];
      for (const pt of data.course.points) {
        if (pt[2] <= distM) coords.push([pt[0], pt[1]]);
        else break;
      }
      coords.push(replayCoordinateAt(courseIndex, distM));
      trailCoordsRef.current = coords;
      const isTilted = cameraMode === "chase3d" || instance.getPitch() > 1;
      if (isTilted) {
        if (trailPathRef.current) trailPathRef.current.setAttribute("d", "");
        trailSrc?.setData({
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: coords.length >= 2 ? coords : [coords[0], coords[0]] },
        });
      } else {
        trailSrc?.setData({ type: "FeatureCollection", features: [] });
        if (trailPathRef.current) {
          let d = "";
          for (let i = 0; i < coords.length; i++) {
            const p = instance.project(coords[i]);
            d += `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }
          trailPathRef.current.setAttribute("d", d);
        }
      }
    } else {
      trailCoordsRef.current = [];
      if (trailPathRef.current) trailPathRef.current.setAttribute("d", "");
      trailSrc?.setData({ type: "FeatureCollection", features: [] });
    }

    // Independent synchronous main-thread overtake & overtaken pulse rings + "+1" badges (zero worker lag, each on its own timer)
    const nowPerf = performance.now();
    const prevT = prevTargetTimeRef.current;
    prevTargetTimeRef.current = targetTime;
    const anyPulseEnabled = showOvertakes || (showOvertakenCounter && showOvertakenOnMap);
    if (!anyPulseEnabled || !activeOvertakeRunner) {
      clearActivePulses();
    } else {
      if (targetTime < prevT) {
        clearActivePulses();
      } else {
        if (showOvertakes) {
          emitCrossingsInWindow(overtakes, prevT, targetTime, nowPerf, "overtake");
        }
        if (showOvertakenCounter && showOvertakenOnMap) {
          emitCrossingsInWindow(overtaken, prevT, targetTime, nowPerf, "overtaken");
        }
      }

      const pulses = activePulsesRef.current;
      for (let i = pulses.length - 1; i >= 0; i--) {
        const pulse = pulses[i];
        const elapsed = nowPerf - pulse.startedAt;
        if (elapsed >= OVERTAKE_PULSE_DURATION_MS) {
          pulse.el.remove();
          pulses.splice(i, 1);
          continue;
        }
        const otherIdx = field.idToIndex.get(pulse.otherId);
        const otherRunner = otherIdx !== undefined ? runners[otherIdx] : undefined;
        let coord: [number, number] | null = null;
        if (otherRunner) {
          const eff =
            targetTime -
            (timeline.origin !== null && Number.isFinite(otherRunner.startMs) ? otherRunner.startMs - timeline.origin : 0);
          const distM = replayDistance(otherRunner, Math.max(0, eff)) ?? 0;
          coord = replayCoordinateAt(courseIndex, distM, replayLateralOffsetM(otherRunner.id, distM));
        }
        pulse.coord = coord;
        if (coord) {
          const progress = Math.max(0, Math.min(1, elapsed / OVERTAKE_PULSE_DURATION_MS));
          const px = instance.project(coord);
          pulse.el.style.transform = `translate3d(${px.x}px, ${px.y}px, 0)`;
          applyPulseVisuals(pulse, progress, instance.getZoom());
        } else {
          pulse.el.style.opacity = "0";
        }
      }
    }
  };

  const togglePinRunnerRef = useRef(togglePinRunner);
  togglePinRunnerRef.current = togglePinRunner;
  const pickContextRef = useRef({ courseIndex, field });
  pickContextRef.current = { courseIndex, field };

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => {
      setReduced(preference.matches);
      if (preference.matches) setPlaying(false);
    };
    changed();
    preference.addEventListener("change", changed);
    return () => preference.removeEventListener("change", changed);
  }, []);

  useEffect(() => {
    const hidden = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);

  // Sync React time/rankTime when playback pauses so scrubber and leaderboard match exact stop frame
  useEffect(() => {
    if (!playing) {
      setTime(timeRef.current);
      setRankTime(timeRef.current);
      if (scrubberInputRef.current) {
        scrubberInputRef.current.value = String(timeRef.current);
      }
    }
  }, [playing]);

  useEffect(() => {
    if (!playing && scrubberInputRef.current) {
      scrubberInputRef.current.value = String(time);
    }
  }, [time, playing]);

  // 60–120fps WebGL rAF playback loop: zero GeoJSON tiling on field + smooth camera + 4Hz leaderboard sync
  useEffect(() => {
    if (!playing || reduced || !data || !courseIndex || timeline.duration <= 0) return;
    let rafId = 0;
    let previous = performance.now();
    let lastRankSync = previous;
    let lastDuelSync = previous;

    const tick = (now: number) => {
      const dt = Math.min(now - previous, 100);
      previous = now;
      const nextTime = Math.min(scrubberBounds.maxMs, timeRef.current + dt * speed);
      timeRef.current = nextTime;

      if (scrubberInputRef.current) {
        scrubberInputRef.current.value = String(nextTime);
      }
      if (scrubberClockRef.current) {
        scrubberClockRef.current.textContent = raceClock(Math.max(0, nextTime - scrubberBounds.minMs));
      }
      if (hudClockRef.current) {
        hudClockRef.current.textContent =
          timeline.origin !== null
            ? formatRaceReplayWallClock(timeline.origin + nextTime, replayWallTimeZone)
            : raceClock(nextTime);
      }
      if (overtakeCountRef.current) {
        overtakeCountRef.current.textContent = countOvertakesAt(overtakes, nextTime).toLocaleString();
      }
      if (overtakenCountRef.current) {
        overtakenCountRef.current.textContent = countOvertakesAt(overtaken, nextTime).toLocaleString();
      }

      if (ready && map.current) {
        pushMapFrameRef.current(nextTime);

        if (cameraMode !== "field" && cameraTargetId !== null) {
          const idx = field.idToIndex.get(cameraTargetId);
          const r = idx !== undefined ? runners[idx] : undefined;
          if (r) {
            const effectiveTime =
              nextTime - (timeline.origin !== null && Number.isFinite(r.startMs) ? r.startMs - timeline.origin : 0);
            const distM = replayDistance(r, Math.max(0, effectiveTime)) ?? 0;
            const coord = replayCoordinateAt(courseIndex, distM);
            if (!map.current.isZooming()) {
              if (cameraMode === "follow") {
                map.current.jumpTo({
                  center: coord,
                  pitch: 0,
                  bearing: 0,
                });
              } else if (cameraMode === "chase3d") {
                map.current.jumpTo({
                  center: coord,
                  pitch: 58,
                  bearing: computeCourseBearing(courseIndex, distM),
                });
              }
              if (focusDotRef.current && focusCoordRef.current) {
                const px = map.current.project(focusCoordRef.current);
                focusDotRef.current.style.transform = `translate3d(${px.x}px, ${px.y}px, 0)`;
              }
              for (const [idStr, c] of Object.entries(pinnedCoordsRef.current)) {
                const el = pinnedDotRefs.current[Number(idStr)];
                if (el) {
                  const px = map.current.project(c);
                  el.style.transform = `translate3d(${px.x}px, ${px.y}px, 0)`;
                }
              }
              if (trailPathRef.current && trailCoordsRef.current.length > 0) {
                let d = "";
                for (let i = 0; i < trailCoordsRef.current.length; i++) {
                  const p = map.current.project(trailCoordsRef.current[i]);
                  d += `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                }
                trailPathRef.current.setAttribute("d", d);
              }
              reprojectActivePulses(map.current);
            }
          }
        }
      }

      if (nextTime >= scrubberBounds.maxMs) {
        setTime(nextTime);
        setRankTime(nextTime);
        setPlaying(false);
        return;
      }

      if (replayMode === "duel" && now - lastDuelSync >= 32) {
        lastDuelSync = now;
        setTime(nextTime);
      }
      if (now - lastRankSync >= 250) {
        lastRankSync = now;
        setRankTime(nextTime);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, reduced, speed, data, courseIndex, field, runners, overtakes, overtaken, timeline.duration, timeline.origin, scrubberBounds.minMs, scrubberBounds.maxMs, replayWallTimeZone, ready, cameraMode, cameraTargetId, replayMode]);

  // Let any in-flight overtake pulses finish their independent 1500ms timers even while paused
  useEffect(() => {
    if (playing || !ready) return;
    let rafId = 0;
    const step = () => {
      if (activePulsesRef.current.length === 0) return;
      const nowPerf = performance.now();
      const inst = map.current;
      const pulses = activePulsesRef.current;
      for (let i = pulses.length - 1; i >= 0; i--) {
        const pulse = pulses[i];
        const elapsed = nowPerf - pulse.startedAt;
        if (elapsed >= OVERTAKE_PULSE_DURATION_MS) {
          pulse.el.remove();
          pulses.splice(i, 1);
          continue;
        }
        const progress = Math.max(0, Math.min(1, elapsed / OVERTAKE_PULSE_DURATION_MS));
        applyPulseVisuals(pulse, progress, inst ? inst.getZoom() : 11.5);
        if (inst && pulse.coord) {
          const px = inst.project(pulse.coord);
          pulse.el.style.transform = `translate3d(${px.x}px, ${px.y}px, 0)`;
        }
      }
      if (pulses.length > 0) {
        rafId = requestAnimationFrame(step);
      }
    };
    if (activePulsesRef.current.length > 0) {
      rafId = requestAnimationFrame(step);
    }
    return () => cancelAnimationFrame(rafId);
  }, [playing, ready, time]);

  useEffect(() => {
    if (!course || !container.current || !webEnv.mapboxAccessToken) return;
    setReady(false);
    setMapError("");
    let instance: mapboxgl.Map;
    try {
      instance = new mapboxgl.Map({
        container: container.current,
        accessToken: webEnv.mapboxAccessToken,
        style: "mapbox://styles/mapbox/standard",
        projection: "mercator",
        center: course.points[0].slice(0, 2) as [number, number],
        zoom: 11.5,
        ...mapboxAttributionOptions,
        logoPosition: "bottom-left",
      });
    } catch {
      setMapError("This browser could not start the map.");
      return;
    }
    map.current = instance;
    addMapboxAttribution(instance);
    let styleLoaded = false;
    instance.on("error", event => {
      const err = (event as { error?: { name?: string; status?: number; message?: string } })?.error;
      if (err?.name === "AbortError" || (err?.message && /abort/i.test(err.message))) return;
      const isAuthFailure = err?.status === 401 || err?.status === 403;
      if (styleLoaded && !isAuthFailure) return;
      setMapError("Some map data could not load. Check your connection and Mapbox access.");
      setPlaying(false);
    });
    instance.on("idle", () => setMapError(""));
    instance.on("load", () => {
      styleLoaded = true;
      setMapError("");
      try {
        instance.setConfigProperty("basemap", "lightPreset", "day");
        instance.setConfigProperty("basemap", "showPointOfInterestLabels", false);
        instance.setConfigProperty("basemap", "showTransitLabels", false);
      } catch {
        // Older Mapbox style payloads may omit optional Standard config properties.
      }
      const coords = course.points.map(p => p.slice(0, 2) as [number, number]);
      instance.addSource("course", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: coords },
        },
      });
      instance.addLayer({
        id: "course-casing",
        type: "line",
        source: "course",
        slot: "middle",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#cbd5dc",
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 4, 15, 7],
          "line-opacity": 0.45,
        },
      });
      instance.addLayer({
        id: "course",
        type: "line",
        source: "course",
        slot: "middle",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#637482",
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.75, 15, 3],
          "line-opacity": 0.55,
        },
      });
      const fieldLayer = new FieldWebGLLayer();
      fieldLayer.setDarkMode(mapTheme === "dark");
      fieldLayerRef.current = fieldLayer;
      instance.addLayer(fieldLayer);
      instance.addSource("runners", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      instance.addSource("pinned-trail", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      instance.addLayer({
        id: "pinned-trail",
        type: "line",
        source: "pinned-trail",
        slot: "top",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#FFB800", "line-width": 4.5, "line-opacity": 1, "line-emissive-strength": 1 },
      });
      instance.addLayer({
        id: "runners",
        type: "circle",
        source: "runners",
        slot: "top",
        paint: { "circle-emissive-strength": 1 },
      });
      applyRunnerLayerPaint(instance, pinnedIds, cameraTargetId, replayMode === "duel" ? (peerId ?? -1) : -1);
      const bounds = new mapboxgl.LngLatBounds();
      for (const point of course.points) bounds.extend([point[0], point[1]]);
      instance.fitBounds(bounds, { padding: 56, duration: 0 });
      try {
        instance.setConfigProperty("basemap", "lightPreset", mapTheme === "dark" ? "night" : "day");
      } catch {
        // ignore if basemap preset is unavailable
      }
      setReady(true);
    });
    instance.on("click", event => {
      const hit = instance.queryRenderedFeatures(event.point, { layers: ["runners"] });
      const hitId = Number(hit[0]?.properties?.id);
      if (Number.isSafeInteger(hitId)) {
        togglePinRunnerRef.current(hitId);
        return;
      }
      const { courseIndex: idx, field: f } = pickContextRef.current;
      if (!idx || f.count === 0) return;
      evaluateFieldDistances(f, timeRef.current, fieldDistancesRef.current);
      const picked = pickNearestRunnerId(
        idx,
        f,
        fieldDistancesRef.current,
        event.lngLat.lng,
        event.lngLat.lat,
        instance.getZoom(),
        14,
      );
      if (picked !== null) togglePinRunnerRef.current(picked);
    });

    instance.on("move", () => {
      if (focusDotRef.current && focusCoordRef.current) {
        const px = instance.project(focusCoordRef.current);
        focusDotRef.current.style.transform = `translate3d(${px.x}px, ${px.y}px, 0)`;
      }
      for (const [idStr, c] of Object.entries(pinnedCoordsRef.current)) {
        const el = pinnedDotRefs.current[Number(idStr)];
        if (el) {
          const px = instance.project(c);
          el.style.transform = `translate3d(${px.x}px, ${px.y}px, 0)`;
        }
      }
      if (trailPathRef.current && trailCoordsRef.current.length > 0) {
        let d = "";
        let penDown = false;
        for (let i = 0; i < trailCoordsRef.current.length; i++) {
          const p = instance.project(trailCoordsRef.current[i]);
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > 12000 || Math.abs(p.y) > 12000) {
            penDown = false;
            continue;
          }
          d += `${penDown ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          penDown = true;
        }
        trailPathRef.current.setAttribute("d", d);
      }
      reprojectActivePulses(instance);
    });

    const visObserver = new IntersectionObserver(entries => {
      if (!entries[0]?.isIntersecting) setPlaying(false);
    });
    visObserver.observe(container.current);

    const resizeObserver = new ResizeObserver(() => {
      instance.resize();
    });
    resizeObserver.observe(container.current);

    return () => {
      visObserver.disconnect();
      resizeObserver.disconnect();
      clearActivePulses();
      fieldLayerRef.current = null;
      instance.remove();
      map.current = null;
    };
  }, [course, mapAttempt]);

  useEffect(() => {
    if (ready && !playing) {
      pushMapFrameRef.current(time);
    }
  }, [ready, time, playing, cameraMode, highlightedRunners, field, courseIndex]);

  const { rankDistances, leaderDistM } = useMemo(() => {
    const out = new Float32Array(field.count);
    const maxDist = evaluateFieldDistances(field, rankTime, out);
    return { rankDistances: out, leaderDistM: maxDist };
  }, [field, rankTime]);

  const entryForId = (id: number | null): RunnerWithDistance | null => {
    if (id === null) return null;
    const idx = field.idToIndex.get(id);
    if (idx === undefined) return null;
    const r = runners[idx];
    if (!r) return null;
    const raw = rankDistances[idx];
    const distM = raw >= 0 ? raw : 0;
    const effective = rankTime - field.startOffsetMs[idx];
    return { runner: r, distM, finished: effective >= field.finishMs[idx], finishMs: field.finishMs[idx] };
  };

  const pinnedEntries = useMemo(
    () => pinnedIds.map(id => entryForId(id)).filter((e): e is RunnerWithDistance => Boolean(e)),
    [pinnedIds, field, runners, rankDistances, rankTime],
  );

  const cameraTargetEntry = useMemo(
    () => entryForId(cameraTargetId),
    [cameraTargetId, field, runners, rankDistances, rankTime],
  );

  const duelPrimaryEntry = useMemo(
    () => entryForId(duelPrimaryId),
    [duelPrimaryId, field, runners, rankDistances, rankTime],
  );

  const peerEntry = useMemo(
    () => entryForId(peerId),
    [peerId, field, runners, rankDistances, rankTime],
  );

  useEffect(() => {
    if (!ready || !map.current) return;
    const highlightPinned =
      replayMode === "duel" ? (duelPrimaryId !== null ? [duelPrimaryId] : []) : pinnedIds;
    const activeFocus = replayMode === "duel" ? duelPrimaryId : cameraTargetId;
    const pId = replayMode === "duel" ? (peerId ?? -1) : -1;
    applyRunnerLayerPaint(map.current, highlightPinned, activeFocus, pId);
  }, [ready, pinnedIds, cameraTargetId, duelPrimaryId, peerId, replayMode]);

  // Keep the camera-focused athlete's live gold halo pulsing continuously when paused
  useEffect(() => {
    if (!ready || !map.current || cameraTargetId === null) {
      if (ready && map.current?.getLayer("runners-halo")) {
        map.current.setPaintProperty("runners-halo", "circle-radius", 0);
        map.current.setPaintProperty("runners-halo", "circle-opacity", 0);
      }
      return;
    }
    if (playing) return;
    let rafId = 0;
    const tick = () => {
      const inst = map.current;
      if (inst && inst.getLayer("runners-halo")) {
        const phase = (performance.now() % 1600) / 1600;
        inst.setPaintProperty("runners-halo", "circle-radius", [
          "case",
          ["==", ["get", "id"], cameraTargetId],
          6 + phase * 16,
          0,
        ]);
        inst.setPaintProperty("runners-halo", "circle-opacity", [
          "case",
          ["==", ["get", "id"], cameraTargetId],
          0.55 * (1 - phase),
          0,
        ]);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ready, cameraTargetId, playing]);

  useEffect(() => {
    if (!ready || !map.current || !courseIndex || playing || cameraMode === "field" || !cameraTargetEntry) return;
    const coord = replayCoordinateAt(courseIndex, cameraTargetEntry.distM);
    if (cameraMode === "follow") {
      map.current.easeTo({
        center: coord,
        pitch: 0,
        bearing: 0,
        duration: 450,
      });
    } else if (cameraMode === "chase3d") {
      map.current.easeTo({
        center: coord,
        pitch: 58,
        bearing: computeCourseBearing(courseIndex, cameraTargetEntry.distM),
        duration: 500,
      });
    }
  }, [ready, courseIndex, cameraMode, cameraTargetEntry?.distM, cameraTargetEntry?.runner.id, playing]);

  function cycleCameraMode() {
    if (!ready || !map.current || !data) return;
    if (cameraMode === "field") {
      if (cameraTargetId === null) {
        const topSlice = selectFieldRankSlice(field, rankDistances, "field", 0, 1);
        const topId = topSlice.indices.length > 0 ? field.ids[topSlice.indices[0]] : null;
        const firstTarget = pinnedIds[0] ?? topId;
        if (firstTarget !== null) {
          setCameraTargetId(firstTarget);
          if (!pinnedIds.includes(firstTarget)) setPinnedIds(prev => [...prev, firstTarget]);
        }
      }
      setCameraMode("follow");
    } else if (cameraMode === "follow") {
      setCameraMode("chase3d");
    } else {
      setCameraMode("field");
      const bounds = new mapboxgl.LngLatBounds();
      for (const point of data.course.points) bounds.extend([point[0], point[1]]);
      map.current.fitBounds(bounds, { padding: 56, pitch: 0, bearing: 0, duration: 650 });
    }
  }

  const rankSliceResult = useMemo(() => {
    if (replayMode === "duel") return { total: field.count, indices: [] as number[] };
    return selectFieldRankSlice(field, rankDistances, replayMode, page * pageSize, pageSize, runnerSearch);
  }, [replayMode, field, rankDistances, page, pageSize, runnerSearch]);

  const totalRunners = rankSliceResult.total;
  const totalPages = Math.max(1, Math.ceil(totalRunners / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const pageSlice = useMemo<RunnerWithDistance[]>(() => {
    const slice =
      safePage === page
        ? rankSliceResult.indices
        : selectFieldRankSlice(
            field,
            rankDistances,
            replayMode === "finish" ? "finish" : "field",
            safePage * pageSize,
            pageSize,
            runnerSearch,
          ).indices;
    return slice.map(idx => {
      const raw = rankDistances[idx];
      const distM = raw >= 0 ? raw : 0;
      const effective = rankTime - field.startOffsetMs[idx];
      return {
        runner: runners[idx],
        distM,
        finished: effective >= field.finishMs[idx],
        finishMs: field.finishMs[idx],
      };
    });
  }, [safePage, page, rankSliceResult.indices, field, rankDistances, replayMode, pageSize, runnerSearch, runners, rankTime]);

  const visibleRaceEditions = useMemo(
    () => (isRunningSport ? allRaceEditions.filter(ed => ed.distance_slug === storedDistance) : []),
    [isRunningSport, allRaceEditions, storedDistance],
  );

  const fastestFinishMs = field.fastestFinishMs;

  const duelSeries = useMemo(() => {
    if (!duelPrimaryEntry || !peerEntry || timeline.duration <= 0) return null;
    const N = 88;
    const gapsM = Array.from({ length: N }, (_, idx) => {
      const t = (timeline.duration * idx) / (N - 1);
      return (replayDistance(duelPrimaryEntry.runner, t) ?? 0) - (replayDistance(peerEntry.runner, t) ?? 0);
    });
    const peak = Math.max(50, ...gapsM.map(Math.abs)) * 1.12;
    return { N, gapsM, peak };
  }, [duelPrimaryEntry?.runner, peerEntry?.runner, timeline.duration]);

  const source = data ? raceSourceUrl(data.course.sourceUrl) : null;

  return (
    <div className="ovt-replay-studio" data-replay-theme={mapTheme}>
      <div className="ovt-replay-filter-card">
        <SportFilterBar
          sport={sport}
          onSportChange={nextSport => {
            if (nextSport === sport) return;
            const targetObj = SPORTS.find(s => s.id === nextSport) ?? SPORTS[0];
            setSport(nextSport);
            setSportFormat(nextSport === "running" ? distanceSlug : targetObj.formats[0].value);
          }}
          format={isRunningSport ? distanceSlug : sportFormat}
          onFormatChange={nextVal => {
            if (isRunningSport) {
              if (nextVal === distanceSlug) return;
              setDistanceSlug(nextVal);
              setSportFormat(nextVal);
              const nextStored = RACE_DISTANCES.find(d => d.slug === nextVal)?.stored;
              const keepsCurrentEdition =
                editionId !== null && allRaceEditions.some(ed => ed.edition_id === editionId && ed.distance_slug === nextStored);
              const nextEd = keepsCurrentEdition ? editionId : null;
              setEditionId(nextEd);
              setIds(null);
              setPage(0);
              emitReplayScope(nextEd, nextVal, category, null);
            } else {
              setSportFormat(nextVal);
            }
          }}
          sex={category}
          onSexChange={nextSex => {
            setCategory(nextSex);
            setPage(0);
            emitReplayScope(editionId, distanceSlug, nextSex, ids);
          }}
          extraRow2={
            isRunningSport ? (
              <label className="ovt-filter-chip subtle" style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={includeWheelchair}
                  aria-label="Include wheelchair division"
                  onChange={() => {
                    setIncludeWheelchair(v => !v);
                    setPage(0);
                  }}
                />
                Include wheelchair
              </label>
            ) : undefined
          }
        />
      </div>

      {!isRunningSport ? (
        <div className="race-empty">
          <AppHeading level={2} role="heading">No published {activeSportObj.label} replays yet</AppHeading>
          <p>Select Running to watch published marathon, half marathon, 10K, and 5K course replays.</p>
        </div>
      ) : (
        <>
          <section className="ovt-replay-races" aria-label="Choose a race edition to replay">
            <div className="ovt-mini-title">
              <div className="ovt-mini-title-lead">
                <AppHeading level={2} role="heading">Choose a race</AppHeading>
                <RequestRaceCta surface="replay" />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                <label className="ovt-inline-check">
                  <input
                    type="checkbox"
                    checked={hideIneligible}
                    onChange={e => setHideIneligible(e.target.checked)}
                  />
                  <span>Hide ineligible races</span>
                </label>
                <button
                  type="button"
                  className="ovt-btn quiet"
                  onClick={() => {
                    setPickerSearch("");
                    setPickerOpen(true);
                  }}
                >
                  View all races ↗
                </button>
              </div>
            </div>
            <div className="ovt-replay-race-shelf">
              {(visibleRaceEditions.length > 0 ? visibleRaceEditions : allRaceEditions)
                .filter(ed => {
                  if (!hideIneligible || coursePreviews === null) return true;
                  const pts = coursePreviews[`${ed.edition_id}:${ed.distance_slug}`];
                  return Boolean(pts && pts.length >= 2);
                })
                .map(ed => {
                  const isActive = ed.edition_id === editionId && ed.distance_slug === storedDistance;
                  const distLabel = RACE_DISTANCES.find(d => d.stored === ed.distance_slug)?.label ?? ed.distance_slug;
                  const coursePts = coursePreviews ? (coursePreviews[`${ed.edition_id}:${ed.distance_slug}`] ?? null) : null;
                  const hasReplayMap = coursePreviews === null ? true : Boolean(coursePts && coursePts.length >= 2);
                  return (
                    <article
                      key={`${ed.edition_id}:${ed.distance_slug}`}
                      className={`ovt-replay-race-card ${isActive ? "active" : ""} ${!hasReplayMap ? "is-ineligible" : ""}`}
                      aria-disabled={!hasReplayMap}
                      onClick={() => {
                        if (hasReplayMap) selectRaceEdition(ed.edition_id, ed.distance_slug);
                      }}
                    >
                      <RaceRouteArt eventName={ed.event_name} year={ed.edition_year} coursePoints={coursePts} />
                      <div className="ovt-replay-race-card-foot">
                        <div>
                          <strong>{formatEditionDisplay(ed.event_name, ed.edition_year)}</strong>
                          <small>{distLabel}</small>
                        </div>
                        <button
                          type="button"
                          className={`ovt-btn ${isActive ? "gold" : ""}`}
                          disabled={!hasReplayMap}
                          onClick={e => {
                            e.stopPropagation();
                            if (hasReplayMap) selectRaceEdition(ed.edition_id, ed.distance_slug);
                          }}
                        >
                          {!hasReplayMap ? (
                            "No GPS map"
                          ) : isActive ? (
                            "● Watching"
                          ) : (
                            <>
                              <svg width={12} height={12} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d={APP_ICON_PATHS.play} />
                              </svg>
                              Watch
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
            </div>
          </section>

          {editionId === null ? (
            <div className="race-empty ovt-replay-empty" role="status">
              <AppHeading level={2} role="heading">Select a race above to start the replay</AppHeading>
              <p>Choose any race edition with a GPS course map to watch the field unfold.</p>
            </div>
          ) : (
          <div className={`ovt-replay-workspace ${mapExpanded ? "is-expanded" : ""}`}>
          <section className="ovt-replay-shell" aria-label="Course map and playback controls">
            <div className="ovt-replay-head">
              <div className="title">
                <strong>
                  {activeRaceMeta ? formatEditionDisplay(activeRaceMeta.event_name, activeRaceMeta.edition_year) : `Edition #${editionId}`} · {distanceObj.label}
                </strong>
                {runners.length > 0 && (
                  <span
                    className={`ovt-replay-calc-badge ${hasCheckpointSplits ? "is-splits" : "is-pace"}`}
                    title={
                      hasCheckpointSplits
                        ? "Positions interpolated between recorded checkpoint split times"
                        : "Positions estimated using constant average pace from finishing times"
                    }
                  >
                    {hasCheckpointSplits ? "Split times" : "Average pace"}
                  </span>
                )}
              </div>
              <div className="ovt-replay-head-controls">
                <SegmentedToggle
                  variant="dark"
                  ariaLabel="Map theme"
                  value={mapTheme}
                  options={[
                    { value: "light", label: "Light" },
                    { value: "dark", label: "Dark" },
                  ]}
                  onChange={t => {
                    setMapTheme(t);
                    fieldLayerRef.current?.setDarkMode(t === "dark");
                    try {
                      map.current?.setConfigProperty("basemap", "lightPreset", t === "dark" ? "night" : "day");
                    } catch {
                      // ignore if basemap preset is unavailable
                    }
                  }}
                />
                <SegmentedToggle
                  variant="dark"
                  className="ovt-cam-seg-wrap"
                  ariaLabel="Camera mode"
                  value={cameraMode}
                  options={[
                    { value: "field", label: "Stationary" },
                    { value: "follow", label: "Follow Athlete", muted: cameraTargetId === null && pinnedIds.length === 0 },
                    { value: "chase3d", label: "POV", muted: cameraTargetId === null && pinnedIds.length === 0 },
                  ]}
                  onMutedInteract={() => setCamHintOpen(true)}
                  onMouseLeave={() => setCamHintOpen(false)}
                  onChange={m => {
                    if (m !== "field" && cameraTargetId === null && pinnedIds.length > 0) {
                      setCameraTargetId(pinnedIds[0]);
                    }
                    setCameraMode(m);
                  }}
                >
                  {camHintOpen && (
                    <div className="ovt-cam-hint" role="tooltip">
                      Please pin an athlete to select this view
                    </div>
                  )}
                </SegmentedToggle>
                <SegmentedToggle
                  variant="dark"
                  ariaLabel="Start clock alignment"
                  value={wall && timeline.wallAvailable ? "wall" : "chip"}
                  options={[
                    {
                      value: "wall",
                      label: "Time of day",
                      disabled: !timeline.wallAvailable,
                      title: timeline.wallAvailable
                        ? "Replay actual time-of-day wave starts"
                        : "Time-of-day wave start times are not available for this edition",
                    },
                    { value: "chip", label: "Chip time", title: "All athletes start together at 0:00 chip time" },
                  ]}
                  onChange={v => {
                    const nextWall = v === "wall";
                    const effectiveWall = wall && timeline.wallAvailable;
                    if (nextWall === effectiveWall) return;
                    if (nextWall && !timeline.wallAvailable) return;
                    setWall(nextWall);
                    timeRef.current = 0;
                    setTime(0);
                    setRankTime(0);
                    setPlaying(false);
                  }}
                />
              </div>
            </div>

        <div className="ovt-replay-map-col">
        <div className={`ovt-replay-map-stage ${mapExpanded ? "is-expanded" : ""}`}>
          {data && (
            <>
              <div className="ovt-map-top-actions">
                <button
                  type="button"
                  className={`ovt-camera-toggle ${mapExpanded ? "active" : ""}`}
                  onClick={() => setMapExpanded(v => !v)}
                  aria-pressed={mapExpanded}
                  title={mapExpanded ? "Restore default map height" : "Expand map window"}
                >
                  {mapExpanded ? "⤡ Compact map" : "⤢ Expand map"}
                </button>
              </div>
              <div className="ovt-map-hud-stack">
                <div className="ovt-map-head">
                  <span>{timeline.origin !== null ? "Time of day" : "Chip time"}</span>
                  <strong ref={hudClockRef}>
                    {timeline.origin !== null
                      ? formatRaceReplayWallClock(timeline.origin + time, replayWallTimeZone)
                      : raceClock(time)}
                  </strong>
                  <span>
                    {cameraTargetEntry
                      ? `${(cameraTargetEntry.distM / 1000).toFixed(2)} / ${(totalMeters / 1000).toFixed(1)} km · ${cameraTargetEntry.runner.name}`
                      : `${runners.length} athletes`}
                  </span>
                </div>
                {activeOvertakeRunner && !overtakeHudDismissed && (
                  <>
                    <div className="ovt-overtake-hud" role="region" aria-label="Overtake Counter">
                      <div className="ovt-overtake-hud-top">
                        <span>Overtake Counter</span>
                        <button
                          type="button"
                          className="ovt-overtake-hud-close"
                          aria-label="Dismiss overtake counter"
                          title="Dismiss overtake counter"
                          onClick={() => setOvertakeHudDismissed(true)}
                        >
                          ×
                        </button>
                      </div>
                      <div className="ovt-overtake-hud-value">
                        <strong ref={overtakeCountRef}>
                          {countOvertakesAt(overtakes, time).toLocaleString()}
                        </strong>
                      </div>
                      <div className="ovt-overtake-hud-checks">
                        <label className="ovt-pinned-overtakes-check">
                          <input
                            type="checkbox"
                            checked={showOvertakes}
                            onChange={e => setShowOvertakes(e.target.checked)}
                          />
                          <span>Show on map</span>
                        </label>
                        <label className="ovt-pinned-overtakes-check">
                          <input
                            type="checkbox"
                            checked={cropToRaceTime}
                            onChange={e => setCropToRaceTime(e.target.checked)}
                          />
                          <span>Crop to race time</span>
                        </label>
                        <label className="ovt-pinned-overtakes-check">
                          <input
                            type="checkbox"
                            checked={showOvertakenCounter}
                            onChange={e => {
                              const next = e.target.checked;
                              setShowOvertakenCounter(next);
                              if (next) setShowOvertakenOnMap(true);
                            }}
                          />
                          <span>Overtaken counter</span>
                        </label>
                      </div>
                    </div>
                    {showOvertakenCounter && (
                      <div className="ovt-overtake-hud is-overtaken" role="region" aria-label="Overtaken Counter">
                        <div className="ovt-overtake-hud-top">
                          <span>Overtaken Counter</span>
                          <button
                            type="button"
                            className="ovt-overtake-hud-close"
                            aria-label="Hide overtaken counter"
                            title="Hide overtaken counter"
                            onClick={() => setShowOvertakenCounter(false)}
                          >
                            ×
                          </button>
                        </div>
                        <div className="ovt-overtake-hud-value">
                          <strong ref={overtakenCountRef}>
                            {countOvertakesAt(overtaken, time).toLocaleString()}
                          </strong>
                        </div>
                        <div className="ovt-overtake-hud-checks">
                          <label className="ovt-pinned-overtakes-check">
                            <input
                              type="checkbox"
                              checked={showOvertakenOnMap}
                              onChange={e => setShowOvertakenOnMap(e.target.checked)}
                            />
                            <span>Show on map</span>
                          </label>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Pinned Athlete Overlay Cards — click any card to focus the camera on that athlete */}
              {pinnedEntries.length > 0 && (
                <div className="ovt-pinned-cards" aria-label="Pinned athletes">
                  {pinnedEntries.map(entry => {
                    const isCameraTarget = entry.runner.id === cameraTargetId;
                    return (
                      <div
                        key={entry.runner.id}
                        role="button"
                        tabIndex={0}
                        className={`ovt-pinned-card ${isCameraTarget ? "is-focused" : ""}`}
                        onClick={() => {
                          setCameraTargetId(entry.runner.id);
                          setExpandedOvertakeId(entry.runner.id);
                          if (cameraMode === "field") setCameraMode("follow");
                        }}
                        onKeyDown={e => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setCameraTargetId(entry.runner.id);
                            setExpandedOvertakeId(entry.runner.id);
                            if (cameraMode === "field") setCameraMode("follow");
                          }
                        }}
                        title="Click to focus camera on this pinned athlete"
                      >
                        <div className="ovt-pinned-card-top">
                          <strong>{entry.runner.name}</strong>
                          <button
                            type="button"
                            className="ovt-pinned-card-close"
                            aria-label={`Unpin ${entry.runner.name}`}
                            onClick={e => {
                              e.stopPropagation();
                              togglePinRunner(entry.runner.id);
                            }}
                          >
                            ×
                          </button>
                        </div>
                        <small>
                          {entry.finished
                            ? `Finished · ${raceClock(entry.finishMs)}`
                            : `${(entry.distM / 1000).toFixed(2)} km`}
                          {isCameraTarget && cameraMode !== "field" ? " · ◎ Camera" : ""}
                        </small>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="ovt-map-legend">
                <span className="ovt-legend-dot" style={{ background: "#FFB800", border: "1.5px solid #fff" }} /> Pinned
                {replayMode === "duel" && (
                  <>
                    <span className="ovt-legend-dot" style={{ background: "#24765c", border: "1.5px solid #fff" }} /> Challenger
                  </>
                )}
                <span className="ovt-legend-dot" style={{ background: "rgba(28, 53, 71, 0.55)" }} /> Field
              </div>
            </>
          )}

          {busy && (
            <div className="ovt-map-status" role="status">
              <p>Loading {progress.toLocaleString()} timing profiles…</p>
              <button
                type="button"
                className="ovt-btn"
                onClick={() => {
                  abort.current?.abort();
                  setBusy(false);
                  setError("Replay loading cancelled.");
                }}
              >
                Cancel
              </button>
            </div>
          )}

          {error && !busy && (
            <div className="ovt-map-status" role="alert">
              <p>{error}</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                <button type="button" className="ovt-btn" onClick={() => setAttempt(n => n + 1)}>
                  Retry
                </button>
              </div>
            </div>
          )}

          {!webEnv.mapboxAccessToken ? (
            <div className="ovt-map-status" role="alert">
              Map access is not configured.
            </div>
          ) : (
            <>
              <div
                ref={container}
                className="ovt-replay-mapbox-canvas"
                aria-label="Estimated race positions along the reviewed course"
              />
              <svg className="ovt-trail-svg" aria-hidden="true">
                <path ref={trailPathRef} fill="none" stroke="#FFB800" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {highlightedRunners
                .filter(hr => hr.id !== cameraTargetId)
                .map(hr => (
                  <div
                    key={hr.id}
                    ref={el => {
                      pinnedDotRefs.current[hr.id] = el;
                    }}
                    className="ovt-pinned-dot-wrap"
                    aria-hidden="true"
                  >
                    <span className="ovt-pinned-dot-core" />
                  </div>
                ))}
              <div ref={focusDotRef} className="ovt-focus-dot-wrap" aria-hidden="true">
                <span className="ovt-focus-dot-halo" />
                <span className="ovt-focus-dot-core" />
              </div>
              <div ref={overtakeLayerRef} className="ovt-overtake-layer" aria-hidden="true" />
            </>
          )}

          {mapError && (
            <div className="ovt-map-status" role="alert">
              <p>{mapError}</p>
              <button type="button" className="ovt-btn" onClick={() => setMapAttempt(n => n + 1)}>
                Retry map
              </button>
            </div>
          )}
        </div>

        <div className="ovt-replay-controls">
          <div className="ovt-progressrow">
            <button
              type="button"
              className="ovt-replay-play"
              disabled={reduced || !runners.length}
              aria-label={playing ? "Pause race replay" : "Play race replay"}
              onClick={() => {
                if (timeRef.current >= scrubberBounds.maxMs || timeRef.current < scrubberBounds.minMs) {
                  seekToTime(scrubberBounds.minMs);
                }
                setPlaying(v => !v);
              }}
            >
              <svg width={16} height={16} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d={APP_ICON_PATHS[playing ? "pause" : "play"]} />
              </svg>
            </button>
            <span ref={scrubberClockRef} className="time">{raceClock(Math.max(0, time - scrubberBounds.minMs))}</span>
            <div className="replay-timeline-track">
              <input
                ref={scrubberInputRef}
                key={`${scopeKey}|${wall ? "w" : "c"}|${scrubberBounds.minMs}|${scrubberBounds.maxMs}`}
                type="range"
                className="ovt-thin-scrubber"
                min={scrubberBounds.minMs}
                max={scrubberBounds.maxMs}
                step="any"
                defaultValue={Math.max(scrubberBounds.minMs, Math.min(scrubberBounds.maxMs, time))}
                aria-label={
                  scrubberBounds.cropped && activeOvertakeRunner
                    ? `${activeOvertakeRunner.name} race time`
                    : "Replay elapsed race time"
                }
                onChange={e => {
                  seekToTime(Number(e.target.value), true);
                }}
              />
              {((athleteSpan && !scrubberBounds.cropped) ||
                (showOvertakes && overtakes.length > 0) ||
                (showOvertakenCounter && showOvertakenOnMap && overtaken.length > 0)) && (
                <div className="replay-moment-ticks">
                  {athleteSpan && !scrubberBounds.cropped && activeOvertakeRunner && (
                    <>
                      <button
                        type="button"
                        className="ovt-scrubber-bound is-start"
                        title={`${activeOvertakeRunner.name} start · ${
                          timeline.origin !== null
                            ? formatRaceReplayWallClock(timeline.origin + athleteSpan.startMs, replayWallTimeZone)
                            : raceClock(athleteSpan.startMs)
                        }`}
                        aria-label={`Jump to ${activeOvertakeRunner.name} start`}
                        style={{ left: `${athleteSpan.startPct}%` }}
                        onClick={() => seekToTime(athleteSpan.startMs)}
                      >
                        <span className="ovt-scrubber-bound-tag">Start</span>
                      </button>
                      <button
                        type="button"
                        className="ovt-scrubber-bound is-end"
                        title={`${activeOvertakeRunner.name} finish · ${
                          timeline.origin !== null
                            ? formatRaceReplayWallClock(timeline.origin + athleteSpan.endMs, replayWallTimeZone)
                            : raceClock(athleteSpan.endMs)
                        }`}
                        aria-label={`Jump to ${activeOvertakeRunner.name} finish`}
                        style={{ left: `${athleteSpan.endPct}%` }}
                        onClick={() => seekToTime(athleteSpan.endMs)}
                      >
                        <span className="ovt-scrubber-bound-tag">End</span>
                      </button>
                    </>
                  )}
                  {showOvertakes &&
                    overtakes.length > 0 &&
                    overtakes
                      .filter(ev => ev.timeMs >= scrubberBounds.minMs && ev.timeMs <= scrubberBounds.maxMs)
                      .filter((_, i) => i % Math.max(1, Math.ceil(overtakes.length / 90)) === 0)
                      .map((event, index) => {
                        const relLabel = raceClock(Math.max(0, event.timeMs - scrubberBounds.minMs));
                        return (
                          <button
                            key={`ov-${index}`}
                            type="button"
                            className="ovt-scrubber-dot"
                            title={`Overtake ${event.otherName} at ${relLabel}`}
                            aria-label={`Jump to overtake ${event.otherName} at ${relLabel}`}
                            style={{ left: `${(100 * (event.timeMs - scrubberBounds.minMs)) / scrubberBounds.spanMs}%` }}
                            onClick={() => jumpToPass(event.timeMs)}
                          />
                        );
                      })}
                  {showOvertakenCounter &&
                    showOvertakenOnMap &&
                    overtaken.length > 0 &&
                    overtaken
                      .filter(ev => ev.timeMs >= scrubberBounds.minMs && ev.timeMs <= scrubberBounds.maxMs)
                      .filter((_, i) => i % Math.max(1, Math.ceil(overtaken.length / 90)) === 0)
                      .map((event, index) => {
                        const relLabel = raceClock(Math.max(0, event.timeMs - scrubberBounds.minMs));
                        return (
                          <button
                            key={`ot-${index}`}
                            type="button"
                            className="ovt-scrubber-dot is-overtaken"
                            title={`Overtaken by ${event.otherName} at ${relLabel}`}
                            aria-label={`Jump to overtaken by ${event.otherName} at ${relLabel}`}
                            style={{ left: `${(100 * (event.timeMs - scrubberBounds.minMs)) / scrubberBounds.spanMs}%` }}
                            onClick={() => jumpToPass(event.timeMs)}
                          />
                        );
                      })}
                </div>
              )}
            </div>
            <span className="time">{raceClock(scrubberBounds.cropped ? scrubberBounds.spanMs : timeline.duration)}</span>
            <div className="ovt-speed-wrap">
              <button
                type="button"
                className="ovt-speed-btn"
                aria-haspopup="listbox"
                aria-expanded={speedMenuOpen}
                onClick={() => setSpeedMenuOpen(v => !v)}
              >
                {speed}× ▾
              </button>
              {speedMenuOpen && (
                <div className="ovt-speed-menu" role="listbox" aria-label="Playback speed">
                  {[1, 16, 64, 256, 1024].map(v => (
                    <button
                      key={v}
                      type="button"
                      role="option"
                      aria-selected={speed === v}
                      className={`ovt-speed-option ${speed === v ? "is-active" : ""}`}
                      onClick={() => {
                        setSpeed(v);
                        setSpeedMenuOpen(false);
                      }}
                    >
                      <span>{v}×</span>
                      {speed === v && <span>✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {ids !== null && (
              <button
                type="button"
                className="ovt-speed-btn"
                disabled={busy}
                onClick={() => {
                  setIds(null);
                  emitReplayScope(editionId, distanceSlug, category, null);
                }}
              >
                All runners
              </button>
            )}
          </div>
        </div>
        </div>
      </section>

      {data && runners.length > 0 && (
        <section
          className={`ovt-replay-panel ${mapExpanded ? "is-expanded-panel" : ""} ${mobileSheetOpen ? "is-sheet-open" : ""}`}
          aria-label="Replay standings and head-to-head comparison"
        >
          {mapExpanded && (
            <button
              type="button"
              className="ovt-sheet-handle-bar"
              aria-expanded={mobileSheetOpen}
              onClick={() => setMobileSheetOpen(v => !v)}
            >
              <span className="ovt-sheet-pill" aria-hidden="true" />
              <span className="ovt-sheet-handle-label">
                Results · {totalRunners.toLocaleString()} {mobileSheetOpen ? "▾" : "▴"}
              </span>
            </button>
          )}
          <div className="ovt-replay-panel-top">
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <strong>Results</strong>
              {pinnedIds.length > 0 && replayMode !== "duel" && (
                <button
                  type="button"
                  className="ovt-chip gold"
                  onClick={() => {
                    setPinnedIds([]);
                    setCameraTargetId(null);
                    setCameraMode("field");
                  }}
                  title="Clear all pinned athletes"
                >
                  📌 {pinnedIds.length} pinned <span>×</span>
                </button>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {replayMode !== "duel" && (
                <>
                  <input
                    type="search"
                    className="ovt-replay-search-input"
                    placeholder="Find runner or bib…"
                    aria-label="Search runners in replay"
                    value={runnerSearch}
                    onChange={e => {
                      setRunnerSearch(e.target.value);
                      setPage(0);
                    }}
                  />
                  <button
                    type="button"
                    className={`ovt-filter-chip subtle ${allSavedPinnedInReplay ? "active" : ""}`}
                    aria-pressed={allSavedPinnedInReplay}
                    title={allSavedPinnedInReplay ? "Unpin saved results" : "Pin your saved results in this race"}
                    onClick={toggleSavedAthletesPinned}
                  >
                    {allSavedPinnedInReplay ? "★ Saved pinned" : "☆ Saved results"}
                  </button>
                </>
              )}

              <SegmentedToggle
                ariaLabel="Replay leaderboard mode"
                value={replayMode}
                options={[
                  { value: "field", label: "Live order" },
                  { value: "finish", label: "Finish order" },
                  { value: "duel", label: "Head-to-head" },
                ]}
                onChange={mode => {
                  if (mode === "duel") {
                    if (duelPrimaryId === null && pinnedIds.length >= 1) setDuelPrimaryId(pinnedIds[0]);
                    if (peerId === null && pinnedIds.length >= 2) setPeerId(pinnedIds[1]);
                  } else {
                    setPage(0);
                  }
                  setReplayMode(mode);
                }}
              />
            </div>
          </div>

          <div className="ovt-replay-panel-scroll">
          {replayMode !== "duel" ? (
            <>
              <div className="ovt-tablebox" style={{ border: 0, borderRadius: 0 }}>
                <table className="ovt-replay-table">
                  <thead>
                    <tr>
                      <th>{replayMode === "finish" ? "Rank" : "Rank"}</th>
                      <th>Runner</th>
                      <th>At {raceClock(rankTime)}</th>
                      <th>Gap</th>
                      <th>Splits · elapsed</th>
                      <th>Selections</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageSlice.map((entry, idx) => {
                      const rank = safePage * pageSize + idx + 1;
                      const isPinned = pinnedIds.includes(entry.runner.id);
                      const isExpanded = expandedOvertakeId === entry.runner.id;
                      const gapM = Math.max(0, leaderDistM - entry.distM);
                      return (
                        <Fragment key={entry.runner.id}>
                          <tr
                            className={`${isPinned ? "active" : ""} ${isExpanded ? "is-expanded" : ""}`}
                            onClick={() => setExpandedOvertakeId(prev => (prev === entry.runner.id ? null : entry.runner.id))}
                            style={{ cursor: "pointer" }}
                          >
                            <td>
                              <b>{replayMode === "field" && rankTime === 0 ? "—" : `#${rank}`}</b>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="ovt-namebtn"
                                onClick={e => {
                                  e.stopPropagation();
                                  setExpandedOvertakeId(prev => (prev === entry.runner.id ? null : entry.runner.id));
                                }}
                              >
                                {entry.runner.name}
                              </button>
                            </td>
                          <td>
                            <b>
                              {entry.finished
                                ? `Finished · ${raceClock(entry.finishMs)}`
                                : `${(entry.distM / 1000).toFixed(2)} km`}
                            </b>
                          </td>
                          <td className="delta">
                            {rankTime === 0
                              ? "—"
                              : entry.finished
                                ? entry.finishMs === fastestFinishMs
                                  ? "Leader"
                                  : `+${raceClock(entry.finishMs - fastestFinishMs)}`
                                : gapM < 5
                                  ? "Leader"
                                  : `−${Math.round(gapM).toLocaleString()} m`}
                          </td>
                          <td>
                            <ProgressiveSplitSignature
                              runner={entry.runner}
                              distanceSlug={storedDistance}
                              currentDistM={entry.distM}
                              totalDistM={totalMeters}
                              active={rankTime > 0}
                            />
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                className={`ovt-btn ${isPinned ? "gold" : ""}`}
                                style={{ padding: "6px 12px" }}
                                onClick={() => togglePinRunner(entry.runner.id)}
                              >
                                {isPinned ? "✓ Pinned" : "Pin"}
                              </button>
                              <button
                                type="button"
                                className="ovt-btn"
                                style={{ padding: "6px 12px" }}
                                onClick={() => {
                                  if (duelPrimaryId === null) {
                                    setDuelPrimaryId(entry.runner.id);
                                  } else if (duelPrimaryId !== entry.runner.id) {
                                    setPeerId(entry.runner.id);
                                  }
                                  setReplayMode("duel");
                                }}
                              >
                                Duel
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="ovt-overtakes-row">
                            <td colSpan={6}>
                              <div className="ovt-overtakes-drawer">
                                <div className="ovt-overtakes-drawer-head">
                                  <span>
                                    <strong>{expandedOvertakes.length.toLocaleString()}</strong> overtakes total
                                  </span>
                                </div>
                                {expandedOvertakes.length > 0 ? (
                                  <div className="ovt-overtakes-carousel" aria-label="Estimated overtakes">
                                    {expandedOvertakes.map((ev, i) => (
                                      <button
                                        key={`${ev.otherId}-${i}-${ev.timeMs}`}
                                        type="button"
                                        className="ovt-overtakes-chip"
                                        onClick={() => jumpToPass(ev.timeMs)}
                                      >
                                        <strong>{raceClock(ev.timeMs)}</strong>
                                        <span>↗ {ev.otherName}</span>
                                        <small>({(ev.distanceM / 1000).toFixed(1)} km)</small>
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="rankings-note">No passing moments inferred from the loaded splits.</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="ovt-replay-pagination">
                <span className="ovt-hint">
                  {hasCheckpointSplits
                    ? "*Positions & gaps interpolated between recorded checkpoints (not live GPS)"
                    : "*Positions & gaps estimated from average pace (no intermediate split checkpoints)"}
                  {source && (
                    <>
                      {" · "}
                      <a href={source} target="_blank" rel="noreferrer">
                        Source ↗
                      </a>
                    </>
                  )}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <nav className="ovt-replay-pages" aria-label="Leaderboard pages">
                    <button
                      type="button"
                      disabled={safePage === 0}
                      onClick={() => setPage(p => Math.max(0, p - 1))}
                      aria-label="Previous page"
                    >
                      ‹
                    </button>
                    {visiblePageWindow(safePage, totalPages).map((item, idx) =>
                      item === "ellipsis" ? (
                        <span key={`el-${idx}`} className="ovt-hint" style={{ padding: "0 4px" }} aria-hidden="true">
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          className={item === safePage ? "active" : ""}
                          aria-current={item === safePage ? "page" : undefined}
                          onClick={() => setPage(item)}
                        >
                          {item + 1}
                        </button>
                      ),
                    )}
                    <button
                      type="button"
                      disabled={safePage >= totalPages - 1}
                      onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                      aria-label="Next page"
                    >
                      ›
                    </button>
                  </nav>

                  <form
                    className="race-jump"
                    style={{ marginTop: 0 }}
                    onSubmit={e => {
                      e.preventDefault();
                      const raw = Number(new FormData(e.currentTarget).get("page"));
                      if (Number.isFinite(raw)) {
                        setPage(Math.max(0, Math.min(totalPages - 1, Math.floor(raw) - 1)));
                      }
                    }}
                  >
                    <label>
                      Page{" "}
                      <input
                        type="number"
                        name="page"
                        min="1"
                        max={totalPages}
                        required
                        key={safePage + 1}
                        defaultValue={safePage + 1}
                      />
                    </label>
                    <button type="submit" className="ovt-btn" style={{ ...typographyStyle("caption"), padding: "5px 11px" }}>
                      Go
                    </button>
                  </form>
                </div>
              </div>
            </>
          ) : (
            <div className="ovt-duel">
              <div className="ovt-duel-people">
                <DuelAthleteCard
                  roleLabel="Focus"
                  roleColor="#C88A00"
                  entry={duelPrimaryEntry}
                  runners={runners}
                  excludeId={peerId}
                  onSelect={id => setDuelPrimaryId(id)}
                  onClear={() => setDuelPrimaryId(null)}
                />

                <span className="ovt-vs">VS</span>

                <DuelAthleteCard
                  roleLabel="Challenger"
                  roleColor="#637482"
                  entry={peerEntry}
                  runners={runners}
                  excludeId={duelPrimaryId}
                  onSelect={id => setPeerId(id)}
                  onClear={() => setPeerId(null)}
                />
              </div>

              {duelPrimaryEntry && peerEntry && duelSeries && (
                <>
                  <div className="ovt-duel-chart">
                    {(() => {
                      const Lx = 40;
                      const Rx = 1070;
                      const Ty = 24;
                      const By = 172;
                      const midY = 98;
                      const xAt = (i: number) => Lx + ((Rx - Lx) * i) / (duelSeries.N - 1);
                      const yAt = (v: number) => midY - (v / duelSeries.peak) * (By - Ty) * 0.45;
                      const pathD = duelSeries.gapsM
                        .map((v, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(2)} ${yAt(v).toFixed(2)}`)
                        .join(" ");
                      const cursorX =
                        Lx + ((Rx - Lx) * Math.max(0, Math.min(timeline.duration, time))) / Math.max(1, timeline.duration);
                      return (
                        <svg
                          viewBox="0 0 1120 215"
                          role="img"
                          aria-label="Estimated distance advantage over equal elapsed race time"
                        >
                          <path d={`M${Lx} ${midY}H${Rx}`} stroke="#d0dad7" strokeWidth="1.5" strokeDasharray="5 5" />
                          <path
                            d={pathD}
                            fill="none"
                            stroke="#FFB800"
                            strokeWidth="3.5"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                          <line
                            x1={cursorX}
                            x2={cursorX}
                            y1="17"
                            y2="184"
                            stroke="#142b3b"
                            strokeDasharray="4 4"
                            strokeWidth="1.8"
                          />
                          <g fill="#637482" className="ovt-svg-pill-label">
                            <text x={Lx} y="204">
                              Start
                            </text>
                            <text x={Rx} y="204" textAnchor="end">
                              Finish
                            </text>
                            <text x="52" y="14">
                              Estimated distance advantage · {duelPrimaryEntry.runner.name} vs {peerEntry.runner.name}
                            </text>
                          </g>
                        </svg>
                      );
                    })()}
                  </div>

                  {(() => {
                    const gapM = duelPrimaryEntry.distM - peerEntry.distM;
                    const aheadRunner = gapM >= 0 ? duelPrimaryEntry.runner : peerEntry.runner;
                    return (
                      <div className="ovt-duel-moment">
                        <strong>{Math.abs(Math.round(gapM)).toLocaleString()} m</strong>
                        <span>
                          {Math.abs(gapM) < 2 ? "Even at this moment" : `${aheadRunner.name} ahead`}
                        </span>
                        <span style={{ flex: 1 }} />
                        <button
                          type="button"
                          className="ovt-btn"
                          onClick={() => {
                            const f = duelPrimaryEntry.runner.id;
                            setDuelPrimaryId(peerEntry.runner.id);
                            setPeerId(f);
                          }}
                        >
                          ⇄ Swap
                        </button>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          )}
          </div>
        </section>
      )}
          </div>
          )}
        </>
      )}

      {pickerOpen && (
        <div className="ovt-scrim" onClick={e => e.target === e.currentTarget && setPickerOpen(false)}>
          <div className="ovt-modal" role="dialog" aria-modal="true" aria-label="Choose a race to replay">
            <div className="ovt-modal-head">
              <div>
                <span className="ovt-kicker">REPLAY STUDIO</span>
                <AppHeading level={2} role="heading">Choose a race to replay</AppHeading>
              </div>
              <button type="button" className="ovt-btn" onClick={() => setPickerOpen(false)}>
                ✕ Close
              </button>
            </div>
            <input
              className="ovt-modal-search"
              type="search"
              placeholder="Search race or year…"
              aria-label="Search race editions"
              value={pickerSearch}
              onChange={e => setPickerSearch(e.target.value)}
              autoFocus
            />
            <div className="ovt-race-list">
              {allRaceEditions
                .filter(e =>
                  `${e.event_name} ${e.edition_year} ${e.distance_slug}`
                    .toLowerCase()
                    .includes(pickerSearch.trim().toLowerCase()),
                )
                .filter(ed => {
                  if (!hideIneligible || coursePreviews === null) return true;
                  const pts = coursePreviews[`${ed.edition_id}:${ed.distance_slug}`];
                  return Boolean(pts && pts.length >= 2);
                })
                .map(ed => {
                  const isActive = ed.edition_id === editionId && ed.distance_slug === storedDistance;
                  const distLabel = RACE_DISTANCES.find(d => d.stored === ed.distance_slug)?.label ?? ed.distance_slug;
                  const pts = coursePreviews ? (coursePreviews[`${ed.edition_id}:${ed.distance_slug}`] ?? null) : null;
                  const hasReplayMap = coursePreviews === null ? true : Boolean(pts && pts.length >= 2);
                  return (
                    <div
                      key={`${ed.edition_id}:${ed.distance_slug}`}
                      className={`ovt-picker-row ${isActive ? "active" : ""}`}
                    >
                      <div>
                        <b>{formatEditionDisplay(ed.event_name, ed.edition_year)}</b>
                        <small>
                          {distLabel} · {ed.published_count.toLocaleString()} finishes
                        </small>
                      </div>
                      <div className="ovt-picker-actions">
                        <button
                          type="button"
                          className={`ovt-btn ${isActive ? "gold" : "primary"}`}
                          disabled={!hasReplayMap}
                          onClick={() => selectRaceEdition(ed.edition_id, ed.distance_slug)}
                        >
                          {!hasReplayMap ? (
                            "No GPS map"
                          ) : isActive ? (
                            "● Watching"
                          ) : (
                            <>
                              <svg width={12} height={12} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d={APP_ICON_PATHS.play} />
                              </svg>
                              Replay
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
