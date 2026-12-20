import {
  buildHomeDeck,
  competeNow,
  HOME_DECK_INDICATOR,
  HOME_DECK_RESET_TIMEOUT_MS,
  homeDeckActiveSlot,
  homeDeckDismissStorageKey,
  paletteForDeckTone,
  parseDismissedKeys,
  serializeDismissedKeys,
  shouldSwipeDismiss,
  visibleHomeDeckCards,
  type Activity,
  type CompeteState,
  type HomeDeckCard,
  type HomeDeckCardVisual,
  type HomeRouteDayStop,
} from "@fitness-battle/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  PanResponder,
  Pressable,
  Text,
  View,
} from "react-native";
import { useAthleteBlocks } from "../lib/athlete-blocks";
import { playCue } from "../lib/haptics";
import { cardElevationStyle, createThemedStyles, useAppTheme, useThemedStyles } from "../theme";
import { useBootLoading } from "../ui/boot-readiness";
import { AppText, textStyle } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";

const CARD_HEIGHT = 152;
const memoryDismissed = new Map<string, string[]>();
const sessionExpired = new Set<string>();

export function clearMemoryHomeDeckDismissals() {
  memoryDismissed.clear();
  sessionExpired.clear();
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
  }, [card.instanceKey, focusAnim, isFront, reduceMotion]);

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

