import { type ComponentRef, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import Animated, { FadeIn, FadeInUp, LinearTransition } from "react-native-reanimated";
import { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useCompetitionTimeline } from "./competition-timeline-context";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { RankAvatar } from "../ui/rank-symbol";
import { ChartSvg } from "../ui/chart-text";
import { FadeMask } from "../ui/fade-mask";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { ScrollView, StyleSheet, View } from "react-native";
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
  const overlayScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (variant !== "overlay" || !active || !rows.length) return;
    overlayScrollRef.current?.scrollToEnd?.({ animated: false });
  }, [variant, active, rows.length]);
  if (!active) return null;

  if (variant === "overlay") {
    if (loading || !rows.length) return null;
    // Newest entries anchor closest to the bottom controls; scroll up to read earlier updates.
    const visible = [...rows].reverse();
    return (
      <View pointerEvents="box-none" style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}>
        <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
          <ChartSvg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={scrimId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#0b0c10" stopOpacity={0} />
                <Stop offset="0.55" stopColor="#0b0c10" stopOpacity={0.12} />
                <Stop offset="1" stopColor="#0b0c10" stopOpacity={0.28} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${scrimId})`} />
          </ChartSvg>
        </View>
        <FadeMask fadeHeight={56} style={{ maxHeight: maxRows * 38 + 20 }}>
          <ScrollView
            ref={overlayScrollRef}
            style={{ maxHeight: maxRows * 38 + 20 }}
            contentContainerStyle={{ gap: 8, justifyContent: "flex-end", flexGrow: 1, paddingTop: 28 }}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            onContentSizeChange={() => overlayScrollRef.current?.scrollToEnd?.({ animated: false })}
          >
            {visible.map((row) => {
              const prefix = `${row.actorName} `;
              const action = row.title.startsWith(prefix) ? row.title.slice(prefix.length) : row.title;
              const showActorPrefix = row.title.startsWith(prefix);
              return (
                <Animated.View
                  key={row.id}
                  entering={!reduced && forward && !previous.current?.ids.has(row.id) ? FadeInUp.duration(220) : undefined}
                  layout={reduced ? undefined : LinearTransition.duration(200)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingVertical: 1,
                    backgroundColor: "transparent",
                  }}
                >
                  {!row.movement ? (
                    <View style={{ borderRadius: 15, borderWidth: 1, borderColor: "rgba(255, 255, 255, 0.42)", overflow: "hidden" }}>
                      <RankAvatar rank="beginner" src={row.avatarUrl} name={row.actorName} size={28} />
                    </View>
                  ) : (
                    <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255, 255, 255, 0.35)", alignItems: "center", justifyContent: "center", backgroundColor: c.actionSoft }}>
                      <AppIcon name="progress" size={15} color={c.actionPrimary} />
                    </View>
                  )}
                  <AppText
                    role="body"
                    numberOfLines={2}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      color: "#ffffff",
                      textShadowColor: "rgba(0, 0, 0, 0.72)",
                      textShadowRadius: 4,
                      textShadowOffset: { width: 0, height: 1 },
                    }}
                  >
                    {showActorPrefix ? (
                      <>
                        <AppText role="body" style={{ color: "rgba(255, 255, 255, 0.76)" }}>{row.actorName}</AppText>
                        {`  ${action}`}
                      </>
                    ) : row.title}
                  </AppText>
                </Animated.View>
              );
            })}
          </ScrollView>
        </FadeMask>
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
