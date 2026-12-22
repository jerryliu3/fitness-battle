import { useThemeColors } from "../theme";
import { playCue } from "../lib/haptics";
import { textStyle } from "../ui/section";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { activityTrainingXp, clubDuration, distanceUnitLabel, formatDistanceM, MEDAL_GOLD, accountTimeZone, competeNow, syncChargeBenchmark, formatAccountDateTime, sportById, activityRoute, SHELL_TYPOGRAPHY, SYNC_REVIEW_SAVE_DELAY_MS, type CompeteState, type CompetitionMoment as Moment, type SyncReviewReceipt } from "@fitness-battle/shared";
import { AppIcon } from "../ui/app-icon";
import { ActivityIcon } from "../ui/activity-icon";
import { MaterialClose } from "../ui/material-back";
import { ActivityReplay, ActivitySummaryMetrics } from "../ui/activity-route";
import { RouteStaticPreview } from "../ui/route-static-preview";

import { SyncEnergyCore } from "../ui/sync-energy-core";
import { ScreenFade } from "../ui/screen-fade";
import { FloatingCoreMoment } from "./floating-core-moment";
import { useBootOpened } from "../ui/boot-readiness";
import { useImmersiveExperienceHold } from "../ui/immersive-experience";
import { useReducedMotion } from "../ui/use-reduced-motion";

function confirmCancelSync(onCancel: () => void) {
  Alert.alert(
    "Cancel sync?",
    "Closing will cancel this sync and nothing will be saved. To hide an activity instead, deselect it and swipe to save.",
    [
      { text: "Keep reviewing", style: "cancel", isPreferred: true },
      { text: "Cancel sync", style: "destructive", onPress: onCancel },
    ],
  );
}

export function SyncReview({ receipt, state, moment, debug = false, remaining = 0, nextSport, earnedXp, preparing = false, savedReview, onComplete, onAcknowledge = () => {} }: {
  receipt: SyncReviewReceipt | null; state: CompeteState; debug?: boolean; moment?: Moment | null;
  remaining?: number; nextSport?: string; earnedXp?: number; preparing?: boolean;
  savedReview?: { receipt: SyncReviewReceipt; state: CompeteState } | null;
  onComplete: (selected?: readonly string[], quiet?: boolean) => unknown; onAcknowledge?: () => void;
}) {
  const reduced = useReducedMotion();
  const bootOpened = useBootOpened();
  const inline = useRef(!bootOpened).current;
  const [reviewing, setReviewing] = useState(false);
  useImmersiveExperienceHold(Boolean(receipt || moment || preparing));

  const closeReview = () => {
    if (receipt?.confirmBeforeSave) confirmCancelSync(() => onComplete([], true));
    else onComplete(undefined, true);
  };
  const close = () => {
    if (preparing) return;
    if (receipt) closeReview();
    else if (reviewing) setReviewing(false);
    else if (savedReview) setReviewing(true);
    else onAcknowledge();
  };
  const body = (
    <SafeAreaProvider>
      <ScreenFade identity={receipt ? `receipt:${receipt.account}:${receipt.day}` : preparing ? "preparing-route" : `moment:${moment?.id}`}>
        {receipt?.confirmBeforeSave ? (
          <Review key={`${receipt.account}:${receipt.day}`} receipt={receipt} state={state} onComplete={onComplete} />
        ) : receipt ? (
          <RouteReview key={`${receipt.account}:${receipt.day}`} receipt={receipt} state={state} onClose={closeReview}
            onRoute={ids => {
              setReviewing(false);
              onComplete(ids);
            }} />
        ) : preparing ? (
          <View style={routeStyles.preparing} accessibilityRole="progressbar" accessibilityLabel="Saving activities">
            <ActivityIndicator color="#172D3D" />
            <Text style={[textStyle("label"), routeStyles.ink]}>Saving activities…</Text>
          </View>
        ) : moment ? (
          <View style={{ flex: 1 }}>
            <View style={{ flex: 1 }} accessibilityElementsHidden={reviewing} importantForAccessibility={reviewing ? "no-hide-descendants" : "auto"}>
              <FloatingCoreMoment key={moment.id} earnedXp={earnedXp} moment={moment} debug={debug}
                remaining={remaining} nextSport={nextSport} active={bootOpened && !reviewing}
                onBack={savedReview ? () => setReviewing(true) : undefined} onConfirm={onAcknowledge} />
            </View>
            {savedReview && reviewing ? (
              <View style={StyleSheet.absoluteFill}>
                <RouteReview {...savedReview} committed onClose={() => setReviewing(false)} onRoute={() => setReviewing(false)} />
              </View>
            ) : null}
          </View>
        ) : null}
      </ScreenFade>
    </SafeAreaProvider>
  );
  if (inline) {
    return <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 95 }}>{body}</View>;
  }
  return <Modal visible presentationStyle="fullScreen" animationType={reduced ? "none" : "fade"} onRequestClose={close}>
    {body}
  </Modal>;
}

