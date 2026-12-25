import { type ComponentRef, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import Animated, { FadeIn, FadeInUp, LinearTransition, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useCompetitionTimeline } from "./competition-timeline-context";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { RankAvatar } from "../ui/rank-symbol";
import { UserAvatar } from "../ui/user-avatar";
import { FadeMask } from "../ui/fade-mask";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { APP_TIMEZONE, competeNow, competitionActivityLog, competitionMomentFeedEntries, formatCompetitionFeedTimestampForState, mergeContextualMessagesIntoFeed, type CompeteState, type CompetitionMoment, type SportId } from "@fitness-battle/shared";
import { AppText } from "../ui/section";
import { useThemeColors } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { useEventActivity } from "./use-event-activity";
import { useFieldMessages } from "./use-field-messages";

export function RaceUpdates({
  state,
  sport,
  active,
  moment,
  revealCount,
  variant = "sheet",
  maxRows = 4,
  onDismiss,
  onSelectActor,
}: {
  state: CompeteState;
  sport: SportId;
  active: boolean;
  moment?: CompetitionMoment;
  revealCount?: number;
  variant?: "sheet" | "overlay";
  maxRows?: number;
  onDismiss?: () => void;
  onSelectActor?: (actorId: string) => void;
}) {
  const c = useThemeColors();
  const timeline = useCompetitionTimeline();
  const { blocks } = useAthleteBlocks();
  const fallback = useEventActivity(state, sport, active && !timeline);
  const fieldMessages = useFieldMessages(state, sport, active && !moment);
  const hasTimeline = Boolean(timeline);
  const steps = sport === "walking";
  const dailyCutoffs = steps ? timeline?.index?.walkingEventEnds : undefined;
  const nextDaily = dailyCutoffs?.findIndex(end => end > (timeline?.timeMs ?? 0)) ?? -1;
  const completed = dailyCutoffs?.length ? (nextDaily < 0 ? dailyCutoffs.length : nextDaily) : Math.floor(timeline?.cursor ?? 0);
  const hiddenIds = useMemo(() => blocks.map((block) => block.id), [blocks]);
  const activityRows = useMemo(() => {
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
  const rows = useMemo(() => {
    const scopedMessages =
      timeline?.index && timeline.timeMs != null
        ? fieldMessages.filter((m) => Date.parse(m.createdAt) <= timeline.timeMs)
        : fieldMessages;
    return mergeContextualMessagesIntoFeed(activityRows, scopedMessages);
  }, [activityRows, fieldMessages, timeline?.index, timeline?.timeMs]);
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
  const { height: windowHeight } = useWindowDimensions();
  const scrimId = `race-updates-scrim-${useId().replace(/:/g, "")}`;
  const [scrollBounds, setScrollBounds] = useState({ content: 0, viewport: 0 });
  const overflow = scrollBounds.viewport > 0 ? Math.max(0, scrollBounds.content - scrollBounds.viewport) : 0;
  const canScroll = overflow > 2;
  const fadeHeight = canScroll ? Math.min(38, overflow) : 0;
  const collapsedHeight = 0;
  const defaultHeight = maxRows * 38 + 34;
  const expandedHeight = Math.max(defaultHeight + 96, Math.round((windowHeight || 844) * 0.44));
  const feedHeight = useSharedValue(defaultHeight);
  const feedDragStart = useSharedValue<number | null>(null);
  useEffect(() => {
    feedHeight.value = defaultHeight;
  }, [defaultHeight, feedHeight]);
  const feedDuration = reduced ? 0 : 220;
  const handleGesture = useMemo(() => {
    if (typeof Gesture?.Pan !== "function" || typeof Gesture?.Tap !== "function" || typeof Gesture?.Race !== "function") {
      return null;
    }
    const pan = Gesture.Pan()
      .maxPointers(1)
      .activeOffsetY([-5, 5])
      .failOffsetX([-12, 12])
      .onStart(() => {
        "worklet";
        cancelAnimation(feedHeight);
        feedDragStart.value = feedHeight.value;
      })
      .onUpdate((event) => {
        "worklet";
        if (feedDragStart.value === null) return;
        feedHeight.value = Math.max(collapsedHeight, Math.min(expandedHeight, feedDragStart.value - event.translationY));
      })
      .onEnd((event) => {
        "worklet";
        if (feedDragStart.value === null) return;
        feedDragStart.value = null;
        const projected = feedHeight.value - event.velocityY * 0.12;
        const stops = [collapsedHeight, defaultHeight, expandedHeight];
        const target = stops.reduce((best, value) => (Math.abs(value - projected) < Math.abs(best - projected) ? value : best), defaultHeight);
        feedHeight.value = withTiming(target, { duration: feedDuration }, (finished) => {
          if (finished && target === 0 && onDismiss) {
            runOnJS(onDismiss)();
          }
        });
      });
    const tap = Gesture.Tap()
      .maxDistance(5)
      .onEnd((_, success) => {
        "worklet";
        if (!success) return;
        const current = feedHeight.value;
        const next = current < defaultHeight - 16 ? defaultHeight : current < expandedHeight - 16 ? expandedHeight : defaultHeight;
        feedHeight.value = withTiming(next, { duration: feedDuration });
      });
    return Gesture.Race(pan, tap);
  }, [collapsedHeight, defaultHeight, expandedHeight, feedDuration, feedDragStart, feedHeight, onDismiss]);
  const overlayContainerStyle = useAnimatedStyle(() => ({
    maxHeight: feedHeight.value,
  }));
  const overlayScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  if (!active) return null;

  if (variant === "overlay") {
    if (loading || !visibleRows.length) return null;
    // Invert ScrollView so y=0 anchors newest items to the bottom border without shifting on drag.
    const visible = visibleRows;
    const handleBar = (
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Resize live feed"
        hitSlop={{ top: 8, bottom: 6 }}
        style={{ height: 24, alignItems: "center", justifyContent: "center", flexShrink: 0 }}
      >
        <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(255, 255, 255, 0.5)" }} />
      </View>
    );
    return (
      <View pointerEvents="box-none" style={{ paddingHorizontal: 12, paddingBottom: 6 }}>
        <Animated.View
          pointerEvents="box-none"
          style={[{ borderRadius: 16, overflow: "hidden" }, overlayContainerStyle]}
        >
          <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(11, 20, 28, 0.04)" }]}>
            <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: defaultHeight }}>
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient id={scrimId} x1="0%" y1="0%" x2="0%" y2="100%">
                    <Stop offset="0%" stopColor="#0b141c" stopOpacity={0} />
                    <Stop offset="40%" stopColor="#0b141c" stopOpacity={0.1} />
                    <Stop offset="100%" stopColor="#0b141c" stopOpacity={0.2} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill={`url(#${scrimId})`} />
              </Svg>
            </View>
          </View>
          {handleGesture ? <GestureDetector gesture={handleGesture}>{handleBar}</GestureDetector> : handleBar}
          <FadeMask fadeHeight={fadeHeight} pointerEvents={canScroll ? "auto" : "box-none"} style={{ flexShrink: 1 }}>
            <ScrollView
              ref={overlayScrollRef}
              pointerEvents={canScroll ? "auto" : "none"}
              scrollEnabled={canScroll}
              bounces={false}
              alwaysBounceVertical={false}
              overScrollMode="never"
              style={{ flexGrow: 0, flexShrink: 1, transform: [{ scaleY: -1 }] }}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 2 }}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              onLayout={(event) => {
                const viewport = event.nativeEvent.layout.height;
                setScrollBounds((prev) => (Math.abs(prev.viewport - viewport) > 1 ? { ...prev, viewport } : prev));
              }}
              onContentSizeChange={(_w, content) => {
                setScrollBounds((prev) => (Math.abs(prev.content - content) > 1 ? { ...prev, content } : prev));
              }}
            >
            {visible.map((row) => {
              const prefix = `${row.actorName} `;
              const action = row.title.startsWith(prefix) ? row.title.slice(prefix.length) : row.title;
              const showActorPrefix = row.title.startsWith(prefix);
              return (
                <View key={row.id} style={{ transform: [{ scaleY: -1 }] }}>
                <Animated.View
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
                  <Pressable
                    accessibilityRole={onSelectActor && row.actorId ? "button" : undefined}
                    accessibilityLabel={onSelectActor && row.actorId ? `Open ${row.actorName}'s profile` : undefined}
                    disabled={!onSelectActor || !row.actorId}
                    onPress={() => onSelectActor?.(row.actorId)}
                    style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }}
                  >
                  {!row.movement ? (
                    <UserAvatar src={row.avatarUrl} name={row.actorName} size={28} highlight={row.actorId === "you" ? "gold" : false} />
                  ) : (
                    <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.actionSoft }}>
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
                  </Pressable>
                </Animated.View>
                </View>
              );
            })}
            </ScrollView>
          </FadeMask>
        </Animated.View>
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
