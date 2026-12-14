"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { APP_ICON_PATHS, CREW_INVITE_WEEKLY_PLACEHOLDER, crewOverview, crewReplayEvents, PARTICIPANT_SELECTED_GOLD, readCrewReplay, resolveCrewWeekMetric, weeklyPeriodBounds, type CrewActivityPage, type CrewOverviewInput } from "@fitness-battle/shared";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import { UserAvatar } from "@/ui/user-avatar";
import { CrewRelay } from "./crew-relay";
import { useCrewContractModal } from "./crew-passport";
import { CrewBadgeCard } from "./crew-badge-card";
import { CrewDerbyCard } from "./crew-derby";
import "./crew-overview.css";
import { useAuth } from "@/components/auth-context";

function MemberProgressRing({ src, name, progress, selected }: { src?: string | null; name: string; progress: number; selected: boolean }) {
  const size = 50;
  const stroke = 2.75;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, progress));
  const dashOffset = circ * (1 - clamped);
  return (
    <span className="crew-member-ring">
      <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={selected ? PARTICIPANT_SELECTED_GOLD : "var(--line)"} strokeWidth={stroke} strokeOpacity={selected ? 0.35 : 0.75} />
        {clamped > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={PARTICIPANT_SELECTED_GOLD}
            strokeWidth={stroke}
            strokeDasharray={`${circ} ${circ}`}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <UserAvatar src={src} name={name} size={38} />
    </span>
  );
}