export function HomeDeck({
  accountKey,
  state,
  onOpenTodaySession,
  onOpenActivities,
}: {
  accountKey: string;
  state: CompeteState;
  onOpenTodaySession: () => void;
  onOpenActivities: (activities: Activity[], title?: string) => void;
}) {
  const router = useRouter();
  const { mode } = useAppTheme();
  const s = useThemedStyles(sThemes);
  const reduceMotion = useReducedMotion();
  const { blocks } = useAthleteBlocks();
  const isDark = mode === "dark";

  const now = competeNow(state);
  const storageKey = homeDeckDismissStorageKey(accountKey);
  const [dismissedKeys, setDismissedKeys] = useState<string[]>(() => memoryDismissed.get(storageKey) ?? []);
  const [dismissedLoaded, setDismissedLoaded] = useState(() => memoryDismissed.has(storageKey));
  const [hiddenForSession, setHiddenForSession] = useState(() => sessionExpired.has(storageKey));
  useBootLoading(!dismissedLoaded, "home-deck-dismissals");

  const swipingRef = useRef(false);
  const dismissalAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const pillStep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let alive = true;
    swipingRef.current = false;
    setHiddenForSession(sessionExpired.has(storageKey));

    const cached = memoryDismissed.get(storageKey);
    if (cached) {
      setDismissedKeys(cached);
      setDismissedLoaded(true);
    } else {
      setDismissedLoaded(false);
      AsyncStorage.getItem(storageKey)
        .then((raw) => {
          if (!alive) return;
          const parsed = parseDismissedKeys(raw);
          memoryDismissed.set(storageKey, parsed);
          setDismissedKeys(parsed);
          setDismissedLoaded(true);
        })
        .catch(() => {
          if (alive) setDismissedLoaded(true);
        });
    }

    return () => {
      alive = false;
      dismissalAnimation.current?.stop();
      swipingRef.current = false;
    };
  }, [storageKey]);

  const updateDismissed = useCallback(
    (updater: (prev: string[]) => string[]) => {
      setDismissedKeys((prev) => {
        const next = updater(prev);
        memoryDismissed.set(storageKey, next);
        void AsyncStorage.setItem(storageKey, serializeDismissedKeys(next)).catch(() => {});
        return next;
      });
    },
    [storageKey],
  );

  const hiddenRivalIds = useMemo(() => blocks.map((b) => b.id), [blocks]);
  const allCards = useMemo(
    () => buildHomeDeck(state, { now, hiddenRivalIds }),
    [state, now, hiddenRivalIds],
  );
  const visibleCards = useMemo(
    () => visibleHomeDeckCards(allCards, dismissedKeys),
    [allCards, dismissedKeys],
  );

  const activeCard = visibleCards[0] ?? null;
  const nextCard = visibleCards[1] ?? null;
  const depth2Card = visibleCards[2] ?? null;
  const totalSlots = allCards.length;
  const activeSlot = homeDeckActiveSlot(allCards, activeCard);

  useEffect(() => {
    if (!swipingRef.current) {
      pillStep.setValue(activeSlot);
    }
  }, [activeSlot, pillStep, storageKey]);

  const isCaughtUp = dismissedLoaded && totalSlots > 0 && !activeCard && !hiddenForSession;
  useEffect(() => {
    if (!isCaughtUp) return;
    const timer = setTimeout(() => {
      sessionExpired.add(storageKey);
      setHiddenForSession(true);
    }, HOME_DECK_RESET_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isCaughtUp, storageKey]);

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
      nextSlot: number,
      onComplete: () => void,
    ) => {
      if (swipingRef.current) return;
      if (reduceMotion) {
        dragX.setValue(0);
        cardOpacity.setValue(1);
        pillStep.setValue(nextSlot);
        onComplete();
        void playCue("light");
        return;
      }

      // Start the native exit immediately without triggering an intermediate JS re-render
      // so there is zero pause between finger release and the card sweeping away.
      swipingRef.current = true;
      dragX.setValue(currentDx);
      const remaining = Math.max(60, 460 - Math.abs(currentDx));
      const speed = Math.max(1.8, Math.abs(velocityX) * 1.15 + 2.2);
      const duration = Math.max(120, Math.min(185, Math.round(remaining / speed)));

      const animation = Animated.parallel([
        Animated.timing(dragX, {
          toValue: direction === "left" ? -460 : 460,
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(cardOpacity, {
          toValue: 0,
          duration: Math.max(100, duration - 20),
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(pillStep, {
          toValue: nextSlot,
          duration,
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
    [cardOpacity, dragX, pillStep, reduceMotion],
  );

  const dismissCard = useCallback(
    (
      card: HomeDeckCard,
      direction: "left" | "right" = "left",
      currentDx = 0,
      velocityX = 0,
    ) => {
      const nextSlot = Math.min(Math.max(0, totalSlots - 1), activeSlot + 1);
      animateCardExit(direction, currentDx, velocityX, nextSlot, () => {
        updateDismissed((prev) =>
          prev.includes(card.instanceKey) ? prev : [...prev, card.instanceKey],
        );
      });
    },
    [activeSlot, animateCardExit, totalSlots, updateDismissed],
  );

  const resetDeck = useCallback(() => {
    void playCue("selection");
    sessionExpired.delete(storageKey);
    setHiddenForSession(false);
    pillStep.setValue(0);
    updateDismissed(() => []);
  }, [pillStep, storageKey, updateDismissed]);

  const activeRef = useRef({ card: activeCard, slot: activeSlot, max: Math.max(0, totalSlots - 1) });
  activeRef.current = { card: activeCard, slot: activeSlot, max: Math.max(0, totalSlots - 1) };
  const dismissCardRef = useRef(dismissCard);
  dismissCardRef.current = dismissCard;

  const panResponder = useMemo(() => {
    const snapBack = () => {
      Animated.parallel([
        Animated.spring(dragX, {
          toValue: 0,
          useNativeDriver: true,
          speed: 22,
          bounciness: 3,
        }),
        Animated.timing(pillStep, {
          toValue: activeRef.current.slot,
          duration: 140,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) =>
        !swipingRef.current &&
        Boolean(activeRef.current.card) &&
        Math.abs(gesture.dx) > 6 &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.1,
      onPanResponderMove: (_, gesture) => {
        const { slot, max } = activeRef.current;
        dragX.setValue(gesture.dx);
        if (slot < max) {
          pillStep.setValue(slot + Math.min(1, Math.abs(gesture.dx) / 140));
        }
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, gesture) => {
        const velocityDir =
          Math.abs(gesture.vx) >= 0.35 && Math.abs(gesture.dx) >= 16
            ? (gesture.vx < 0 ? "left" : "right")
            : null;
        const decision = shouldSwipeDismiss(gesture.dx, gesture.dy, 42) ?? velocityDir;
        if (decision && activeRef.current.card) {
          dismissCardRef.current(activeRef.current.card, decision, gesture.dx, gesture.vx);
        } else {
          snapBack();
        }
      },
      onPanResponderTerminate: snapBack,
    });
  }, [dragX, pillStep]);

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

  if (hiddenForSession || totalSlots === 0) return null;

  const pillTranslateX = pillStep.interpolate({
    inputRange: [0, Math.max(1, totalSlots - 1)],
    outputRange: [0, Math.max(1, totalSlots - 1) * HOME_DECK_INDICATOR.step],
    extrapolate: "clamp",
  });

  return (
    <View style={s.section} accessibilityLabel="Recommendations">
      {activeCard ? (
        <View style={s.deckWrapper}>
          <View style={s.stackStage}>
            {[
              { card: depth2Card, zIndex: 1, keyPrefix: "depth2", opacity: depth2Opacity, translateY: depth2TranslateY },
              { card: nextCard, zIndex: 2, keyPrefix: "depth1", opacity: depth1Opacity, translateY: depth1TranslateY },
            ].map(({ card, zIndex, keyPrefix, opacity, translateY }) => {
              if (!card) return null;
              const backPal = paletteForDeckTone(card.tone, isDark);
              return (
                <Animated.View
                  key={`${keyPrefix}-${card.instanceKey}`}
                  pointerEvents="none"
                  accessible={false}
                  style={[
                    s.deckCard,
                    s.cardLayer,
                    {
                      zIndex,
                      backgroundColor: backPal.bg,
                      borderColor: backPal.border,
                      opacity,
                      transform: [{ translateY }],
                    },
                  ]}
                >
                  <DeckCardContent card={card} isDark={isDark} reduceMotion={reduceMotion} />
                </Animated.View>
              );
            })}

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
                  accessibilityActions={[{ name: "dismiss", label: "Dismiss recommendation" }]}
                  onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === "dismiss") {
                      dismissCard(activeCard, "left", 0);
                    }
                  }}
                  style={[
                    s.deckCard,
                    s.cardLayer,
                    {
                      zIndex: 3,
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
          {totalSlots > 1 && (
            <View
              style={s.stackDots}
              accessible
              accessibilityLabel={`Recommendation ${activeSlot + 1} of ${totalSlots}`}
            >
              <View
                style={[
                  s.dotsTrack,
                  {
                    width:
                      HOME_DECK_INDICATOR.pillWidth +
                      (totalSlots - 1) * HOME_DECK_INDICATOR.step,
                  },
                ]}
              >
                {allCards.map((card, index) => (
                  <View
                    key={card.instanceKey}
                    style={[
                      s.stackDot,
                      {
                        left:
                          (HOME_DECK_INDICATOR.pillWidth - HOME_DECK_INDICATOR.dotSize) / 2 +
                          index * HOME_DECK_INDICATOR.step,
                      },
                    ]}
                  />
                ))}
                <Animated.View
                  style={[
                    s.stackPill,
                    { transform: [{ translateX: pillTranslateX }] },
                  ]}
                />
              </View>
            </View>
          )}
        </View>
      ) : (
        <View style={s.caughtUpRow}>
          <AppText role="caption" secondary>
            You’re all caught up.
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset recommendations"
            hitSlop={8}
            onPress={resetDeck}
            style={s.restorePill}
          >
            <AppText role="label" style={s.restorePillText}>
              Reset
            </AppText>
          </Pressable>
        </View>
      )}
    </View>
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
    justifyContent: "center",
    alignItems: "center",
    height: 28,
  },
  dotsTrack: {
    position: "relative",
    height: HOME_DECK_INDICATOR.dotSize,
  },
  stackDot: {
    position: "absolute",
    top: 0,
    width: HOME_DECK_INDICATOR.dotSize,
    height: HOME_DECK_INDICATOR.dotSize,
    borderRadius: HOME_DECK_INDICATOR.dotSize / 2,
    backgroundColor: c.brandSilver,
    opacity: 0.65,
  },
  stackPill: {
    position: "absolute",
    top: 0,
    left: 0,
    width: HOME_DECK_INDICATOR.pillWidth,
    height: HOME_DECK_INDICATOR.dotSize,
    borderRadius: HOME_DECK_INDICATOR.dotSize / 2,
    backgroundColor: c.gold,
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
  cardLayer: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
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
