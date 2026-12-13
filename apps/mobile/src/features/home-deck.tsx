import {
  buildHomeDeck,
  clampHomeDeckIndex,
  competeNow,
  HOME_DECK_UNDO_MS,
  paletteForDeckTone,
  restorableHomeDeckDismissals,
  shouldSwipeDismiss,
  stepHomeDeckIndex,
  visibleHomeDeckCards,
  type Activity,
  type CompeteState,
  type HomeDeckCard,
  type HomeDeckDismissalRecord,
  type HomeDeckCardVisual,
  type HomeRouteDayStop,
} from "@fitness-battle/shared";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { playCue } from "../lib/haptics";
import { cardElevationStyle, createThemedStyles, useAppTheme, useThemeColors, useThemedStyles } from "../theme";
import { useBootLoading } from "../ui/boot-readiness";
import { AppText, SectionHeader, textStyle } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { useHomeDeckDismissals } from "./home-deck-dismissals";

const CARD_HEIGHT = 152;

export interface HomeDeckDismissNotice {
  record: HomeDeckDismissalRecord;
  nonce: number;
}

function CompactRouteStrip({
  stops,
  todayIndex,
  isDark,
  focusAnim,
  onSelectStop,
}: {
  stops: HomeRouteDayStop[];
  todayIndex: number;
  isDark: boolean;
  focusAnim: Animated.Value;
  onSelectStop?: (stop: HomeRouteDayStop) => void;
}) {
  const s = useThemedStyles(sThemes);
  const trackColor = isDark ? "#39554d" : "#c6d9cf";
  const activeColor = isDark ? "#8ccdab" : "#24765c";
  const maxDay = Math.max(1, Math.min(6, todayIndex));
  const step = 0.68 / (maxDay + 1);
  const trackFillWidth = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", `${Math.round((Math.max(0, Math.min(6, todayIndex)) / 6) * 100)}%`],
  });

  return (
    <View style={s.routeStripWrap}>
      <View style={[s.routeTrackLine, { backgroundColor: trackColor }]}>
        <Animated.View
          style={{
            height: "100%",
            width: trackFillWidth,
            borderRadius: 1,
            backgroundColor: activeColor,
            opacity: 0.55,
          }}
        />
      </View>
      <View style={s.routeStopsRow}>
        {stops.map((stop) => {
          const isToday =
            stop.status === "today-open" || stop.status === "today-logged";
          const isLogged =
            stop.status === "logged" || stop.status === "today-logged";
          const interactive = Boolean(onSelectStop) && (isToday || isLogged);
          const start = Math.min(0.7, stop.index * step);
          const end = Math.min(1, start + 0.3);
          const checkOpacity = focusAnim.interpolate({
            inputRange: [start, end],
            outputRange: [0, 1],
            extrapolate: "clamp",
          });
          const checkScale = focusAnim.interpolate({
            inputRange: [start, end],
            outputRange: [0.35, 1],
            extrapolate: "clamp",
          });

          return (
            <Pressable
              key={stop.day}
              accessibilityRole="button"
              disabled={!interactive}
              accessibilityLabel={`${stop.weekdayShort}: ${
                isLogged ? `${stop.volumeLabel ?? "session"} logged` : isToday ? "today" : "no session"
              }`}
              onPress={() => onSelectStop?.(stop)}
              style={s.routeStopCol}
            >
              <View
                style={[
                  s.routeNodeCircle,
                  isToday && !isLogged && s.routeNodeToday,
                  (!isToday || isLogged) && [s.routeNodeEmpty, { borderColor: trackColor }],
                ]}
              >
                {!isLogged && (
                  <Text
                    style={[
                      s.routeNodeGlyph,
                      isToday && { color: "#1f1715" },
                      !isToday && { color: isDark ? "#7a958b" : "#8ca398" },
                    ]}
                  >
                    {isToday ? "→" : "·"}
                  </Text>
                )}
                {isLogged && (
                  <Animated.View
                    style={[
                      s.routeNodeCheckOverlay,
                      {
                        backgroundColor: isToday ? "#f48c72" : activeColor,
                        opacity: checkOpacity,
                        transform: [{ scale: checkScale }],
                      },
                    ]}
                  >
                    <Text
                      style={[
                        s.routeNodeGlyph,
                        { color: isToday ? "#1f1715" : "#ffffff" },
                      ]}
                    >
                      ✓
                    </Text>
                  </Animated.View>
                )}
              </View>
              <Text
                style={[
                  s.routeDayLetter,
                  isToday && s.routeDayLetterToday,
                ]}
              >
                {stop.weekdayShort.slice(0, 1)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function CompactVisualBar({
  visual,
  pal,
  focusAnim,
}: {
  visual: HomeDeckCardVisual;
  pal: ReturnType<typeof paletteForDeckTone>;
  focusAnim: Animated.Value;
}) {
  const s = useThemedStyles(sThemes);
  const fillPct = Math.round(Math.max(0, Math.min(1, visual.primaryFraction)) * 100);
  const isCompare = visual.mode === "compare" && visual.markerFraction != null;
  const markerPct =
    visual.markerFraction == null
      ? null
      : Math.round(Math.max(0.06, Math.min(0.94, visual.markerFraction)) * 100);
  const startPct = isCompare && markerPct != null ? Math.min(fillPct, markerPct) : 0;
  const spanWidthPct = isCompare && markerPct != null ? Math.abs(fillPct - markerPct) : fillPct;

  const animatedFillWidth = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", `${fillPct}%`],
  });
  const animatedYouLeft = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [`${startPct}%`, `${fillPct}%`],
  });
  const animatedMarkerLeft = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [`${startPct}%`, `${markerPct ?? 0}%`],
  });
  const animatedSpanWidth = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", `${spanWidthPct}%`],
  });

  const compareDots = isCompare && markerPct != null
    ? (() => {
        const pair = [
          <Animated.View
            key="marker"
            style={[
              s.visualMarker,
              {
                left: animatedMarkerLeft,
                backgroundColor: pal.bg,
                borderColor: pal.muted,
              },
            ]}
          />,
          <Animated.View
            key="you"
            style={[
              s.visualYouDot,
              {
                left: animatedYouLeft,
                backgroundColor: pal.ctaBg,
                borderColor: pal.bg,
              },
            ]}
          />,
        ];
        if (markerPct > fillPct) pair.reverse();
        return pair;
      })()
    : null;

  return (
    <View style={s.visualWrap}>
      {(visual.leftLabel || visual.rightLabel) ? (
        <View
          style={[
            s.visualMetaRow,
            !visual.leftLabel && s.visualMetaRowEnd,
          ]}
        >
          {visual.leftLabel ? (
            <Text
              style={[
                s.visualMetaText,
                { color: isCompare && visual.leftLabel !== "You" ? pal.muted : pal.ink },
              ]}
              numberOfLines={1}
            >
              {visual.leftLabel}
            </Text>
          ) : null}
          {visual.rightLabel ? (
            <Text
              style={[
                s.visualMetaText,
                { color: isCompare && visual.rightLabel === "You" ? pal.ink : pal.muted },
              ]}
              numberOfLines={1}
            >
              {visual.rightLabel}
            </Text>
          ) : null}
        </View>
      ) : null}
      <View style={[s.visualTrack, { backgroundColor: pal.accentCircleBg }]}>
        {compareDots ? (
          <>
            <Animated.View
              style={[
                s.visualFill,
                {
                  position: "absolute",
                  left: `${startPct}%`,
                  width: animatedSpanWidth,
                  backgroundColor: pal.muted,
                  opacity: 0.45,
                },
              ]}
            />
            {compareDots}
          </>
        ) : (
          <Animated.View
            style={[
              s.visualFill,
              { width: animatedFillWidth, backgroundColor: pal.ctaBg },
            ]}
          />
        )}
      </View>
    </View>
  );
}

