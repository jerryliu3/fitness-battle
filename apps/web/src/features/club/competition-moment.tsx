"use client";

import { colors as appearanceColors } from "@/theme/app-colors";
import { typographyStyle } from "@/ui/section";
import { Sheet } from "@/ui/sheet";
import { RankAvatar } from "@/ui/rank-symbol";
import { SportActivityIcon } from "@/ui/sport-activity-icon";
import { useCompetitionCourse } from "@/features/course/use-competition-course";
import { GeographicCourse } from "@/features/course/geographic-course";
import { FieldViewSwitcher } from "@/features/field/components/field-view-switcher";
import { useExperiments } from "@/lib/use-experiments";
import { CompeteTimeSeriesChart } from "@/features/field/components/compete-time-series-chart";
import { StandingsList, type StandingsRowItem } from "@/features/field/components/standings-list";
import { CompeteSheet } from "@/features/arena/compete-sheet";
import { CompetitionPanel } from "@/features/arena/competition-panel";
import { RaceUpdates } from "@/features/arena/race-updates";
import { useCompete } from "@/components/compete-context";
import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import {
  APP_ICON_PATHS,
  DEMO_RACE_COURSE,
  competitionMomentProgressSummary,
  competitionMomentScene,
  competitionTrack,
  competePeriodWindow,
  defaultCompeteFieldView,
  normalizeCompeteFieldView,
  formatArenaValue,
  onboardingSampleWorkoutCopy,
  type FieldViewDimension,
  nextCompetitionReplaySpeed,
  rankSymbolForScore,
  weeklyBoard,
  type RaceCourse,
  type CompetitionReplayTuning,
  type CompetitionMoment as Moment,
  type SportId,
} from "@fitness-battle/shared";
import { ArenaLanes } from "@/features/focus/arena-lanes";
import { useFieldAppearance } from "@/features/field/components/field-course";
import { useAuth } from "@/components/auth-context";
import { playCue } from "@/lib/haptics";

const ignore = () => {};

