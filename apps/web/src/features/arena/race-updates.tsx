"use client";
import { useLayoutEffect, useMemo, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { RankAvatar } from "@/ui/rank-symbol";
import { useCompetitionTimeline } from "./competition-timeline-context";
import { competeNow, competitionActivityLog, competitionMomentFeedEntries, competitionReplayTimeMs, formatCompetitionFeedTimestampForState, mergeContextualMessagesIntoFeed, type CompeteState, type CompetitionMoment, type SportId } from "@fitness-battle/shared";
import { AppParagraph, AppText } from "@/ui/section";
import { CompeteIcon } from "./event-home";
import { useEventActivity } from "./use-event-activity";
import { useFieldMessages } from "./use-field-messages";

export function RaceUpdates({ state, sport, active, moment, revealCount }: { state: CompeteState; sport: SportId; active: boolean; moment?: CompetitionMoment; revealCount?: number }) {
  const timeline = useCompetitionTimeline();
  const fallback = useEventActivity(state, sport, active && !timeline);
  const fieldMessages = useFieldMessages(state, sport, active && !moment);
  const completed = Math.floor(timeline?.cursor ?? 0);
  const activityRows = useMemo(() => {
    if (timeline?.index) return competitionActivityLog(timeline.index, [], completed);
    if (timeline) return [];
    if (!moment) return fallback.rows;
    if (fallback.scope !== "local") {
      if (revealCount === 0 && moment.plan.hasOvertake) {
        const latestId = state.activities.filter((activity) => activity.sport === sport).at(-1)?.id;
        if (latestId) return fallback.rows.filter((row) => !row.id.endsWith(`:${latestId}`));
      }
      return fallback.rows;
    }
    const passedBy = !moment.plan.hasOvertake && Boolean(moment.plan.passedByIds?.length);
    const youIndex = passedBy ? -1 : fallback.rows.findIndex((row) => row.actorId === "you");
    const entries = competitionMomentFeedEntries(
      moment,
      state.name,
      state.avatarUrl,
      fallback.rows[youIndex]?.at ?? fallback.rows[0]?.at ?? competeNow(state).toISOString(),
      revealCount,
    );
    return youIndex >= 0
      ? fallback.rows.flatMap((row, index) => (index === youIndex ? entries : [row]))
      : [...entries, ...fallback.rows];
  }, [timeline?.index, completed, fallback.rows, fallback.scope, moment, revealCount, sport, state]);
  const rows = useMemo(() => {
    const replayLimitMs =
      timeline?.index && completed < timeline.count
        ? competitionReplayTimeMs(timeline.index, completed)
        : null;
    const scopedMessages =
      replayLimitMs != null
        ? fieldMessages.filter((m) => Date.parse(m.createdAt) <= replayLimitMs)
        : fieldMessages;
    return mergeContextualMessagesIntoFeed(activityRows, scopedMessages);
  }, [activityRows, fieldMessages, timeline?.index, timeline?.count, completed]);
  const loading = timeline ? !timeline.ready : fallback.loading;
  const error = timeline?.error ?? fallback.error;
  const retry = timeline?.retry ?? fallback.retry;
  const cursor = timeline?.cursor ?? rows.length;
  const feedReferenceMs = timeline?.index
    ? cursor >= timeline.count
      ? Date.parse(timeline.index.replay.through)
      : competitionReplayTimeMs(timeline.index, cursor)
    : Date.now();
  const reduced = useReducedMotion();
  const previous = useRef<{ cursor: number; ready: boolean; ids: Set<string> } | null>(null);
  const forward = previous.current?.ready === true && cursor > previous.current.cursor;
  useLayoutEffect(() => { previous.current = { cursor, ready: timeline ? timeline.ready : !fallback.loading, ids: new Set(rows.map(row => row.id)) }; }, [rows, cursor, timeline?.ready, fallback.loading]);
  if (!active) return null;
  return <section className="race-updates" aria-label="Race updates">
    {error ? <div role="status"><AppParagraph>{error}</AppParagraph><button type="button" className="fb-btn-line" onClick={() => retry()}>Retry</button></div> : loading ? <AppParagraph typographyRole="caption">Loading race updates…</AppParagraph> : <>
      {!rows.length && <AppParagraph className="ui-text-secondary">No activity at this point in the race.</AppParagraph>}
      <ol>{rows.map(row => <motion.li key={row.id} layout={!reduced} initial={!reduced && forward && !previous.current?.ids.has(row.id) ? { opacity: 0, y: -16 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : 0.24 }}>{!row.movement ? <RankAvatar rank="beginner" src={row.avatarUrl} name={row.actorName} size={48} /> : <span className="race-update-icon"><CompeteIcon name="distance" size={22} /></span>}<div><AppText role="label">{row.title}</AppText><AppText role="caption" secondary>{row.detail}</AppText><time dateTime={row.at}>{formatCompetitionFeedTimestampForState(state, row.at, feedReferenceMs)}</time></div></motion.li>)}</ol>
    </>}
  </section>;
}
