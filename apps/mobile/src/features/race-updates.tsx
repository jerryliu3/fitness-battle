import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import Animated, { FadeIn, FadeInUp, LinearTransition } from "react-native-reanimated";
import { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useCompetitionTimeline } from "./competition-timeline-context";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { RankAvatar } from "../ui/rank-symbol";
import { ChartSvg } from "../ui/chart-text";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { Pressable, StyleSheet, View } from "react-native";
import { APP_TIMEZONE, competeNow, competitionActivityLog, competitionMomentFeedEntries, competitionReplayTimeMs, formatCompetitionFeedTimestampForState, type CompeteState, type CompetitionMoment, type SportId } from "@fitness-battle/shared";
import { AppText } from "../ui/section";
import { useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { useEventActivity } from "./use-event-activity";

export function RaceUpdates({
  state,
  sport,
  active,
  moment,
  revealCount,
  variant = "sheet",
  maxRows = 3,
  onOpenFullFeed,
}: {
  state: CompeteState;
  sport: SportId;
  active: boolean;
  moment?: CompetitionMoment;
  revealCount?: number;
  variant?: "sheet" | "overlay";
  maxRows?: number;
  onOpenFullFeed?: () => void;
}) {
  const c = useThemeColors();
  const scrimId = useId();
  const timeline = useCompetitionTimeline();
  const { blocks } = useAthleteBlocks();
  const fallback = useEventActivity(state, sport, active && !timeline);
  const hasTimeline = Boolean(timeline);
  const steps = sport === "walking";
  const dailyCutoffs = steps ? timeline?.index?.walkingEventEnds : undefined;
  const nextDaily = dailyCutoffs?.findIndex(end => end > (timeline?.timeMs ?? 0)) ?? -1;
  const completed = dailyCutoffs?.length ? (nextDaily < 0 ? dailyCutoffs.length : nextDaily) : Math.floor(timeline?.cursor ?? 0);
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

  if (variant === "overlay") {
    if (loading || !rows.length) return null;
    // Newest entries anchor closest to the bottom controls.
    const visible = rows.filter(row => {
      const age = feedReferenceMs - Date.parse(row.at);
      return age >= 0 && age <= 24 * 60 * 60 * 1000;
    }).slice(0, maxRows).reverse();
    if (!visible.length && !onOpenFullFeed) return null;
    const overflowCount = Math.max(0, rows.length - visible.length);
    return (
      <View pointerEvents="box-none" style={{ paddingHorizontal: 16, paddingTop: 28, paddingBottom: 10, gap: 6 }}>
        <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
          <ChartSvg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={scrimId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#0b0c10" stopOpacity={0} />
                <Stop offset="0.45" stopColor="#0b0c10" stopOpacity={0.28} />
                <Stop offset="1" stopColor="#0b0c10" stopOpacity={0.56} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${scrimId})`} />
          </ChartSvg>
        </View>
        {overflowCount > 0 && onOpenFullFeed ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Show ${overflowCount} earlier race updates`}
            onPress={onOpenFullFeed}
            style={({ pressed }) => ({
              alignSelf: "flex-start",
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 999,
              backgroundColor: `${c.card}eb`,
              borderWidth: 1,
              borderColor: c.line,
              opacity: pressed ? 0.78 : 1,
            })}
          >
            <AppText role="caption">{`+${overflowCount} earlier · Full feed`}</AppText>
          </Pressable>
        ) : null}
        {visible.map((row) => (
          <Animated.View
            key={row.id}
            entering={!reduced && forward && !previous.current?.ids.has(row.id) ? FadeInUp.duration(220) : undefined}
            layout={reduced ? undefined : LinearTransition.duration(200)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 9,
              paddingHorizontal: 11,
              paddingVertical: 8,
              borderRadius: 14,
              backgroundColor: `${c.card}e8`,
              borderWidth: 1,
              borderColor: c.line,
            }}
          >
            {!row.movement ? (
              <RankAvatar rank="beginner" src={row.avatarUrl} name={row.actorName} size={28} />
            ) : (
              <View style={{ width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: c.actionSoft }}>
                <AppIcon name="progress" size={16} color={c.actionPrimary} />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <AppText role="label" numberOfLines={1} style={{ flexShrink: 1, fontSize: 13 }}>{row.title}</AppText>
                <AppText role="caption" secondary style={{ flexShrink: 0, fontSize: 11 }}>
                  {formatCompetitionFeedTimestampForState(state, row.at, feedReferenceMs)}
                </AppText>
              </View>
              <AppText role="caption" secondary numberOfLines={1} style={{ fontSize: 12 }}>{row.detail}</AppText>
            </View>
          </Animated.View>
        ))}
      </View>
    );
  }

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
