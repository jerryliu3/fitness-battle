"use client";

import { colors as appearanceColors } from "@/theme/app-colors";
import { typographyStyle } from "@/ui/section";
import { Sheet } from "@/ui/sheet";
import { RankAvatar } from "@/ui/rank-symbol";
import { EnergyCoreOrb } from "@/ui/energy-core-orb";
import { GeographicCourse } from "@/features/course/geographic-course";
import { useCompetitionCourse } from "@/features/course/use-competition-course";
import { FieldFollowChip } from "@/features/field/components/field-follow-chip";
import { StandingsList } from "@/features/field/components/standings-list";
import { CompeteSheet } from "@/features/arena/compete-sheet";
import { ReplaySpeedControl } from "@/features/replay-speed-control";
import { useCompete } from "@/components/compete-context";
import { useCourseFollow } from "@/lib/use-course-follow";
import { playCue } from "@/lib/haptics";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import {
  APP_ICON_PATHS,
  DEFAULT_COURSE_PASS_EFFECT,
  DEMO_RACE_COURSE,
  HAPTIC_PRESETS,
  LIQUID_SURGE_CONFIG,
  OVERTAKE_PLAYBACK,
  OvertakePlayback,
  competitionTrack,
  competePeriodWindow,
  computeActivePower,
  computeSettlePower,
  coursePassEventsFromMoment,
  coursePassLaterals,
  floatingCoreChargeTotal,
  floatingCoreDistancePill,
  floatingCoreOrbSize,
  floatingCorePlaybackRate,
  floatingCoreRemainingCharge,
  floatingCoreScene,
  formatArenaValue,
  invertMotionProgress,
  ordinalPlace,
  overtakeTimeline,
  raceEffortMetres,
  rankSymbolForScore,
  sampleOvertakeTimeline,
  weeklyBoard,
  type CompetitionMoment as Moment,
  type CoursePassEffectStyle,
  type CourseReplayFrame,
  type RaceCourse,
} from "@fitness-battle/shared";

const REST = {
  progress: 0,
  power: 0,
  flowPhase: 0,
  overtakePulse: 0,
  zoomBoost: 0,
  passEffects: [] as CourseReplayFrame["passEffects"],
};
const MILE_METRES = 1609.344;
const HAPTIC_CUES = {
  impact_medium: "medium",
  impact_light: "light",
  impact_heavy: "heavy",
  notification_success: "success",
} as const;

type ReplayProps = {
  moment: Moment;
  remaining: number;
  onConfirm: () => void | Promise<void>;
  onBack?: () => void;
  nextSport?: string;
  earnedXp?: number;
  active?: boolean;
  initialCompleted?: boolean;
  onOvertakeCountChange?: (count: number) => void;
  playback?: OvertakePlayback;
  passEffectStyle?: CoursePassEffectStyle;
  embedded?: boolean;
};

export function FloatingCoreMoment({
  debug = false,
  course = null,
  ...props
}: ReplayProps & { debug?: boolean; course?: RaceCourse | null }) {
  const { moment } = props;
  const { state } = useCompete();
  const period = state ? competePeriodWindow(state, undefined, moment.sport) : null;
  const assigned = useCompetitionCourse(
    moment.sport,
    moment.periodStart ?? period?.startsAt.toISOString() ?? "",
    moment.periodEnd ?? period?.endsAt.toISOString() ?? "",
    debug,
    !course,
  );
  const scores = useMemo(
    () => (state ? weeklyBoard(state, moment.sport, competitionTrack(moment.sport)) : []),
    [state, moment.sport],
  );
  const scoreMap = useMemo(() => Object.fromEntries(scores.map((row) => [row.id, row.elo])), [scores]);
  return (
    <OvertakeReplay
      {...props}
      course={course ?? assigned.course ?? (debug ? DEMO_RACE_COURSE : null)}
      error={assigned.error}
      onRetry={assigned.retry}
      scores={scoreMap}
    />
  );
}