export function CompetitionMoment({
  moment,
  remaining,
  onConfirm,
  debug = false,
  embedded = false,
  practice = false,
  onOvertakeCountChange,
  onBack,
  dimension = defaultCompeteFieldView(moment.sport),
  course = null,
  autoStart = true,
  interactiveHold = false,
  initialCompleted = false,
  replayTuning,
}: {
  moment: Moment;
  remaining: number;
  onConfirm: () => void;
  debug?: boolean;
  embedded?: boolean;
  practice?: boolean;
  onOvertakeCountChange?: (count: number) => void;
  onBack?: () => void;
  dimension?: FieldViewDimension;
  course?: RaceCourse | null;
  autoStart?: boolean;
  interactiveHold?: boolean;
  initialCompleted?: boolean;
  replayTuning?: CompetitionReplayTuning;
}) {
  const { user } = useAuth();
  const { state } = useCompete();
  const period = state ? competePeriodWindow(state, undefined, moment.sport) : null;
  const [appearance] = useFieldAppearance(user?.id ?? "guest", moment.sport);
  const reduced = useReducedMotion();
  const track = competitionTrack(moment.sport);
  const { mapbox3dAvatars: hybridAvailable } = useExperiments();
  const [rawViewDimension, setRawViewDimension] = useState<FieldViewDimension>(() =>
    interactiveHold ? "4d" : normalizeCompeteFieldView(moment.sport, dimension, hybridAvailable),
  );
  useEffect(() => {
    setRawViewDimension(interactiveHold ? "4d" : normalizeCompeteFieldView(moment.sport, dimension, hybridAvailable));
  }, [dimension, interactiveHold, moment.sport, hybridAvailable]);
  const viewDimension: FieldViewDimension = interactiveHold ? "4d" : rawViewDimension;
  const showingCourseMap = viewDimension === "4d" || viewDimension === "5d";
  const chooseView = (next: FieldViewDimension) => {
    if (interactiveHold) return;
    setRawViewDimension(normalizeCompeteFieldView(moment.sport, next, hybridAvailable));
  };
  const assigned = useCompetitionCourse(
    moment.sport,
    moment.periodStart ?? period?.startsAt.toISOString() ?? "",
    moment.periodEnd ?? period?.endsAt.toISOString() ?? "",
    debug,
    !course && showingCourseMap,
  );
  const [sceneReady, setSceneReady] = useState(false);
  useEffect(() => setSceneReady(false), [viewDimension]);
  const [playing, setPlaying] = useState(interactiveHold ? false : autoStart);
  const [holding, setHolding] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [replayGeneration, setReplayGeneration] = useState(0);
  const [progress, setProgress] = useState(
    interactiveHold ? (initialCompleted ? 1 : 0) : reduced ? 1 : 0,
  );
  const [profileAthlete, setProfileAthlete] = useState<{
    lane: StandingsRowItem;
    rank: number;
    elo?: number;
  } | null>(null);
  const previousCount = useRef(initialCompleted ? 1 : 0);
  const confirmed = useRef(false);
  const progressRef = useRef(progress);
  const lastReduced = useRef(reduced);
  progressRef.current = progress;

  const passedBy = !moment.plan.hasOvertake && Boolean(moment.plan.passedByIds?.length);
  const count = passedBy ? (moment.plan.passedByIds?.length ?? 0) : moment.plan.overtakenIds.length;

  useEffect(() => {
    if (lastReduced.current !== reduced) {
      lastReduced.current = reduced;
      if (!interactiveHold) {
        progressRef.current = 0;
        setProgress(0);
      }
    }
    if (reduced && !interactiveHold) {
      setProgress(1);
      return;
    }
    if (!playing || progressRef.current >= 1 || (showingCourseMap && !sceneReady)) return;
    let raf = 0;
    const from = progressRef.current;
    const baseDuration = interactiveHold
      ? 2200
      : (replayTuning?.durationMs ?? (6500 + count * 2200) * (embedded ? 1.5 : 1));
    const duration = baseDuration * (1 - from) / speed;
    const start = performance.now();
    let lastCommit = start;
    const tick = (now: number) => {
      const p = from + (1 - from) * Math.min(1, (now - start) / Math.max(duration, 1));
      progressRef.current = p;
      // Commit React state at ~30 Hz (and immediately on completion); CourseMap springs smooth between commits.
      if (p >= 1 || now - lastCommit >= 32) {
        lastCommit = now;
        setProgress(p);
      }
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [moment.id, reduced, count, playing, speed, embedded, showingCourseMap, sceneReady, replayGeneration, replayTuning?.durationMs, interactiveHold]);

  const frame = competitionMomentScene(moment, progress, replayTuning);
  const summary = competitionMomentProgressSummary(moment, frame);
  useEffect(() => { onOvertakeCountChange?.(frame.count); }, [frame.count, onOvertakeCountChange]);

  const scoreMap = useMemo(
    () =>
      state
        ? Object.fromEntries(
            weeklyBoard(state, moment.sport, competitionTrack(moment.sport)).map((row) => [
              row.id,
              row.elo,
            ]),
          )
        : {},
    [state, moment.sport],
  );

  useEffect(() => {
    if (frame.count > previousCount.current && !passedBy && !reduced) void playCue("success");
    previousCount.current = frame.count;
  }, [frame.count, passedBy, reduced]);

  const confirm = () => {
    if (confirmed.current) return;
    confirmed.current = true;
    onConfirm();
  };

  const ended = progress >= 1;
  const playbackIcon = ended ? "replay" : playing ? "pause" : "play";
  const playbackLabel = ended ? "Replay" : playing ? "Pause replay" : "Play replay";
  const togglePlayback = () => {
    if (ended) {
      previousCount.current = 0;
      progressRef.current = 0;
      setProgress(0);
      setPlaying(true);
      setReplayGeneration((value) => value + 1);
      return;
    }
    setPlaying((value) => !value);
  };

  const sampleCopy = useMemo(
    () => onboardingSampleWorkoutCopy(moment.sport as SportId),
    [moment.sport],
  );

  const startInteractiveSurge = () => {
    if (ended) return;
    setHolding(true);
    if (reduced) {
      setProgress(1);
      setPlaying(false);
      void playCue("success");
      return;
    }
    setSpeed(1.35);
    setPlaying(true);
  };

  const endInteractiveSurge = () => {
    setHolding(false);
    setSpeed(1);
    if (!reduced && progressRef.current < 1) {
      setPlaying(false);
    }
  };

  const replayInteractive = () => {
    previousCount.current = 0;
    progressRef.current = 0;
    setHolding(false);
    setPlaying(false);
    setSpeed(1);
    setProgress(0);
    setReplayGeneration((value) => value + 1);
    onOvertakeCountChange?.(0);
  };

  const continueLabel = remaining > 1 ? `Continue (${remaining - 1} more)` : "Continue";
  const overviewControls = interactiveHold ? (
    <div className="moment-replay-overview" style={{ display: "grid", gap: 8 }}>
      <div
        className="onboarding-overtake-pill"
        data-done={ended}
        style={{ display: "grid", gap: 2, width: "100%", borderRadius: 16, padding: "9px 14px", justifySelf: "stretch" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="onboarding-overtake-dot" aria-hidden="true" />
          <span style={typographyStyle("label")}>
            {ended ? sampleCopy.resultHeadline : `2nd place · ${sampleCopy.activity}`}
          </span>
        </div>
        <span style={{ ...typographyStyle("caption"), color: "var(--muted)" }}>
          {ended ? sampleCopy.resultDetail : "Hold below to move forward — release to pause."}
        </span>
      </div>
      <div
        className="moment-replay-overview-actions"
        style={{
          gridTemplateColumns:
            onBack && ended
              ? "44px 44px 1fr"
              : onBack || ended
                ? "44px 1fr"
                : "1fr",
          alignItems: "center",
        }}
      >
        {onBack && (
          <button type="button" className="club-icon-button" aria-label="Back" onClick={onBack}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={APP_ICON_PATHS.back} />
            </svg>
          </button>
        )}
        {ended && (
          <button
            type="button"
            className="fb-btn-line moment-replay-playback-btn"
            aria-label="Replay sample"
            onClick={replayInteractive}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={APP_ICON_PATHS.replay} />
            </svg>
          </button>
        )}
        {ended ? (
          <button key="continue" type="button" className="fb-btn" onClick={confirm}>
            Continue
          </button>
        ) : (
          <button
            key="surge"
            type="button"
            className="fb-btn"
            onPointerDown={startInteractiveSurge}
            onPointerUp={endInteractiveSurge}
            onPointerLeave={endInteractiveSurge}
            onPointerCancel={endInteractiveSurge}
            onKeyDown={(e) => {
              if (e.key === " ") e.preventDefault();
              if ((e.key === " " || e.key === "Enter") && !e.repeat) startInteractiveSurge();
            }}
            onKeyUp={(e) => {
              if (e.key === " " || e.key === "Enter") endInteractiveSurge();
            }}
          >
            {holding || playing ? "Moving forward…" : "Hold to pass Alex"}
          </button>
        )}
      </div>
    </div>
  ) : (
    <div className="moment-replay-overview">
      <div className="moment-replay-overview-actions" style={onBack ? { gridTemplateColumns: "44px auto auto 1fr", alignItems: "center" } : undefined}>
        {onBack && (
          <button type="button" className="club-icon-button" aria-label="Back" onClick={onBack}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={APP_ICON_PATHS.back} />
            </svg>
          </button>
        )}
        <button
          type="button"
          className="fb-btn-line moment-replay-playback-btn"
          aria-label={playbackLabel}
          onClick={togglePlayback}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={APP_ICON_PATHS[playbackIcon]} />
          </svg>
        </button>
        <button
          type="button"
          className="fb-btn-line moment-replay-speed-btn"
          aria-label={`Playback speed ${speed} times`}
          onClick={() => setSpeed(nextCompetitionReplaySpeed)}
        >
          {speed}×
        </button>
        <button type="button" className="fb-btn" onClick={confirm}>
          {continueLabel}
        </button>
      </div>
    </div>
  );

  return (
    <div
      style={
        embedded
          ? { position: "relative", height: 600, overflow: "hidden", borderRadius: 20 }
          : undefined
      }
      className="moment-replay"
      aria-label="Field movement replay"
    >
      <div className="moment-replay-field">
        {!interactiveHold && viewDimension === "graph" && state ? (
          <CompeteTimeSeriesChart
            state={state}
            sport={moment.sport}
            track={track}
            selectedId={moment.plan.youId}
            momentReplay={{ moment, progress }}
            immersive
          />
        ) : null}
        {showingCourseMap ? (
          <GeographicCourse
            stylizedHybrid={viewDimension === "5d"}
            allowNonGpsUnit={interactiveHold}
            cardSessionKey={replayGeneration}
            course={course ?? assigned.course ?? (debug || interactiveHold ? DEMO_RACE_COURSE : null)}
            error={assigned.error}
            onRetry={assigned.retry}
            onReady={() => setSceneReady(true)}
            replay={frame}
            lanes={frame.lanes}
            unit={moment.unit}
            selectedId={moment.plan.youId}
            focusRequest={0}
            onSelect={ignore}
          />
        ) : !interactiveHold && viewDimension === "2d" ? (
          <ArenaLanes
            playback
            replayFocusIds={frame.replayFocusIds}
            immersive
            focusOnMount
            followSelected
            lanes={frame.lanes}
            appearance={appearance}
            view={frame.view}
            unit={moment.unit}
            selected={moment.plan.youId}
            onSelect={ignore}
            onPan={ignore}
          />
        ) : null}
      </div>

      {!interactiveHold && (
        <div className="compete-field-options" style={embedded ? { position: "absolute", top: 12, right: 12 } : undefined}>
            <FieldViewSwitcher
              value={viewDimension}
              event={moment.sport}
              includeHybrid4d={hybridAvailable}
              onChange={chooseView}
            />
        </div>
      )}

      {!interactiveHold && (
        <header
          className="moment-replay-top"
          style={embedded ? { top: 12 } : undefined}
        >
          {!embedded ? (
            <div className="moment-replay-sport-pill">
              <SportActivityIcon sport={moment.sport} size={14} />
              <span style={typographyStyle("caption")}>{summary.sportLabel}</span>
            </div>
          ) : null}
          {(!practice || frame.count > 0) && <div className="moment-replay-chip" data-tone={summary.tone}>
            <strong className="moment-replay-chip-headline" style={typographyStyle("label")}>
              {practice ? "You passed Alex!" : summary.headline}
            </strong>
            {!practice && summary.overtakeLabel ? (
              <span className="moment-replay-overtake-badge" style={typographyStyle("caption")}>
                {summary.overtakeLabel}
              </span>
            ) : null}
          </div>}
        </header>
      )}

      {!reduced && frame.passEffects.length > 0 ? (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            top: "45%",
            left: "50%",
            transform: "translateX(-50%)",
            ...typographyStyle("hero"),
            color: appearanceColors.actionPrimary,
            opacity: Math.max(...frame.passEffects.map((pass) => pass.strength)),
            pointerEvents: "none",
          }}
        >
          +1
        </div>
      ) : null}

      {embedded ? (
        <footer className="moment-replay-embedded-footer">{overviewControls}</footer>
      ) : (
        <CompeteSheet active overview={overviewControls}>
          <CompetitionPanel
            active
            standings={
              <StandingsList
                ranked={frame.ranked}
                unit={moment.unit}
                scores={scoreMap}
                onOpenProfile={(lane, rank) =>
                  setProfileAthlete({ lane, rank, elo: scoreMap[lane.id] })
                }
              />
            }
            activity={(visible) =>
              state ? <RaceUpdates state={state} sport={moment.sport} active={visible} moment={moment} revealCount={frame.done ? undefined : frame.count} /> : null
            }
          />
        </CompeteSheet>
      )}

      {!embedded ? (
        <Sheet
          open={Boolean(profileAthlete)}
          title={profileAthlete?.lane.name ?? "Athlete"}
          body=""
          onClose={() => setProfileAthlete(null)}
        >
          {profileAthlete ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 12,
                padding: "16px 0",
              }}
            >
              <RankAvatar
                rank={rankSymbolForScore(profileAthlete.elo)}
                src={profileAthlete.lane.avatarUrl}
                name={profileAthlete.lane.name}
                size={112}
              />
              <p>
                {formatArenaValue(profileAthlete.lane.value, moment.unit)} this round
              </p>
              <p>{profileAthlete.elo ?? "—"} effort score</p>
            </div>
          ) : null}
        </Sheet>
      ) : null}
    </div>
  );
}