function DeckCardContent({
  card,
  isDark,
  isFront = false,
  reduceMotion = false,
  onDismiss,
  onAction,
  onSelectStop,
}: {
  card: HomeDeckCard;
  isDark: boolean;
  isFront?: boolean;
  reduceMotion?: boolean;
  onDismiss?: () => void;
  onAction?: () => void;
  onSelectStop?: (stop: HomeRouteDayStop) => void;
}) {
  const s = useThemedStyles(sThemes);
  const pal = paletteForDeckTone(card.tone, isDark);
  const focusAnim = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      focusAnim.setValue(1);
      return;
    }
    if (!isFront) {
      focusAnim.setValue(0);
      return;
    }
    focusAnim.setValue(0);
    const animation = Animated.timing(focusAnim, {
      toValue: 1,
      duration: 1350,
      easing: Easing.bezier?.(0.35, 0, 0.82, 0.96) ?? Easing.in(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop?.();
  }, [card.id, focusAnim, isFront, reduceMotion]);

  return (
    <View style={s.cardInner}>
      <View style={s.cardTopRow}>
        <View style={[s.cardBadge, { backgroundColor: pal.badgeBg }]}>
          <Text style={[s.cardBadgeText, { color: pal.badgeText }]}>
            {card.badge}
          </Text>
        </View>
        <Pressable
          accessibilityRole={onDismiss ? "button" : "none"}
          accessibilityLabel={onDismiss ? `Dismiss ${card.title} card` : undefined}
          accessible={Boolean(onDismiss)}
          hitSlop={10}
          disabled={!onDismiss}
          onPress={onDismiss}
          style={[s.dismissBtn, { backgroundColor: pal.accentCircleBg }]}
        >
          <Text style={[s.dismissBtnText, { color: pal.accentCircleText }]}>
            ✕
          </Text>
        </Pressable>
      </View>

      <View style={s.cardVisualRow}>
        {card.routeWeek ? (
          <CompactRouteStrip
            stops={card.routeWeek.stops}
            todayIndex={card.routeWeek.todayIndex}
            isDark={isDark}
            focusAnim={focusAnim}
            onSelectStop={onSelectStop}
          />
        ) : card.visual ? (
          <CompactVisualBar visual={card.visual} pal={pal} focusAnim={focusAnim} />
        ) : null}
      </View>

      <View style={s.cardFooter}>
        <Text
          style={[s.cardTitle, { color: pal.ink }]}
          numberOfLines={1}
          accessibilityRole="header"
        >
          {card.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={card.ctaLabel}
          hitSlop={{ top: 6, bottom: 6 }}
          onPress={onAction}
          style={[s.ctaBtn, { backgroundColor: pal.ctaBg }]}
        >
          <Text style={[s.ctaText, { color: pal.ctaText }]}>
            {card.ctaLabel} →
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function HomeDeckSnackbar({
  notice,
  onUndo,
  onExpire,
}: {
  notice: HomeDeckDismissNotice | null;
  onUndo: (record: HomeDeckDismissalRecord) => void;
  onExpire: () => void;
}) {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const { mode } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const s = useThemedStyles(sThemes);
  const isDark = mode === "dark";

  const [baseDurationMs, setBaseDurationMs] = useState(HOME_DECK_UNDO_MS);
  const opacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remainingRef = useRef(HOME_DECK_UNDO_MS);
  const startedAtRef = useRef(0);
  const pausedByInteraction = useRef(false);
  const pausedByBackground = useRef(Boolean(AppState.currentState && AppState.currentState !== "active"));
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    let alive = true;
    const syncAccessibilityTimeout = async () => {
      let next = HOME_DECK_UNDO_MS;
      try {
        const srEnabled = AccessibilityInfo?.isScreenReaderEnabled
          ? await AccessibilityInfo.isScreenReaderEnabled()
          : false;
        if (srEnabled) next = Math.max(next, 12000);
      } catch {
        // Ignore platform query failure
      }
      if (AccessibilityInfo?.getRecommendedTimeoutMillis) {
        try {
          const recommended = await AccessibilityInfo.getRecommendedTimeoutMillis(HOME_DECK_UNDO_MS);
          if (Number.isFinite(recommended) && recommended > next) next = recommended;
        } catch {
          // Ignore platform query failure
        }
      }
      if (alive) setBaseDurationMs(next);
    };
    void syncAccessibilityTimeout();
    const sub = AccessibilityInfo?.addEventListener?.("screenReaderChanged", () => {
      void syncAccessibilityTimeout();
    });
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleTimer = useCallback(() => {
    clearTimer();
    if (!notice || pausedByInteraction.current || pausedByBackground.current) return;
    const wait = Math.max(0, remainingRef.current);
    if (wait === 0) {
      onExpireRef.current();
      return;
    }
    startedAtRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      remainingRef.current = 0;
      onExpireRef.current();
    }, wait);
  }, [clearTimer, notice]);

  const pause = useCallback(
    (source: "interaction" | "app") => {
      if (source === "interaction") pausedByInteraction.current = true;
      else pausedByBackground.current = true;
      if (timerRef.current !== null) {
        clearTimer();
        remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
      }
    },
    [clearTimer],
  );

  const resume = useCallback(
    (source: "interaction" | "app") => {
      if (source === "interaction") pausedByInteraction.current = false;
      else pausedByBackground.current = false;
      scheduleTimer();
    },
    [scheduleTimer],
  );

  useEffect(() => {
    const sub = AppState?.addEventListener?.("change", (nextState) => {
      if (nextState === "active") resume("app");
      else pause("app");
    });
    return () => sub?.remove?.();
  }, [pause, resume]);

  useEffect(() => {
    clearTimer();
    if (!notice) {
      opacity.setValue(0);
      return;
    }
    pausedByInteraction.current = false;
    remainingRef.current = baseDurationMs;
    if (reduceMotion) {
      opacity.setValue(1);
    } else {
      opacity.setValue(0);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
    AccessibilityInfo?.announceForAccessibility?.("Recommendation dismissed");
    scheduleTimer();
    return () => clearTimer();
  }, [baseDurationMs, clearTimer, notice, opacity, reduceMotion, scheduleTimer]);

  if (!notice) return null;
  const bottomOffset =
    Platform.OS === "ios"
      ? Math.max(insets.bottom, 12) + 64
      : Math.max(insets.bottom, 10) + 74;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[s.snackWrap, { bottom: bottomOffset, opacity }]}
    >
      <View
        style={[
          s.snackCard,
          { backgroundColor: isDark ? "#354047" : "#243039" },
        ]}
        onTouchStart={() => pause("interaction")}
        onTouchEnd={() => resume("interaction")}
        onTouchCancel={() => resume("interaction")}
      >
        <AppText
          role="caption"
          accessibilityLiveRegion="polite"
          style={s.snackText}
          numberOfLines={1}
        >
          Recommendation dismissed
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Undo dismiss recommendation"
          hitSlop={8}
          onPressIn={() => pause("interaction")}
          onPressOut={() => resume("interaction")}
          onFocus={() => pause("interaction")}
          onBlur={() => resume("interaction")}
          onPress={() => {
            clearTimer();
            void playCue("selection");
            onUndo(notice.record);
          }}
          style={s.snackUndoBtn}
        >
          <Text style={[s.snackUndoText, { color: c.gold }]}>Undo</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

export function DismissedHomeRecommendations({
  accountKey,
  state,
}: {
  accountKey: string;
  state: CompeteState | null;
}) {
  const c = useThemeColors();
  const s = useThemedStyles(sThemes);
  const { blocks } = useAthleteBlocks();
  const { dismissals, restoreInstance } = useHomeDeckDismissals(accountKey);

  const restorable = useMemo(() => {
    if (!state) return [];
    const now = competeNow(state);
    const hiddenRivalIds = blocks.map((b) => b.id);
    const allCards = buildHomeDeck(state, { now, hiddenRivalIds });
    return restorableHomeDeckDismissals(allCards, dismissals);
  }, [blocks, dismissals, state]);

  if (restorable.length === 0) return null;

  return (
    <View style={s.restorePrefsSection}>
      <SectionHeader title="Dismissed recommendations" />
      <AppText role="caption" secondary>
        Restore recommendations you dismissed on Home while they remain relevant.
      </AppText>
      {restorable.map((item) => (
        <View
          key={item.instanceKey}
          style={[s.restorePrefsRow, { borderBottomColor: c.line }]}
        >
          <View style={s.restorePrefsCopy}>
            <AppText role="nav" secondary numberOfLines={1}>
              {item.badge}
            </AppText>
            <AppText role="label" numberOfLines={1}>
              {item.title}
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Restore ${item.title}`}
            onPress={() => {
              void playCue("selection");
              restoreInstance(item.instanceKey);
            }}
            style={s.restorePill}
          >
            <AppText role="label" style={s.restorePillText}>
              Restore
            </AppText>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

export function HomeDeck({
  accountKey,
  state,
  onOpenTodaySession,
  onOpenActivities,
  onDismissed,
  restoreFocusKey,
}: {
  accountKey: string;
  state: CompeteState;
  onOpenTodaySession: () => void;
  onOpenActivities: (activities: Activity[], title?: string) => void;
  onDismissed?: (record: HomeDeckDismissalRecord) => void;
  restoreFocusKey?: { instanceKey: string; nonce: number } | null;
}) {
  const router = useRouter();
  const { mode } = useAppTheme();
  const s = useThemedStyles(sThemes);
  const reduceMotion = useReducedMotion();
  const { blocks } = useAthleteBlocks();
  const isDark = mode === "dark";

  const now = competeNow(state);
  const { storageKey, dismissals, loaded: dismissedLoaded, dismissInstance, restoreInstance } =
    useHomeDeckDismissals(accountKey);
  useBootLoading(!dismissedLoaded);

  const [activeIndex, setActiveIndex] = useState(0);
  const [internalNotice, setInternalNotice] = useState<HomeDeckDismissNotice | null>(null);
  const swipingRef = useRef(false);
  const dismissalAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const handledRestoreNonce = useRef(-1);

  useEffect(() => {
    swipingRef.current = false;
    handledRestoreNonce.current = -1;
    setActiveIndex(0);
    setInternalNotice(null);
    return () => {
      dismissalAnimation.current?.stop();
      swipingRef.current = false;
    };
  }, [storageKey]);

  const hiddenRivalIds = useMemo(() => blocks.map((b) => b.id), [blocks]);
  const allCards = useMemo(
    () => buildHomeDeck(state, { now, hiddenRivalIds }),
    [state, now, hiddenRivalIds],
  );
  const visibleCards = useMemo(
    () => visibleHomeDeckCards(allCards, dismissals),
    [allCards, dismissals],
  );

  const safeIndex = clampHomeDeckIndex(activeIndex, visibleCards.length);
  const activeCard = visibleCards[safeIndex] ?? null;
  const nextCard =
    safeIndex + 1 < visibleCards.length ? (visibleCards[safeIndex + 1] ?? null) : null;
  const depth2Card =
    safeIndex + 2 < visibleCards.length ? (visibleCards[safeIndex + 2] ?? null) : null;

  useEffect(() => {
    if (!restoreFocusKey || handledRestoreNonce.current === restoreFocusKey.nonce) return;
    const restoredIdx = visibleCards.findIndex(
      (card) => card.instanceKey === restoreFocusKey.instanceKey,
    );
    if (restoredIdx >= 0) {
      handledRestoreNonce.current = restoreFocusKey.nonce;
      swipingRef.current = false;
      setActiveIndex(restoredIdx);
    }
  }, [restoreFocusKey, visibleCards]);

  // Each top card owns its native animation values. Never reset an outgoing view.
  const motion = useMemo(
    () => ({ x: new Animated.Value(0), opacity: new Animated.Value(1) }),
    [storageKey, activeCard?.instanceKey],
  );
  const dragX = motion.x;
  const cardOpacity = motion.opacity;

  const animateCardExit = useCallback(
    (
      direction: "left" | "right",
      currentDx: number,
      velocityX: number,
      onComplete: () => void,
    ) => {
      if (swipingRef.current) return;
      if (reduceMotion) {
        dragX.setValue(0);
        cardOpacity.setValue(1);
        onComplete();
        void playCue("light");
        return;
      }

      // Start the native exit immediately without triggering an intermediate JS re-render
      // so there is zero pause between finger release and the card sweeping away.
      swipingRef.current = true;
      dragX.setValue(currentDx);
      const remaining = Math.max(80, 460 - Math.abs(currentDx));
      const speed = Math.max(0.95, Math.abs(velocityX) * 0.85 + 1.15);
      const duration = Math.max(260, Math.min(420, Math.round(remaining / speed)));

      const animation = Animated.parallel([
        Animated.timing(dragX, {
          toValue: direction === "left" ? -460 : 460,
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(cardOpacity, {
          toValue: 0,
          duration: Math.max(220, duration - 30),
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);
      dismissalAnimation.current = animation;
      animation.start(({ finished }) => {
        swipingRef.current = false;
        if (!finished) return;
        onComplete();
      });
      void playCue("light");
    },
    [cardOpacity, dragX, reduceMotion],
  );

  const dismissCard = useCallback(
    (
      card: HomeDeckCard,
      direction: "left" | "right" = "left",
      currentDx = 0,
      velocityX = 0,
    ) => {
      const nextCount = Math.max(0, visibleCards.length - 1);
      const nextIndex = clampHomeDeckIndex(safeIndex, nextCount);
      animateCardExit(direction, currentDx, velocityX, () => {
        setActiveIndex(nextIndex);
        const record = dismissInstance(card, now.toISOString());
        if (onDismissed) {
          onDismissed(record);
        } else {
          setInternalNotice((prev) => ({ record, nonce: (prev?.nonce ?? 0) + 1 }));
        }
      });
    },
    [animateCardExit, dismissInstance, now, onDismissed, safeIndex, visibleCards.length],
  );

  const stepCard = useCallback(
    (
      direction: "left" | "right",
      currentDx = 0,
      velocityX = 0,
    ) => {
      const nextIndex = stepHomeDeckIndex(safeIndex, direction, visibleCards.length);
      if (nextIndex === null) {
        Animated.spring(dragX, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 5,
        }).start();
        return;
      }
      animateCardExit(direction, currentDx, velocityX, () => {
        setActiveIndex(nextIndex);
      });
    },
    [animateCardExit, dragX, safeIndex, visibleCards.length],
  );

  const stateRef = useRef({ index: safeIndex, count: visibleCards.length });
  stateRef.current = { index: safeIndex, count: visibleCards.length };
  const stepCardRef = useRef(stepCard);
  stepCardRef.current = stepCard;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          !swipingRef.current &&
          stateRef.current.count > 1 &&
          Math.abs(gesture.dx) > 8 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
        onPanResponderMove: (_, gesture) => {
          const { index, count } = stateRef.current;
          const blocked =
            (gesture.dx < 0 && index >= count - 1) ||
            (gesture.dx > 0 && index <= 0);
          dragX.setValue(blocked ? gesture.dx * 0.22 : gesture.dx);
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, gesture) => {
          const velocityDir =
            Math.abs(gesture.vx) >= 0.45 && Math.abs(gesture.dx) >= 18
              ? (gesture.vx < 0 ? "left" : "right")
              : null;
          const decision = shouldSwipeDismiss(gesture.dx, gesture.dy, 48) ?? velocityDir;
          if (decision) {
            stepCardRef.current(decision, gesture.dx, gesture.vx);
          } else {
            Animated.spring(dragX, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 5,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(dragX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [dragX],
  );

  const handleCardAction = (card: HomeDeckCard) => {
    void playCue("light");
    if (card.action.type === "open-today-session") {
      onOpenTodaySession();
    } else {
      router.push(card.action.href as never);
    }
  };

  const handleRouteStopPress = (stop: HomeRouteDayStop) => {
    void playCue("light");
    if (stop.status === "today-open" || stop.status === "today-logged") {
      onOpenTodaySession();
      return;
    }
    if (stop.activityIds.length > 0) {
      const ids = new Set(stop.activityIds);
      const dayActivities = state.activities.filter((a) => ids.has(a.id));
      if (dayActivities.length > 0) {
        onOpenActivities(dayActivities, stop.dateLabel);
      }
    }
  };

  const depth1TranslateY = dragX.interpolate({
    inputRange: [-180, 0, 180],
    outputRange: [0, 6, 0],
    extrapolate: "clamp",
  });
  const depth1Opacity = dragX.interpolate({
    inputRange: [-180, 0, 180],
    outputRange: [1, 0.95, 1],
    extrapolate: "clamp",
  });
  const depth2TranslateY = dragX.interpolate({
    inputRange: [-180, 0, 180],
    outputRange: [6, 12, 6],
    extrapolate: "clamp",
  });
  const depth2Opacity = dragX.interpolate({
    inputRange: [-180, 0, 180],
    outputRange: [0.95, 0.7, 0.95],
    extrapolate: "clamp",
  });

  const stageHeight = CARD_HEIGHT + (depth2Card ? 12 : nextCard ? 6 : 0);

  return (
    <>
      {activeCard ? (
        <View style={s.section} accessibilityLabel="Recommendations">
          <View style={s.deckWrapper}>
            <View style={[s.stackStage, { height: stageHeight }]}>
              {/* Depth 2 Card */}
              {depth2Card && (
                <Animated.View
                  key={`depth2-${depth2Card.instanceKey}`}
                  pointerEvents="none"
                  accessible={false}
                  style={[
                    s.deckCard,
                    s.cardDepth2,
                    {
                      backgroundColor: paletteForDeckTone(depth2Card.tone, isDark).bg,
                      borderColor: paletteForDeckTone(depth2Card.tone, isDark).border,
                      opacity: depth2Opacity,
                      transform: [{ translateY: depth2TranslateY }],
                    },
                  ]}
                >
                  <DeckCardContent card={depth2Card} isDark={isDark} reduceMotion={reduceMotion} />
                </Animated.View>
              )}

              {nextCard && (
                <Animated.View
                  key={`depth1-${nextCard.instanceKey}`}
                  pointerEvents="none"
                  accessible={false}
                  style={[
                    s.deckCard,
                    s.cardDepth1,
                    {
                      backgroundColor: paletteForDeckTone(nextCard.tone, isDark).bg,
                      borderColor: paletteForDeckTone(nextCard.tone, isDark).border,
                      opacity: depth1Opacity,
                      transform: [{ translateY: depth1TranslateY }],
                    },
                  ]}
                >
                  <DeckCardContent card={nextCard} isDark={isDark} reduceMotion={reduceMotion} />
                </Animated.View>
              )}

              {/* Top Card: Active Animated Swipable Card */}
              {(() => {
                const pal = paletteForDeckTone(activeCard.tone, isDark);
                const rotate = dragX.interpolate({
                  inputRange: [-240, 0, 240],
                  outputRange: ["-5deg", "0deg", "5deg"],
                  extrapolate: "clamp",
                });

                return (
                  <Animated.View
                    key={`${storageKey}:${activeCard.instanceKey}`}
                    {...panResponder.panHandlers}
                    pointerEvents="auto"
                    accessibilityActions={[
                      ...(safeIndex < visibleCards.length - 1
                        ? [{ name: "increment", label: "Next recommendation" }]
                        : []),
                      ...(safeIndex > 0
                        ? [{ name: "decrement", label: "Previous recommendation" }]
                        : []),
                    ]}
                    onAccessibilityAction={(event) => {
                      if (event.nativeEvent.actionName === "increment") {
                        stepCard("left");
                      } else if (event.nativeEvent.actionName === "decrement") {
                        stepCard("right");
                      }
                    }}
                    style={[
                      s.deckCard,
                      s.cardTop,
                      {
                        backgroundColor: pal.bg,
                        borderColor: pal.border,
                        opacity: cardOpacity,
                        transform: [{ translateX: dragX }, { rotate }],
                      },
                    ]}
                  >
                    <DeckCardContent
                      card={activeCard}
                      isDark={isDark}
                      isFront
                      reduceMotion={reduceMotion}
                      onDismiss={() => dismissCard(activeCard, "left", 0)}
                      onAction={() => handleCardAction(activeCard)}
                      onSelectStop={handleRouteStopPress}
                    />
                  </Animated.View>
                );
              })()}
            </View>
            {visibleCards.length > 1 && (
              <View style={s.stackDots}>
                {visibleCards.map((card, index) => {
                  const selected = index === safeIndex;
                  return (
                    <Pressable
                      key={card.instanceKey}
                      accessibilityRole="button"
                      accessibilityLabel={`Recommendation ${index + 1} of ${visibleCards.length}`}
                      accessibilityState={{ selected }}
                      onPress={() => {
                        if (swipingRef.current) return;
                        void playCue("selection");
                        setActiveIndex(index);
                      }}
                      style={s.stackDotBtn}
                    >
                      <View
                        style={[
                          s.stackDot,
                          selected ? s.stackDotActive : s.stackDotInactive,
                        ]}
                      />
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      ) : null}
      {!onDismissed && (
        <HomeDeckSnackbar
          notice={internalNotice}
          onUndo={(record) => {
            restoreInstance(record.instanceKey);
            const updatedVisible = visibleHomeDeckCards(
              allCards,
              dismissals.filter((d) => d.instanceKey !== record.instanceKey),
            );
            const restoredIdx = updatedVisible.findIndex(
              (c) => c.instanceKey === record.instanceKey,
            );
            if (restoredIdx >= 0) setActiveIndex(restoredIdx);
            setInternalNotice(null);
            AccessibilityInfo?.announceForAccessibility?.(`${record.title} restored`);
          }}
          onExpire={() => setInternalNotice(null)}
        />
      )}
    </>
  );
}

const sThemes = createThemedStyles((c) => ({
  section: {
    gap: 10,
  },
  restorePill: {
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minHeight: 30,
    justifyContent: "center",
  },
  restorePillText: {
    color: c.ink,
  },
  deckWrapper: {
    gap: 6,
  },
  stackDots: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    height: 28,
  },
  stackDotBtn: {
    width: 22,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  stackDot: {
    height: 5,
    borderRadius: 2.5,
  },
  stackDotActive: {
    width: 15,
    backgroundColor: c.gold,
  },
  stackDotInactive: {
    width: 5,
    backgroundColor: c.brandSilver,
    opacity: 0.65,
  },
  snackWrap: {
    position: "absolute",
    left: 18,
    right: 18,
    zIndex: 80,
    alignItems: "center",
  },
  snackCard: {
    width: "100%",
    maxWidth: 560,
    borderRadius: 15,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 6,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    ...cardElevationStyle(c),
  },
  snackText: {
    color: "#ffffff",
    flex: 1,
  },
  snackUndoBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  snackUndoText: {
    ...textStyle("label"),
  },
  restorePrefsSection: {
    gap: 10,
  },
  restorePrefsRow: {
    minHeight: 60,
    paddingVertical: 8,
    borderBottomWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  restorePrefsCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  stackStage: {
    position: "relative",
    height: CARD_HEIGHT + 12,
  },
  deckCard: {
    height: CARD_HEIGHT,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    ...cardElevationStyle(c),
  },
  cardTop: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    zIndex: 3,
  },
  cardDepth1: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    zIndex: 2,
  },
  cardDepth2: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    zIndex: 1,
  },
  cardInner: {
    flex: 1,
    justifyContent: "space-between",
    gap: 6,
  },
  cardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 26,
  },
  cardBadge: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  cardBadgeText: {
    ...textStyle("nav"),
  },
  dismissBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  dismissBtnText: {
    ...textStyle("caption"),
  },
  cardVisualRow: {
    justifyContent: "center",
  },
  cardTitle: {
    ...textStyle("heading"),
    flex: 1,
    minWidth: 0,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  ctaBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    minHeight: 32,
    flexShrink: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  ctaText: {
    ...textStyle("nav"),
  },
  routeStripWrap: {
    position: "relative",
    paddingTop: 6,
    paddingBottom: 2,
    justifyContent: "center",
  },
  routeTrackLine: {
    position: "absolute",
    left: 12,
    right: 12,
    top: 14,
    height: 2,
    borderRadius: 1,
  },
  routeStopsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  routeStopCol: {
    alignItems: "center",
    gap: 2,
    minWidth: 26,
  },
  routeNodeCircle: {
    width: 17,
    height: 17,
    borderRadius: 8.5,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  routeNodeCheckOverlay: {
    position: "absolute",
    top: -1.5,
    right: -1.5,
    bottom: -1.5,
    left: -1.5,
    borderRadius: 8.5,
    alignItems: "center",
    justifyContent: "center",
  },
  routeNodeToday: {
    backgroundColor: "#f48c72",
  },
  routeNodeEmpty: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
  },
  routeNodeGlyph: {
    ...textStyle("nav"),
  },
  routeDayLetter: {
    ...textStyle("nav"),
    color: c.muted,
  },
  routeDayLetterToday: {
    color: c.ink,
  },
  caughtUpRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 2,
    paddingHorizontal: 2,
    minHeight: 30,
  },
  visualWrap: {
    gap: 5,
    paddingTop: 6,
    paddingBottom: 2,
  },
  visualMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  visualMetaRowEnd: {
    justifyContent: "flex-end",
  },
  visualMetaText: {
    ...textStyle("nav"),
    flexShrink: 1,
  },
  visualTrack: {
    height: 6,
    borderRadius: 999,
    position: "relative",
    justifyContent: "center",
  },
  visualFill: {
    height: 6,
    borderRadius: 999,
  },
  visualMarker: {
    position: "absolute",
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    marginLeft: -5,
    top: -2,
  },
  visualYouDot: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    marginLeft: -6,
    top: -3,
  },
}));