export function OvertakeReplay({
  moment,
  remaining,
  onConfirm,
  onBack,
  nextSport,
  earnedXp,
  course,
  error,
  onRetry,
  scores = {},
  active = true,
  initialCompleted = false,
  onOvertakeCountChange,
  playback = OVERTAKE_PLAYBACK,
  passEffectStyle = DEFAULT_COURSE_PASS_EFFECT,
  embedded = false,
}: ReplayProps & {
  course: RaceCourse | null;
  error?: string;
  onRetry?: () => void;
  scores?: Record<string, number | undefined>;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(390);
  const orbSize = Math.round(Math.max(148, Math.min(196, floatingCoreOrbSize(width) * 1.95)));
  const reduced = useReducedMotion();
  const { following, setFollowing, focusRequest, focus, toggleFollow } = useCourseFollow();
  const [profileAthlete, setProfileAthlete] = useState<{
    lane: Parameters<typeof StandingsList>[0]["ranked"][number];
    rank: number;
  } | null>(null);
  const [frame, setFrame] = useState(() => (initialCompleted ? { ...REST, progress: 1 } : REST));
  const frameState = useRef(frame);
  const [playing, setPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const playbackSpeedRef = useRef(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
  const holding = useRef(false);
  const animation = useRef<number | null>(null);
  const confirmed = useRef(false);
  const wasActive = useRef(active);
  const holdStart = useRef({ time: 0, power: 0, phase: 0 });
  const lastHaptic = useRef(0);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const next = node.clientWidth;
      if (next > 0) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const scene = useMemo(() => floatingCoreScene(moment, frame.progress), [moment, frame.progress]);
  const mapPassLaterals = useMemo(
    () =>
      coursePassLaterals(
        moment.lanes.map((lane) => lane.id),
        coursePassEventsFromMoment(moment.plan, moment.unit),
        {
          travel: scene.travel,
          alongMetres: raceEffortMetres(scene.youValue, moment.unit) ?? undefined,
        },
      ),
    [moment, scene.travel, scene.youValue],
  );
  const mapReplay = useMemo(
    () => ({
      focus: 0,
      passLaterals: mapPassLaterals,
      zoomBoost: frame.zoomBoost,
      passEffects: frame.passEffects ?? [],
      historical: false,
    }),
    [mapPassLaterals, frame.zoomBoost, frame.passEffects],
  );
  const metresPerUnit = raceEffortMetres(1, moment.unit) ?? 0;
  const timeline = useMemo(
    () =>
      overtakeTimeline(
        (moment.plan.youAfter - moment.plan.youBefore) * metresPerUnit,
        moment.plan.overtakenIds.flatMap((id) => {
          const rival = moment.plan.rivals[id];
          return rival ? [(rival.endValue - moment.plan.youBefore) * metresPerUnit] : [];
        }),
        playback,
      ),
    [moment.plan, metresPerUnit, playback],
  );
  const totalCharge = floatingCoreChargeTotal({
    sport: moment.sport,
    deltaValue: scene.delta,
    unit: moment.unit,
    earnedXp,
  });
  const remainingCharge = floatingCoreRemainingCharge(totalCharge, frame.progress);
  const pill = floatingCoreDistancePill(moment, scene);
  const done = scene.done;

  useEffect(() => {
    if (active && scene.overtakeCount > 0) onOvertakeCountChange?.(scene.overtakeCount);
  }, [active, scene.overtakeCount, onOvertakeCountChange]);

  const update = (next: typeof REST) => {
    frameState.current = next;
    setFrame(next);
  };
  const cancel = useCallback(() => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    holding.current = false;
  }, []);
  const pause = useCallback(
    (immediate = false) => {
      cancel();
      setPlaying(false);
      const from = frameState.current;
      if (immediate || (!from.power && !from.zoomBoost)) {
        update({ ...from, power: 0, overtakePulse: 0, zoomBoost: 0 });
        return;
      }
      let started: number | null = null;
      const settle = (now: number) => {
        started ??= now;
        const elapsed = now - started;
        const power = computeSettlePower(from.power, elapsed);
        update({
          ...from,
          progress: frameState.current.progress,
          power,
          zoomBoost: computeSettlePower(from.zoomBoost, elapsed),
          flowPhase: from.flowPhase + elapsed / 1000,
          overtakePulse: Math.max(
            0,
            from.overtakePulse - (elapsed / 1000) * LIQUID_SURGE_CONFIG.overtakePulseDecayPerSec,
          ),
        });
        animation.current = power || frameState.current.zoomBoost ? requestAnimationFrame(settle) : null;
      };
      animation.current = requestAnimationFrame(settle);
    },
    [cancel],
  );

  const complete = (finalFrame = frameState.current) => {
    if (!active || frameState.current.progress >= 1) return;
    cancel();
    setPlaying(false);
    update({ ...finalFrame, progress: 1, power: 0, overtakePulse: 0, zoomBoost: 0 });
    void playCue(HAPTIC_CUES[HAPTIC_PRESETS.arrivalSuccess]);
  };

  const presentProgress = (progress: number, zoomBoost: number, elapsed: number, moving: boolean) => {
    const from = frameState.current;
    if (progress < from.progress || from.progress >= 1) return;
    const previous = floatingCoreScene(moment, from.progress);
    const next = floatingCoreScene(moment, progress);
    const crossed = moment.plan.overtakenIds.filter(
      (id) => next.values[id] < next.youValue && previous.values[id] >= previous.youValue,
    );
    const mile = Math.floor((raceEffortMetres(next.youValue, moment.unit) ?? 0) / MILE_METRES);
    const previousMile = Math.floor((raceEffortMetres(previous.youValue, moment.unit) ?? 0) / MILE_METRES);
    const power =
      moving && progress > 0
        ? computeActivePower({
            elapsedSinceHoldStartMs: elapsed,
            fromPower: holdStart.current.power,
            clock: invertMotionProgress(progress),
          })
        : 0;
    if (crossed.length || mile > previousMile || (moving && power > 0.2 && elapsed - lastHaptic.current >= 140)) {
      void playCue(HAPTIC_CUES[crossed.length ? HAPTIC_PRESETS.overtakeThump : HAPTIC_PRESETS.mileMilestoneTick]);
      lastHaptic.current = elapsed;
    }
    const flowPhase = Math.max(from.flowPhase, holdStart.current.phase + elapsed / 1000);
    const passEffects = [
      ...from.passEffects.filter((pass) => flowPhase * 1000 - (pass.seq ?? 0) < 950),
      ...crossed.map((id) => ({ id, strength: 1, seq: flowPhase * 1000, style: passEffectStyle })),
    ];
    const value = {
      progress,
      power,
      flowPhase,
      zoomBoost,
      passEffects,
      overtakePulse: crossed.length
        ? 1
        : Math.max(
            0,
            from.overtakePulse - (flowPhase - from.flowPhase) * LIQUID_SURGE_CONFIG.overtakePulseDecayPerSec,
          ),
    };
    if (progress >= 1) complete(value);
    else update(value);
  };

  const start = () => {
    if (!active || holding.current || frameState.current.progress >= 1) return;
    if (reduced) {
      complete();
      return;
    }
    cancel();
    holding.current = true;
    setPlaying(true);
    lastHaptic.current = 0;
    void playCue(HAPTIC_CUES[HAPTIC_PRESETS.holdStart]);
    const from = frameState.current;
    holdStart.current = { time: performance.now(), power: from.power, phase: from.flowPhase };
    let time = sampleOvertakeTimeline(timeline, from.progress, 1)[0];
    let previous: number | null = null;
    let began: number | null = null;
    const tick = (now: number) => {
      began ??= now;
      const delta = previous === null ? 0 : now - previous;
      previous = now;
      time += delta * floatingCorePlaybackRate(playbackSpeedRef.current);
      const [, progress, zoom] = sampleOvertakeTimeline(timeline, time);
      presentProgress(progress, zoom, now - began, true);
      if (holding.current) animation.current = requestAnimationFrame(tick);
    };
    animation.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onHide = () => {
      if (document.hidden) pause(true);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      cancel();
    };
  }, [cancel, pause]);
  useEffect(() => {
    if (!active || reduced) pause(true);
  }, [active, reduced, pause]);
  useLayoutEffect(() => {
    if (active && !wasActive.current && initialCompleted) {
      update({ ...REST, progress: 1 });
    }
    wasActive.current = active;
  }, [active, initialCompleted]);

  const confirm = () => {
    if (confirmed.current) return;
    confirmed.current = true;
    pause(true);
    const completion = onConfirm();
    if (completion) void completion.finally(() => {
      confirmed.current = false;
    });
  };

  const continueLabel = nextSport
    ? `Next: ${nextSport} →`
    : remaining > 1 || (embedded && onBack)
      ? "Continue"
      : "Done";
  const close = () => {
    if (onBack && !confirmed.current) onBack();
    else if (!onBack) confirm();
  };

  return (
    <div
      ref={rootRef}
      className="moment-replay"
      style={
        embedded
          ? { position: "relative", height: 600, overflow: "hidden", borderRadius: 20 }
          : undefined
      }
      aria-label="Field movement replay"
    >
      <div className="moment-replay-field">
        <GeographicCourse
          allowNonGpsUnit
          followAthlete={following}
          onFollowChange={setFollowing}
          course={course}
          error={error}
          onRetry={onRetry}
          replay={mapReplay}
          lanes={scene.lanes}
          unit={moment.unit}
          selectedId={moment.plan.youId}
          focusRequest={focusRequest}
          onSelect={focus}
          controlsBottom={done ? 8 : orbSize + 48}
        />
      </div>

      <header
        className="moment-replay-top"
        style={{ flexDirection: "row", justifyContent: "space-between", width: "calc(100% - 32px)", top: embedded ? 12 : undefined }}
      >
        <button type="button" className="club-icon-button" aria-label={onBack ? "Back" : "Close route progress"} onClick={close}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d={APP_ICON_PATHS.back} />
          </svg>
        </button>
        <div className="moment-replay-chip">
          <strong className="moment-replay-chip-headline" style={typographyStyle("label")}>
            {pill.text}
          </strong>
          {pill.overtakeLabel ? (
            <span className="moment-replay-overtake-badge" style={typographyStyle("caption")}>
              {pill.overtakeLabel}
            </span>
          ) : null}
        </div>
        <span style={{ width: 44 }} aria-hidden />
      </header>

      <div
        style={{
          position: "absolute",
          top: embedded ? 64 : "max(72px, calc(12px + env(safe-area-inset-top)))",
          right: 12,
          display: "grid",
          gap: 10,
          zIndex: 20,
        }}
      >
        <button
          type="button"
          className="club-icon-button map-hud-control"
          aria-label="Fit route"
          onClick={() => {
            setFollowing(false);
            focus();
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d={APP_ICON_PATHS.expand} />
          </svg>
        </button>
        <FieldFollowChip following={following} athleteName="me" onPress={() => toggleFollow()} />
      </div>

      {!reduced && frame.passEffects.length > 0 ? (
        <div
          aria-hidden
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

      {!done ? (
        <div
          style={{
            position: "absolute",
            zIndex: 20,
            left: 0,
            right: 0,
            bottom: embedded ? 16 : "max(16px, env(safe-area-inset-bottom))",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              position: "relative",
              width: "100%",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              minHeight: orbSize,
              pointerEvents: "auto",
            }}
          >
            <div
              style={{
                position: "absolute",
                left: 16,
                right: 16,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <ReplaySpeedControl speed={playbackSpeed} onSelect={setPlaybackSpeed} fixedWidth />
              <button type="button" className="fb-btn-line" aria-label="Skip animation" onClick={() => complete()}>
                Skip
              </button>
            </div>
            <button
              type="button"
              aria-label={`Hold to move, ${remainingCharge} charge remaining`}
              style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0 }}
              onPointerDown={start}
              onPointerUp={() => {
                if (!holding.current) return;
                pause();
              }}
              onPointerLeave={() => {
                if (!holding.current) return;
                pause();
              }}
              onPointerCancel={() => {
                if (!holding.current) return;
                pause();
              }}
            >
              <EnergyCoreOrb
                fraction={1 - frame.progress}
                label={String(remainingCharge)}
                caption="Charge"
                size={orbSize}
              />
            </button>
          </div>
        </div>
      ) : embedded ? (
        <footer className="moment-replay-embedded-footer">
          <OvertakeReplayFooter continueLabel={continueLabel} onReplay={() => { pause(true); update(REST); focus(); }} onConfirm={confirm} />
        </footer>
      ) : (
        <CompeteSheet active={active} overview={
          <OvertakeReplayFooter continueLabel={continueLabel} onReplay={() => { pause(true); update(REST); focus(); }} onConfirm={confirm} />
        }>
          <p style={typographyStyle("label")}>Standings · {ordinalPlace(scene.rank)}</p>
          <StandingsList
            selectedId={moment.plan.youId}
            ranked={scene.ranked}
            unit={moment.unit}
            scores={scores}
            onOpenProfile={(lane, rank) => setProfileAthlete({ lane, rank })}
          />
        </CompeteSheet>
      )}

      <Sheet
        open={Boolean(profileAthlete)}
        title={profileAthlete?.lane.name ?? "Athlete"}
        body=""
        onClose={() => setProfileAthlete(null)}
      >
        {profileAthlete ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "16px 0" }}>
            <RankAvatar
              rank={rankSymbolForScore(scores[profileAthlete.lane.id])}
              src={profileAthlete.lane.avatarUrl}
              name={profileAthlete.lane.name}
              size={112}
            />
            <p>{formatArenaValue(profileAthlete.lane.value, moment.unit)} this round</p>
            <p>{scores[profileAthlete.lane.id] ?? "—"} effort score</p>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

function OvertakeReplayFooter({
  continueLabel,
  onReplay,
  onConfirm,
}: {
  continueLabel: string;
  onReplay: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="moment-replay-overview-actions" style={{ gridTemplateColumns: "1fr 1fr" }}>
      <button type="button" className="fb-btn-line moment-replay-playback-btn" aria-label="Replay" onClick={onReplay}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path d={APP_ICON_PATHS.replay} />
        </svg>
        Replay
      </button>
      <button type="button" className="fb-btn" onClick={onConfirm}>
        {continueLabel}
      </button>
    </div>
  );
}