function RouteReview({ receipt, state, onClose, onRoute, committed = false }: {
  receipt: SyncReviewReceipt; state: CompeteState; onClose: () => void;
  onRoute: (ids: string[]) => void; committed?: boolean;
}) {
  const [excluded, setExcluded] = useState<string[]>([]);
  const submitted = useRef(false);
  const dimensions = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = Math.max(1, dimensions.width - insets.left - insets.right - 32);
  const history = useMemo(() => [...state.activities, ...receipt.activities], [state.activities, receipt.activities]);
  const rows = useMemo(() => receipt.activities.map(activity => ({
    activity,
    energy: activityTrainingXp(activity, history),
  })), [receipt.activities, history]);
  const selected = rows.filter(row => !excluded.includes(row.activity.id));
  const total = Math.round(selected.reduce((sum, row) => sum + row.energy, 0));
  const preview = useMemo(() => receipt.activities.map(activity => activityRoute(activity)).find(Boolean), [receipt.activities]);

  return (
    <SafeAreaView style={routeStyles.screen}>
      <View style={routeStyles.title}>
        <Text accessibilityRole="header" style={[textStyle("heading"), routeStyles.ink]}>Activities synced</Text>
        <MaterialClose label={committed ? "Return to route" : "Close activities"} onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={routeStyles.content}>
        {preview ? <RouteStaticPreview coordinates={preview} width={width} height={Math.min(190, width * 0.44)}
          strokeColor="#F6B21A" showPlayBadge={false} /> : null}
        <View style={routeStyles.list}>
          {rows.map(({ activity, energy }) => {
            const checked = !excluded.includes(activity.id);
            const name = sportById(activity.sport).name;
            const details = [
              activity.distanceM > 0 ? `${formatDistanceM(activity.distanceM, state.units)} ${distanceUnitLabel(state.units)}` : null,
              clubDuration(activity.movingSec),
            ].filter(Boolean).join(" · ");
            return (
              <Pressable key={activity.id} accessibilityRole={committed ? undefined : "checkbox"}
                accessibilityLabel={`${name}, ${details}, +${Math.round(energy)} Energy`}
                accessibilityState={committed ? undefined : { checked }} disabled={committed}
                style={routeStyles.row} onPress={() => {
                  setExcluded(ids => ids.includes(activity.id) ? ids.filter(id => id !== activity.id) : [...ids, activity.id]);
                  void playCue("selection");
                }}>
                {!committed ? <Text style={[textStyle("label"), routeStyles.check, checked && routeStyles.checked]}>{checked ? "✓" : ""}</Text> : null}
                <View style={{ flex: 1 }}>
                  <Text style={[textStyle("label"), routeStyles.ink]}>{name}</Text>
                  <Text style={[textStyle("caption"), routeStyles.muted]}>{details}</Text>
                </View>
                <Text style={[textStyle("label"), routeStyles.ink]}>+{Math.round(energy)} ⚡</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={routeStyles.reward}>
          <Text style={[textStyle("heading"), routeStyles.ink]}>+{total} Energy</Text>
          <Text style={[textStyle("caption"), routeStyles.muted]}>{selected.length} {selected.length === 1 ? "activity" : "activities"}</Text>
        </View>
      </ScrollView>
      <Pressable accessibilityRole="button" disabled={!selected.length} style={[routeStyles.cta, !selected.length && { opacity: 0.45 }]}
        onPress={() => {
          if (submitted.current) return;
          submitted.current = true;
          onRoute(selected.map(row => row.activity.id));
        }}>
        <Text style={[textStyle("label"), routeStyles.ink]}>{committed ? "Return to route →" : "See route →"}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const routeStyles = StyleSheet.create({
  preparing: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#FAFBF8" },
  screen: { flex: 1, backgroundColor: "#FAFBF8", paddingHorizontal: 16, paddingBottom: 12 },
  title: { minHeight: 56, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  ink: { color: "#172D3D" },
  muted: { color: "#586977" },
  content: { gap: 14, paddingBottom: 16 },
  list: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: "#DAE1DD", borderRadius: 14, padding: 12, backgroundColor: "#FFFFFF" },
  check: { width: 24, height: 24, borderRadius: 6, overflow: "hidden", borderWidth: 1, borderColor: "#586977", color: "#172D3D", textAlign: "center" },
  checked: { backgroundColor: "#FFBC13", borderColor: "#FFBC13" },
  reward: { borderRadius: 16, backgroundColor: "#FFF0BD", padding: 16, gap: 4 },
  cta: { minHeight: 50, borderRadius: 24, backgroundColor: "#FFBC13", alignItems: "center", justifyContent: "center" },
});

function Review({ receipt, state, onComplete }: { receipt: SyncReviewReceipt; state: CompeteState; onComplete: (selected?: readonly string[], quiet?: boolean) => unknown }) {
const c=useThemeColors();

  const windowDimensions = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const availableHeight = windowDimensions.height - insets.top - insets.bottom;
  const mapHeight = Math.round(Math.max(72, Math.min(160, availableHeight * .18)));
  const preferredCoreSize = Math.round(Math.max(132, Math.min(216, availableHeight * .26, windowDimensions.width * .56)));
  const textScale = windowDimensions.fontScale;
  const footerHeight = Math.max(66, Math.ceil(SHELL_TYPOGRAPHY.label.lineHeight * textScale * 2 + 12));
  const summaryHeight = 14 + Math.ceil((SHELL_TYPOGRAPHY.label.lineHeight + SHELL_TYPOGRAPHY.caption.lineHeight) * textScale);
  const estimatedBodyHeight = Math.max(0, availableHeight - footerHeight - 12);
  const metricCellHeight = Math.ceil((SHELL_TYPOGRAPHY.caption.lineHeight + SHELL_TYPOGRAPHY.label.lineHeight) * textScale) + 19;
  const estimatedReviewHeight =
    44 + 12
    + Math.ceil(SHELL_TYPOGRAPHY.label.lineHeight * textScale) + 12
    + mapHeight + 24 + 44 + 8 + metricCellHeight * 2 + 10 + 2
    + (receipt.activities.length > 1 ? 26 : 0);
  const [bodyHeight, setBodyHeight] = useState<number | null>(null);
  const [reviewHeight, setReviewHeight] = useState<number | null>(null);
  const energySpace = (bodyHeight ?? estimatedBodyHeight) - (reviewHeight ?? estimatedReviewHeight) - 48;
  const sideMetricWidth = Math.ceil(76 * textScale);
  const sideCoreWidth = windowDimensions.width - insets.left - insets.right - 32 - 16 - sideMetricWidth * 2;
  const sideTotals = energySpace < preferredCoreSize + summaryHeight + 16 && sideCoreWidth >= 112;
  const coreSize = Math.max(88, Math.floor(Math.min(
    preferredCoreSize,
    sideTotals ? Math.min(energySpace, sideCoreWidth) : energySpace - summaryHeight,
  )));
  const viewportWidth = Math.max(320, (windowDimensions.width || 375) - insets.left - insets.right);
  const cardWidth = Math.max(260, Math.min(360, Math.round((windowDimensions.width || 375) - 48)));
  const carouselSidePadding = Math.max(16, Math.round((viewportWidth - cardWidth) / 2));
  const cardGap = 12;
  const cardScroll = useRef<ScrollViewInstance | null>(null);
  const reduced = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [excluded, setExcluded] = useState<string[]>([]), [detail, setDetail] = useState<string | null>(null), [progress, setProgress] = useState(0), [width, setWidth] = useState(280), [saving, setSaving] = useState(false);
  const [warmIds, setWarmIds] = useState<string[]>(() => {
    const first = receipt.activities[0];
    return first && activityRoute(first) ? [first.id] : [];
  });
  const complete = useRef(false), dragStart = useRef(0), dragDistance = useRef(0), dragging = useRef(false), saveTimer = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);
  const excludedRef = useRef(excluded);
  excludedRef.current = excluded;
  useEffect(() => () => {
    if (saveTimer.current) globalThis.clearTimeout(saveTimer.current);
  }, []);
  const activities = receipt.activities, selected = activities.filter(a => !excluded.includes(a.id));
  useEffect(() => {
    const targetId = detail ?? (activities[activeIndex] && activityRoute(activities[activeIndex]) ? activities[activeIndex].id : null);
    if (!targetId) return;
    setWarmIds((prev) => (prev[0] === targetId ? prev : [targetId, ...prev.filter((id) => id !== targetId)].slice(0, 3)));
  }, [activeIndex, detail, activities]);
  const metricHistory = useMemo(() => [...receipt.activities, ...state.activities], [receipt.activities, state.activities]);
  const benchmarkSeconds = useMemo(() => syncChargeBenchmark(state.activities, activities, competeNow(state)), [state, activities]);
  const detent = useRef(0);
  // Each detent plays at most once per gesture, including threshold oscillation.
  const updateSwipe = (distance: number) => {
    const next = Math.min(1, Math.max(0, distance) / Math.max(1, width - 60));
    const step = next >= .85 ? 3 : next >= .65 ? 2 : next >= .35 ? 1 : 0;
    if (step > detent.current) void playCue(step === 3 ? "light" : "selection");
    detent.current = Math.max(detent.current, step);
    setProgress(next);
  };
  const finish = () => {
    if (complete.current || saving) return;
    const ids = activities
      .filter((a) => !excludedRef.current.includes(a.id))
      .map((a) => a.id);
    if (ids.length === 0) return;
    setProgress(1);
    setSaving(true);
    if (saveTimer.current) globalThis.clearTimeout(saveTimer.current);
    saveTimer.current = globalThis.setTimeout(() => {
      saveTimer.current = null;
      if (complete.current) return;
      complete.current = true;
      onComplete(ids);
    }, SYNC_REVIEW_SAVE_DELAY_MS);
  };
  const closeReview = () => {
    if (!saving) confirmCancelSync(() => onComplete([], true));
  };
  const selectCard = (idx: number) => {
    if (idx === activeIndex) return;
    if (Platform.OS !== "web" && typeof LayoutAnimation?.configureNext === "function" && !reduced) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setActiveIndex(idx);
  };
  const openDetail = (id: string) => {
    if (!saving) setDetail(id);
  };
  const travel = Math.max(1, width - 60);
  const cachedIds = detail && !warmIds.includes(detail) ? [detail, ...warmIds] : warmIds;
  const cachedActivities = cachedIds
    .map((id) => activities.find((item) => item.id === id))
    .filter((item): item is SyncReviewReceipt["activities"][number] => Boolean(item));
  return <View style={{ flex: 1, backgroundColor: c.paper }}>
    <SafeAreaView style={{ flex: 1, backgroundColor: c.paper, zIndex: 1 }} edges={["top", "bottom", "left", "right"]}>
    <View
      style={{ flex: 1, padding: 16 }}
      onLayout={event => setBodyHeight(event.nativeEvent.layout.height)}
    >
    <View onLayout={event => setReviewHeight(event.nativeEvent.layout.height)} style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.tennis, alignItems: "center", justifyContent: "center" }}><Text style={[textStyle("heading"), { color: c.textOnAction }]}>✓</Text></View>
        <View style={{ flexShrink: 1 }}>
          <Text accessibilityRole="header" style={[textStyle("heading"), { color: c.ink }]}>{receipt.confirmBeforeSave ? "Review activities" : "Activities synced"}</Text>
          <Text style={[textStyle("caption"), { color: c.muted }]}>Choose what powers your next move.</Text>
        </View>
      </View>
      <MaterialClose disabled={saving} label={receipt.confirmBeforeSave ? "Cancel import" : "Dismiss review"} onPress={closeReview} />
    </View>
    {excluded.length > 0 ? (
      <Text style={[textStyle("caption"), { color: c.muted }]}>{selected.length} of {activities.length} selected</Text>
    ) : null}
    <View style={{ gap: 12 }}>
      <ScrollView
        ref={cardScroll}
        style={{ marginHorizontal: -16 }}
        horizontal
        scrollEnabled={activities.length > 1}
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={cardWidth + cardGap}
        contentContainerStyle={{
          ...(activities.length === 1 ? { flexGrow: 1, justifyContent: "center" } : {}),
          paddingHorizontal: carouselSidePadding,
          gap: cardGap,
        }}
        onScroll={(e) => {
          const x = e.nativeEvent.contentOffset.x;
          const idx = Math.max(0, Math.min(activities.length - 1, Math.round(x / (cardWidth + cardGap))));
          if (idx !== activeIndex) selectCard(idx);
        }}
        scrollEventThrottle={16}
      >
        {activities.map((a) => {
          const isCounted = !excluded.includes(a.id);
          const coords = activityRoute(a);
          return (
            <View
              key={a.id}
              style={{
                width: cardWidth,
                borderRadius: 20,
                overflow: "hidden",
                backgroundColor: c.surfaceCard,
                borderWidth: 1,
                borderColor: c.line,
              }}
            >
              {coords ? (
                <RouteStaticPreview
                  coordinates={coords}
                  width={cardWidth}
                  height={mapHeight}
                  strokeColor={MEDAL_GOLD.srgbHex}
                  showPlayBadge={false}
                  style={{ height: mapHeight, borderRadius: 0, borderWidth: 0 }}
                  onPress={() => openDetail(a.id)}
                />
              ) : (
                <View
                  style={{
                    height: mapHeight,
                    backgroundColor: "#102e38",
                    padding: 16,
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <ActivityIcon activity={a.sport} variant="inline" glyphSize={44} color={c.tennis} />
                </View>
              )}

              <View style={{ padding: 12, gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={`Count ${sportById(a.sport).name} activity ${a.id}`}
                      accessibilityState={{ checked: isCounted, disabled: saving }}
                      accessibilityHint={receipt.confirmBeforeSave ? "Only selected activities will be imported." : "Deselected activities stay saved, excluded from competition."}
                      disabled={saving}
                      hitSlop={4}
                      onPress={() => {
                        if (saving) return;
                        void playCue("selection");
                        setExcluded(ids => ids.includes(a.id) ? ids.filter(id => id !== a.id) : [...ids, a.id]);
                        setProgress(0);
                      }}
                      style={({ pressed }) => ({
                        width: 44,
                        height: 44,
                        alignItems: "center",
                        justifyContent: "center",
                        opacity: saving ? 0.5 : pressed ? 0.7 : 1,
                      })}
                    >
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 7,
                          backgroundColor: isCounted ? c.surfaceInverse : c.card,
                          borderWidth: 1.5,
                          borderColor: isCounted ? c.surfaceInverse : c.line,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ ...textStyle("caption"), color: c.textOnInverse }}>
                          {isCounted ? "✓" : ""}
                        </Text>
                      </View>
                    </Pressable>
                    <ActivityIcon activity={a.sport} variant="badge" size={36} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...textStyle("label"), color: c.ink }}>
                        {sportById(a.sport).name}
                      </Text>
                      <Text style={{ ...textStyle("caption"), color: c.muted }}>
                        {new Date(a.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: accountTimeZone(state) })} · {new Date(a.startedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: accountTimeZone(state) })}
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`View ${sportById(a.sport).name} activity details`}
                    disabled={saving}
                    onPress={() => openDetail(a.id)}
                    style={{ minHeight: 36, minWidth: 44, justifyContent: "center", alignItems: "flex-end" }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}><Text style={{ ...textStyle("caption"), color: c.ink }}>View details</Text><AppIcon name="chevron" size={16}/></View>
                  </Pressable>
                </View>

                <ActivitySummaryMetrics activity={a} history={metricHistory} units={state.units}/>
              </View>
            </View>
          );
        })}
      </ScrollView>

      <SyncReviewCarouselDots
        total={activities.length}
        activeIndex={activeIndex}
        onSelectIndex={(idx) => {
          cardScroll.current?.scrollTo({ x: idx * (cardWidth + cardGap), animated: !reduced });
          selectCard(idx);
        }}
      />
    </View>
    </View>
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", width: "100%", paddingTop: 12 }}>
      <SyncEnergyCore activities={selected} history={[...state.activities.filter(a => !excluded.includes(a.id)), ...selected]} benchmarkSeconds={benchmarkSeconds} units={state.units} draining={saving} size={coreSize} sideTotals={sideTotals} active={!detail}/>
    </View>
    </View>
    <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 }}>
      <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={{ height: footerHeight, borderRadius: 36, backgroundColor: c.surfaceInverse, justifyContent: "center", position: "relative", overflow: "hidden", opacity: selected.length === 0 ? 0.45 : 1 }}>
        <View pointerEvents="none" style={{ position: "absolute", left: progress * width, right: 0, top: 0, bottom: 0, overflow: "hidden", justifyContent: "center" }}>
          <Text style={[textStyle("label"), { color: c.textOnInverse, textAlign: "center", width, paddingHorizontal: 60, marginLeft: -progress * width }]}>{selected.length === 0 ? "Select an activity to save" : "Swipe to save"}</Text>
        </View>
        <View accessible accessibilityRole="adjustable" accessibilityLabel="Swipe to confirm synced activities" accessibilityState={{ busy: saving, disabled: selected.length === 0 }} accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }} accessibilityActions={selected.length > 0 ? [{ name: "increment", label: "Confirm activities" }] : []} onAccessibilityAction={finish} style={StyleSheet.absoluteFill}
          onStartShouldSetResponder={e => !saving && selected.length > 0 && e.nativeEvent.locationX <= 64}
          onMoveShouldSetResponder={() => !saving && dragging.current}
          onResponderTerminationRequest={() => false}
          onResponderGrant={e => { if (saving) return; void playCue("soft"); detent.current = 0; dragging.current = true; dragStart.current = e.nativeEvent.pageX; dragDistance.current = 0; }}
          onResponderMove={e => { if (saving) return; dragDistance.current = Math.max(0, e.nativeEvent.pageX - dragStart.current); updateSwipe(dragDistance.current); }}
          onResponderRelease={e => { if (saving) return; const distance = Math.max(0, e.nativeEvent.pageX - dragStart.current); dragging.current = false; if (distance / travel >= .85) finish(); else setProgress(0); }}
          onResponderTerminate={() => { dragging.current = false; if (!saving) setProgress(0); }}>
          <View pointerEvents="none" style={{ position: "absolute", top: (footerHeight - 56) / 2, left: 4, width: 56, height: 56, borderRadius: 28, backgroundColor: c.tennis, justifyContent: "center", alignItems: "center", transform: [{ translateX: progress * travel }] }}>{saving ? <ActivityIndicator color={c.textOnAction} /> : <Text style={{ ...textStyle("heading"), color: c.textOnAction }}>→</Text>}</View>
        </View>
      </View>
    </View>
  </SafeAreaView>
    {cachedActivities.map((cachedActivity) => (
      <ActivityReplay
        key={cachedActivity.id}
        activity={cachedActivity}
        state={state}
        open={detail === cachedActivity.id}
        backLabel="Back to activities"
        dateLabel={formatAccountDateTime(state, cachedActivity.startedAt, { year: true })}
        history={metricHistory}
        units={state.units}
        onClose={() => setDetail(null)}
      />
    ))}
  </View>;
}

