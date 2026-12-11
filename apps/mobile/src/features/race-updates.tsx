import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";
import { useCompetitionTimeline } from "./competition-timeline-context";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { RankAvatar } from "../ui/rank-symbol";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { View } from "react-native";
import { APP_TIMEZONE, dayKey, endOfZonedDay, competeNow, competitionActivityLog, competitionMomentFeedEntries, formatCompetitionFeedTimestampForState, type CompeteState, type CompetitionMoment, type SportId } from "@fitness-battle/shared";
import { AppText } from "../ui/section";
import { useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { useEventActivity } from "./use-event-activity";

export function RaceUpdates({ state, sport, active, moment, revealCount }: { state: CompeteState; sport: SportId; active: boolean; moment?: CompetitionMoment; revealCount?: number }) {
  const c = useThemeColors();
  const timeline = useCompetitionTimeline();
  const { blocks } = useAthleteBlocks();
  const fallback = useEventActivity(state, sport, active && !timeline);
  const hasTimeline = Boolean(timeline);
  const steps = sport === "walking";
  const dailyCutoffs = useMemo(() => {
    if (!steps || !timeline?.index) return [];
    const { events, through } = timeline.index.replay;
    const latest = Date.parse(through);
    const dayEnds = new Map<string, number>();
    return events.map(({ at }) => {
      const day = dayKey(new Date(at));
      const end = dayEnds.get(day) ?? Math.min(endOfZonedDay(new Date(at)).getTime(), latest);
      dayEnds.set(day, end);
      return end;
    });
  }, [steps, timeline?.index]);
  const nextDaily = dailyCutoffs.findIndex(end => end > (timeline?.timeMs ?? 0));
  const completed = dailyCutoffs.length ? (nextDaily < 0 ? dailyCutoffs.length : nextDaily) : Math.floor(timeline?.cursor ?? 0);
  const hiddenIds = useMemo(() => blocks.map((block) => block.id), [blocks]);
  const rows = useMemo(() => {
    if (timeline?.index) return competitionActivityLog(timeline.index, hiddenIds, completed);
    if (hasTimeline) return [];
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
    ).filter((row) => !hiddenIds.includes(row.actorId));
    return youIndex >= 0
      ? fallback.rows.flatMap((row, index) => (index === youIndex ? entries : [row]))
      : [...entries, ...fallback.rows];
  }, [timeline?.index, hasTimeline, completed, hiddenIds, fallback.rows, fallback.scope, moment, revealCount, sport, state]);
  const stagger = steps && active && timeline?.playing === true && !timeline.scrubbing;
  const reduced = useReducedMotion();
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());
  const animateSteps = stagger && !reduced;
  const nextRowId = animateSteps ? rows.findLast(row => !revealed.has(row.id))?.id : undefined;
  useEffect(() => {
    if (!steps || animateSteps) return;
    setRevealed(ids => ids.size === rows.length && rows.every(row => ids.has(row.id))
      ? ids : new Set(rows.map(row => row.id)));
  }, [steps, animateSteps, rows]);
  useEffect(() => {
    if (!nextRowId) return;
    const timer = setTimeout(() => setRevealed(ids => new Set([...ids, nextRowId])), 180);
    return () => clearTimeout(timer);
  }, [nextRowId]);
  const visibleRows = useMemo(() => animateSteps ? rows.filter(row => revealed.has(row.id)) : rows, [animateSteps, rows, revealed]);
  const loading = timeline ? !timeline.ready : fallback.loading;
  const cursor = steps && timeline?.index ? completed : timeline?.cursor ?? rows.length;
  const feedReferenceMs = timeline?.index ? timeline.timeMs : Date.now();
  const previous = useRef<{ cursor: number; ready: boolean; ids: Set<string> } | null>(null);
  const forward = active && previous.current?.ready === true && (cursor > previous.current.cursor || animateSteps);
  useLayoutEffect(() => { previous.current = { cursor, ready: active && (timeline ? timeline.ready : !fallback.loading), ids: new Set(visibleRows.map(row => row.id)) }; }, [active, visibleRows, cursor, timeline?.ready, fallback.loading]);
  if (!active) return null;
  return <View style={{ gap: 14 }}>
    {loading ? <AppText role="caption" secondary>Loading race updates…</AppText> : <>
      {!visibleRows.length && <AppText secondary>No activity at this point in the race.</AppText>}
      <View style={{ borderRadius: 20, backgroundColor: c.card, overflow: "hidden" }}>{visibleRows.map((row, i) => <Animated.View key={row.id} collapsable={false}
        entering={!reduced && forward && !previous.current?.ids.has(row.id) ? FadeIn.duration(240) : undefined}
        layout={reduced ? undefined : LinearTransition.duration(240)}
        style={{ padding: 16, flexDirection: "row", gap: 12, alignItems: "flex-start", borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
        {!row.movement ? <RankAvatar rank="beginner" src={row.avatarUrl} name={row.actorName} size={56} /> : <View style={{ width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.actionSoft }}><AppIcon name="progress" size={24} /></View>}
        <View style={{ flex: 1, flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: 4, minWidth: 0 }}><AppText role="label">{row.title}</AppText>{row.detail ? <AppText role="caption" secondary>{row.detail}</AppText> : null}</View>
          <AppText role="caption" secondary numberOfLines={1} style={{ width: 104, textAlign: "right", fontVariant: ["tabular-nums"], paddingTop: 2 }}>{steps
            ? new Date(row.at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: APP_TIMEZONE })
            : formatCompetitionFeedTimestampForState(state, row.at, feedReferenceMs)}</AppText>
        </View>
      </Animated.View>)}</View>
    </>}
  </View>;
}