type Props = CrewOverviewInput & {
  crewId: string;
  crewName: string;
  onSelectMember: (id: string) => void;
  onViewMembers: () => void;
  invitePreview?: boolean;
};
export function CrewOverview({ crewId, crewName, onSelectMember, onViewMembers, invitePreview = false, ...input }: Props) {
  const { user, offlineMode } = useAuth();
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [replayEntries, setReplayEntries] = useState<CrewOverviewInput["entries"]>();
  const [replayError, setReplayError] = useState("");
  const contractUi = useCrewContractModal(crewId, input);
  const { passport, contract } = contractUi;
  const activeMetric = resolveCrewWeekMetric({
    format: input.format,
    sport: input.sport,
    contract: contract ? { metric: contract.metric, target: contract.target } : null,
  });
  const replaySport = activeMetric === "distance_m" ? input.sport : null;
  const weekStart = weeklyPeriodBounds(new Date(input.now)).startsAt.toISOString();
  useEffect(() => {
    setReplayEntries(undefined);
    setReplayError("");
    if (offlineMode) { setReplayEntries(input.entries); return; }
    if (!user) return;
    const controller = new AbortController();
    void readCrewReplay(async cursor => {
      const params = new URLSearchParams({ crewId, since: weekStart, limit: "100" });
      if (cursor) { params.set("before", cursor.before); params.set("beforeId", cursor.beforeId); }
      const response = await fetch(`/api/crews/activities?${params}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
      if (!response.ok) throw Error();
      return response.json() as Promise<CrewActivityPage>;
    }, replaySport).then(rows => { if (!controller.signal.aborted) setReplayEntries(rows); }).catch(() => { if (!controller.signal.aborted) setReplayError("Replay unavailable"); });
    return () => controller.abort();
  }, [crewId, user?.id, offlineMode, replaySport, weekStart]);
  const overviewInput = useMemo<CrewOverviewInput>(
    () => ({ ...input, contract: contract ? { metric: contract.metric, target: contract.target } : null }),
    [input, contract?.metric, contract?.target],
  );
  const events = useMemo(() => crewReplayEvents(overviewInput, offlineMode ? overviewInput.entries : replayEntries ?? []), [replayEntries, overviewInput, offlineMode]);
  const full = crewOverview(overviewInput, 1, events);
  const [frame, setFrame] = useState(1);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const [playing, setPlaying] = useState(false);
  const reduced = useReducedMotion();
  const view = crewOverview(overviewInput, frame, events);
  useEffect(() => {
    if (!playing || !events.length) return;
    if (reduced) { setFrame(1); setPlaying(false); return; }
    let animation = 0, lastPaint = 0;
    const from = frameRef.current, started = Date.now();
    const duration = Math.min(12000, Math.max(1800, events.length * 700));
    const tick = () => {
      if (document.hidden) { setPlaying(false); return; }
      const elapsed = Date.now() - started;
      const next = Math.min(1, from + elapsed / duration);
      if (elapsed - lastPaint >= 32 || next === 1) { setFrame(next); lastPaint = elapsed; }
      if (next < 1) animation = requestAnimationFrame(tick); else setPlaying(false);
    };
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [playing, reduced, events.length]);
  const ringGoalDenominator = Math.max(1, (view.relay.target ?? full.relay.model.total) / Math.max(1, input.members.length));
  const activeCount = contract ? contract.contributors : full.contributors;
  const rosterSize = contract ? contract.roster_size : input.members.length;
  return <><div className="crew-overview">
    <section
      className={invitePreview ? "crew-week-placeholder" : "crew-week-hero"}
      aria-label={invitePreview ? "Weekly field preview" : "Shared weekly progress"}
    >
      {invitePreview ? (
        <>
          <AppText role="label">Weekly field</AppText>
          <AppParagraph typographyRole="body" className="fb-copy">
            {CREW_INVITE_WEEKLY_PLACEHOLDER}
          </AppParagraph>
        </>
      ) : <>
        <div className="crew-week-hero-head">
          <div className="crew-week-title-row">
            <AppHeading level={2} role="heading">Weekly contract</AppHeading>
            <button type="button" className="crew-week-edit-btn" aria-label="Change weekly contract" onClick={contract ? contractUi.openSummary : contractUi.openEditor}>
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" /></svg>
            </button>
          </div>
          <AppText role="caption" secondary>{activeCount}/{rosterSize} active{view.complete ? " · Reached" : ""}</AppText>
        </div>
        <AppText role="caption" secondary>{contract ? contract.title : "Exercise"}</AppText>
        <div className="crew-week-value">
          <div className="crew-week-value-primary">
            <AppText role="hero">{view.reading}</AppText>
            <AppText role="body" secondary>{view.targetReading != null ? `/ ${view.targetReading} ` : ""}{view.unit}</AppText>
          </div>
          {view.remainingText ? <AppText role="caption" secondary>{view.remainingText}</AppText> : null}
        </div>

        <CrewRelay
          {...overviewInput}
          entries={view.entries}
          model={view.relay.model}
          compact
          collectiveGold
          selectedMemberId={selectedMemberId}
          onSelectMember={(id) => {
            setSelectedMemberId(id);
            onSelectMember(id);
          }}
        />
        <div className="crew-replay">
          <button type="button" className="crew-play" aria-label={playing ? "Pause replay" : "Replay this week"} aria-pressed={playing} onClick={() => { if (!events.length) return; if (!playing && frame === 1) setFrame(0); setPlaying(!playing); }}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d={APP_ICON_PATHS[playing ? "pause" : "play"]} /></svg></button>
          <input aria-label="Weekly replay timeline" type="range" disabled={!events.length} min={0} max={1} step={0.001} value={frame} onChange={e => { setPlaying(false); setFrame(Number(e.target.value)); }} />
          <AppText role="caption" secondary>{view.replayLabel}</AppText>
        </div>
        {!contract ? (
          passport.error && !passport.data
            ? <button type="button" className="fb-btn-line" onClick={() => void passport.reload()}>Refresh</button>
            : passport.available && passport.data
              ? <button type="button" className="fb-btn-line" onClick={contractUi.openEditor}>Set weekly contract</button>
              : null
        ) : null}
        {replayError && <AppText role="caption" secondary>{replayError}</AppText>}
      </>}
    </section>
    <section className="crew-lineup">
      <div className="crew-lineup-header">
        <AppHeading level={2} role="heading">Crew mates</AppHeading>
        <button type="button" className="crew-week-edit-btn" onClick={onViewMembers}>
          <AppText role="label" secondary>View all</AppText>
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d={APP_ICON_PATHS.chevron} /></svg>
        </button>
      </div>
      <div className="crew-lineup-grid">{full.lineup.map(m => {
        const isSelected = selectedMemberId === m.user_id;
        const isSelf = m.user_id === user?.id;
        const memberVal = view.relay.model.segments.find(s => s.id === m.user_id)?.value ?? 0;
        return (
          <button
            type="button"
            key={m.user_id}
            aria-pressed={isSelected}
            data-selected={isSelected}
            onClick={() => {
              setSelectedMemberId(m.user_id);
              onSelectMember(m.user_id);
            }}
          >
            <MemberProgressRing
              src={m.avatar_url}
              name={m.display_name}
              progress={memberVal > 0 ? Math.max(0.08, memberVal / ringGoalDenominator) : 0}
              selected={isSelected}
            />
            <AppText role="label">{m.display_name.split(" ")[0]}{isSelf ? " · You" : ""}</AppText>
            <AppText role="caption" secondary>{view.volume(memberVal)}</AppText>
          </button>
        );
      })}</div>
    </section>
    <CrewBadgeCard crewName={crewName} badges={passport.data?.badges} units={input.units} />

    <CrewDerbyCard crewId={crewId} sport={input.sport} units={input.units} />
  </div>{contractUi.sheet}</>;
}