export function computeWindowStart(
  prevStart: number,
  activeIndex: number,
  total: number,
  maxVisible: number = 5,
): number {
  if (total <= maxVisible) return 0;
  const clampedIndex = Math.max(0, Math.min(total - 1, activeIndex));
  const maxStart = total - maxVisible;
  const forwardThreshold = prevStart + maxVisible - 2;
  if (clampedIndex > forwardThreshold) {
    return Math.min(maxStart, Math.max(0, clampedIndex - (maxVisible - 2)));
  }
  const backwardThreshold = prevStart + 1;
  if (clampedIndex < backwardThreshold) {
    return Math.max(0, Math.min(maxStart, clampedIndex - 1));
  }
  return Math.min(maxStart, Math.max(0, prevStart));
}

const MAX_VISIBLE_DOTS = 5;
const DOT_SIZE = 6;
const ACTIVE_DOT_WIDTH = 18;
const DOT_GAP = 6;
const DOT_STEP = DOT_SIZE + DOT_GAP;
const WINDOW_WIDTH = ACTIVE_DOT_WIDTH + (MAX_VISIBLE_DOTS - 1) * DOT_STEP;

export function SyncReviewCarouselDots({
  total,
  activeIndex,
  onSelectIndex,
}: {
  total: number;
  activeIndex: number;
  onSelectIndex?: (index: number) => void;
}) {
const c=useThemeColors();

  const reduced = useReducedMotion();
  const [windowStart, setWindowStart] = useState(() =>
    computeWindowStart(0, activeIndex, total, MAX_VISIBLE_DOTS),
  );

  useEffect(() => {
    setWindowStart((prev) => computeWindowStart(prev, activeIndex, total, MAX_VISIBLE_DOTS));
  }, [activeIndex, total]);

  const translateX = useRef(new Animated.Value(-windowStart * DOT_STEP)).current;

  const isWindowed = total > MAX_VISIBLE_DOTS;

  useEffect(() => {
    if (!isWindowed) return;
    const targetX = -windowStart * DOT_STEP;
    if (reduced) {
      translateX.setValue(targetX);
      return;
    }
    const animation = Animated.timing(translateX, {
      toValue: targetX,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [windowStart, isWindowed, reduced, translateX]);

  if (total <= 1) return null;

  const dots = Array.from({ length: total }, (_, i) => {
    const isActive = i === activeIndex;
    const isLeftEdge = isWindowed && windowStart > 0 && i === windowStart;
    const isRightEdge =
      isWindowed &&
      windowStart + MAX_VISIBLE_DOTS - 1 < total - 1 &&
      i === windowStart + MAX_VISIBLE_DOTS - 1;
    const isOutside = isWindowed && (i < windowStart || i >= windowStart + MAX_VISIBLE_DOTS);
    const scale = isActive
      ? 1
      : isOutside
        ? 0.4
        : isLeftEdge || isRightEdge
          ? 0.67
          : 1;

    return (
      <Pressable
        key={i}
        accessibilityRole="tab"
        accessibilityLabel={`Activity ${i + 1}`}
        accessibilityState={{ selected: isActive }}
        disabled={!onSelectIndex}
        onPress={() => onSelectIndex?.(i)}
        hitSlop={6}
        style={{
          width: isActive ? ACTIVE_DOT_WIDTH : DOT_SIZE,
          height: DOT_SIZE,
          borderRadius: DOT_SIZE / 2,
          backgroundColor: isActive ? c.ink : c.line,
          ...(isWindowed ? { transform: [{ scale }], opacity: isOutside ? 0.2 : 1 } : {}),
        }}
      />
    );
  });

  return (
    <View
      accessible
      accessibilityRole="tablist"
      accessibilityLabel={`Activity ${activeIndex + 1} of ${total}`}
      style={
        isWindowed
          ? {
              width: WINDOW_WIDTH,
              height: 14,
              overflow: "hidden",
              alignSelf: "center",
              justifyContent: "center",
              paddingTop: 4,
            }
          : {
              flexDirection: "row",
              justifyContent: "center",
              alignItems: "center",
              gap: DOT_GAP,
              paddingTop: 4,
            }
      }
    >
      {isWindowed ? (
        <Animated.View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: DOT_GAP,
            transform: [{ translateX }],
          }}
        >
          {dots}
        </Animated.View>
      ) : (
        dots
      )}
    </View>
  );
}
