"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  buildHomeDeck,
  competeNow,
  HOME_DECK_INDICATOR,
  HOME_DECK_RESET_TIMEOUT_MS,
  homeDeckActiveSlot,
  homeDeckDismissStorageKey,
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
import { playCue } from "@/lib/haptics";
import { AppHeading, AppText } from "@/ui/section";
import "./home-deck.css";

const sessionExpired = new Set<string>();

export function clearSessionHomeDeckDismissals() {
  sessionExpired.clear();
}

function readDismissedKeys(storageKey: string): string[] {
  try {
    return typeof localStorage === "undefined"
      ? []
      : parseDismissedKeys(localStorage.getItem(storageKey));
  } catch {
    return [];
  }
}

function writeDismissedKeys(storageKey: string, keys: readonly string[]) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(storageKey, serializeDismissedKeys(keys));
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

function CompactRouteStrip({
  stops,
  todayIndex,
  onSelectStop,
}: {
  stops: HomeRouteDayStop[];
  todayIndex: number;
  onSelectStop?: (stop: HomeRouteDayStop) => void;
}) {
  const trackPct = Math.round((Math.max(0, Math.min(6, todayIndex)) / 6) * 100);
  return (
    <div className="home-route-strip-wrap" aria-label="Weekly route progress">
      <div className="home-route-track">
        <span
          className="home-route-track-fill"
          style={{ "--track-pct": `${trackPct}%` } as CSSProperties}
        />
      </div>
      <div className="home-route-nodes">
        {stops.map((stop) => {
          const isToday =
            stop.status === "today-open" || stop.status === "today-logged";
          const isLogged =
            stop.status === "logged" || stop.status === "today-logged";
          const interactive = Boolean(onSelectStop) && (isToday || isLogged);

          return (
            <button
              key={stop.day}
              type="button"
              disabled={!interactive}
              onClick={() => onSelectStop?.(stop)}
              style={{ "--stop-index": stop.index } as CSSProperties}
              className={`home-route-node-col${isToday ? " is-today" : ""}${
                isLogged ? " is-logged" : ""
              }`}
              aria-label={`${stop.weekdayShort}: ${
                isLogged
                  ? `${stop.volumeLabel ?? "session"} logged`
                  : isToday
                    ? "today"
                    : "no session"
              }`}
            >
              <span className="home-route-node-circle">
                {!isLogged ? (isToday ? "→" : "·") : null}
                {isLogged ? <span className="home-route-node-fill">✓</span> : null}
              </span>
              <span className="home-route-node-day">
                {stop.weekdayShort.slice(0, 1)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CompactVisualBar({ visual }: { visual: HomeDeckCardVisual }) {
  const fillPct = Math.round(Math.max(0, Math.min(1, visual.primaryFraction)) * 100);
  const isCompare = visual.mode === "compare" && visual.markerFraction != null;
  const markerPct =
    visual.markerFraction == null
      ? null
      : Math.round(Math.max(0.06, Math.min(0.94, visual.markerFraction)) * 100);
  const startPct = isCompare && markerPct != null ? Math.min(fillPct, markerPct) : 0;
  const spanWidthPct = isCompare && markerPct != null ? Math.abs(fillPct - markerPct) : fillPct;
  const youLeads = markerPct != null && fillPct > markerPct;
  const rivalLeads = markerPct != null && markerPct > fillPct;

  return (
    <div className="home-deck-visual">
      {(visual.leftLabel || visual.rightLabel) && (
        <div className={`home-deck-visual-meta${!visual.leftLabel ? " is-end" : ""}`}>
          {visual.leftLabel ? (
            <span className={isCompare && visual.leftLabel !== "You" ? "is-muted" : undefined}>
              {visual.leftLabel}
            </span>
          ) : null}
          {visual.rightLabel ? (
            <span className={isCompare && visual.rightLabel === "You" ? undefined : "is-muted"}>
              {visual.rightLabel}
            </span>
          ) : null}
        </div>
      )}
      <div className="home-deck-visual-track">
        {isCompare && markerPct != null ? (
          <>
            <span
              className="home-deck-visual-span"
              style={
                {
                  "--start-left": `${startPct}%`,
                  "--span-width": `${spanWidthPct}%`,
                } as CSSProperties
              }
            />
            <span
              className={`home-deck-visual-marker${rivalLeads ? " is-leader" : ""}`}
              style={
                rivalLeads
                  ? ({ "--start-left": `${startPct}%`, "--end-left": `${markerPct}%` } as CSSProperties)
                  : { left: `${markerPct}%` }
              }
            />
            <span
              className={`home-deck-visual-you${youLeads ? " is-leader" : ""}`}
              style={
                youLeads
                  ? ({ "--start-left": `${startPct}%`, "--end-left": `${fillPct}%` } as CSSProperties)
                  : { left: `${fillPct}%` }
              }
            />
          </>
        ) : (
          <span
            className="home-deck-visual-fill"
            style={{ "--fill-pct": `${fillPct}%` } as CSSProperties}
          />
        )}
      </div>
    </div>
  );
}

function DeckCardContent({
  card,
  onDismiss,
  onAction,
  onSelectStop,
}: {
  card: HomeDeckCard;
  onDismiss?: () => void;
  onAction?: () => void;
  onSelectStop?: (stop: HomeRouteDayStop) => void;
}) {
  return (
    <div className="home-deck-card-inner">
      <div className="home-deck-card-top">
        <span className="home-deck-badge">{card.badge}</span>
        <button
          type="button"
          className="home-deck-dismiss"
          aria-label={onDismiss ? `Dismiss ${card.title} card` : undefined}
          aria-hidden={!onDismiss}
          tabIndex={onDismiss ? 0 : -1}
          disabled={!onDismiss}
          onClick={onDismiss}
        >
          ✕
        </button>
      </div>

      <div className="home-deck-card-visual">
        {card.routeWeek ? (
          <CompactRouteStrip
            stops={card.routeWeek.stops}
            todayIndex={card.routeWeek.todayIndex}
            onSelectStop={onSelectStop}
          />
        ) : card.visual ? (
          <CompactVisualBar visual={card.visual} />
        ) : null}
      </div>

      <div className="home-deck-card-footer">
        <AppHeading level={3} role="heading" className="home-deck-title">
          {card.title}
        </AppHeading>
        <button
          type="button"
          className="home-deck-cta"
          onClick={onAction}
        >
          {card.ctaLabel} →
        </button>
      </div>
    </div>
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
  const now = competeNow(state);
  const storageKey = homeDeckDismissStorageKey(accountKey);

  const [dismissedKeys, setDismissedKeys] = useState<string[]>([]);
  const [hiddenForSession, setHiddenForSession] = useState(() => sessionExpired.has(storageKey));
  const [dragOffset, setDragOffset] = useState(0);
  const [dismissing, setDismissing] = useState<{
    instanceKey: string;
    direction: "left" | "right";
  } | null>(null);

  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDismissedKeys(readDismissedKeys(storageKey));
    setHiddenForSession(sessionExpired.has(storageKey));
    setDismissing(null);
    setDragOffset(0);
    return () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, [storageKey]);

  const updateDismissed = useCallback(
    (updater: (prev: string[]) => string[]) => {
      setDismissedKeys((prev) => {
        const next = updater(prev);
        writeDismissedKeys(storageKey, next);
        return next;
      });
    },
    [storageKey],
  );

  const dragStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(
    null,
  );
  const suppressClickRef = useRef(false);

  const allCards = useMemo(() => buildHomeDeck(state, { now }), [state, now]);
  const visibleCards = useMemo(
    () => visibleHomeDeckCards(allCards, dismissedKeys),
    [allCards, dismissedKeys],
  );
  const activeCard = visibleCards[0] ?? null;
  const nextCard = visibleCards[1] ?? null;
  const depth2Card = visibleCards[2] ?? null;
  const totalSlots = allCards.length;
  const activeSlot = homeDeckActiveSlot(allCards, activeCard);

  const isCaughtUp = totalSlots > 0 && !activeCard && !hiddenForSession;
  useEffect(() => {
    if (!isCaughtUp) return;
    const timer = setTimeout(() => {
      sessionExpired.add(storageKey);
      setHiddenForSession(true);
    }, HOME_DECK_RESET_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isCaughtUp, storageKey]);

  const runExit = useCallback(
    (instanceKey: string, direction: "left" | "right", onComplete: () => void) => {
      if (dismissing) return;
      void playCue("light");
      setDismissing({ instanceKey, direction });
      dismissTimer.current = setTimeout(() => {
        setDragOffset(0);
        onComplete();
      }, 180);
    },
    [dismissing],
  );

  const dismissCard = useCallback(
    (
      card: HomeDeckCard,
      direction: "left" | "right" = "left",
    ) => {
      runExit(card.instanceKey, direction, () => {
        updateDismissed((prev) =>
          prev.includes(card.instanceKey) ? prev : [...prev, card.instanceKey],
        );
      });
    },
    [runExit, updateDismissed],
  );

  const resetDeck = useCallback(() => {
    void playCue("selection");
    sessionExpired.delete(storageKey);
    setHiddenForSession(false);
    updateDismissed(() => []);
    queueMicrotask(() => stageRef.current?.focus());
  }, [storageKey, updateDismissed]);

  useLayoutEffect(() => {
    if (dismissing && activeCard?.instanceKey !== dismissing.instanceKey) setDismissing(null);
  }, [activeCard?.instanceKey, dismissing]);

  const handleCardAction = (card: HomeDeckCard) => {
    void playCue("light");
    if (card.action.type === "open-today-session") {
      onOpenTodaySession();
    } else {
      router.push(card.action.href);
    }
  };

  const handleRouteStopSelect = (stop: HomeRouteDayStop) => {
    void playCue("light");
    if (stop.status === "today-open" || stop.status === "today-logged") {
      onOpenTodaySession();
      return;
    }
    if (stop.activityIds.length > 0) {
      const ids = new Set(stop.activityIds);
      const found = state.activities.filter((a) => ids.has(a.id));
      if (found.length > 0) onOpenActivities(found, stop.dateLabel);
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || dismissing) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a")) return;
    suppressClickRef.current = false;
    dragStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy) * 1.1) {
      setDragOffset(dx);
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || !activeCard) {
      setDragOffset(0);
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const decision = shouldSwipeDismiss(dx, dy, 42);
    if (decision) {
      suppressClickRef.current = true;
      dismissCard(activeCard, decision);
    } else {
      setDragOffset(0);
    }
  };

  const onStageKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!activeCard) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      dismissCard(activeCard, "left");
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      dismissCard(activeCard, "right");
    }
  };

  if (hiddenForSession || totalSlots === 0) return null;

  const maxSlot = Math.max(0, totalSlots - 1);
  const nextSlot = Math.min(maxSlot, activeSlot + 1);
  const dragProgress = dismissing ? 1 : Math.min(1, Math.abs(dragOffset) / 140);
  const pillSlot = activeSlot + dragProgress * (nextSlot - activeSlot);

  return (
    <section className="home-deck-section" aria-label="Recommendations">
      {activeCard ? (
        <div className="home-deck-wrapper">
          <div
            ref={stageRef}
            tabIndex={0}
            aria-label="Recommendations carousel. Swipe or press left and right arrow keys to dismiss."
            className={`home-deck-stage${dismissing ? " is-dismissing" : ""}`}
            onKeyDown={onStageKeyDown}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              dragStartRef.current = null;
              setDragOffset(0);
            }}
            onClickCapture={(e) => {
              if (suppressClickRef.current) {
                e.preventDefault();
                e.stopPropagation();
                suppressClickRef.current = false;
              }
            }}
          >
            {depth2Card && (
              <div
                key={`depth2-${depth2Card.instanceKey}`}
                aria-hidden="true"
                className={`home-deck-card depth-2 tone-${depth2Card.tone}`}
              />
            )}

            {nextCard && (
              <div
                key={`depth1-${nextCard.instanceKey}`}
                aria-hidden="true"
                className={`home-deck-card depth-1 tone-${nextCard.tone}`}
              >
                <DeckCardContent card={nextCard} />
              </div>
            )}

            <article
              key={`top-${activeCard.instanceKey}`}
              className={`home-deck-card depth-0 is-front tone-${activeCard.tone}${
                dismissing?.instanceKey === activeCard.instanceKey
                  ? ` is-dismissing dismiss-${dismissing.direction}`
                  : ""
              }`}
              style={
                dismissing?.instanceKey === activeCard.instanceKey
                  ? undefined
                  : dragOffset !== 0
                  ? {
                      transform: `translateX(${dragOffset.toFixed(1)}px) rotate(${(
                        dragOffset * 0.018
                      ).toFixed(2)}deg)`,
                      transition: "none",
                    }
                  : undefined
              }
            >
              <DeckCardContent
                card={activeCard}
                onDismiss={() => dismissCard(activeCard, "left")}
                onAction={() => handleCardAction(activeCard)}
                onSelectStop={handleRouteStopSelect}
              />
            </article>
          </div>
          {totalSlots > 1 && (
            <div
              className="home-deck-dots"
              role="img"
              aria-label={`Recommendation ${activeSlot + 1} of ${totalSlots}`}
            >
              <div
                className="home-deck-dots-track"
                style={{
                  width:
                    HOME_DECK_INDICATOR.pillWidth + maxSlot * HOME_DECK_INDICATOR.step,
                }}
              >
                {allCards.map((card, index) => (
                  <span
                    key={card.instanceKey}
                    className="home-deck-dot"
                    style={{
                      left:
                        (HOME_DECK_INDICATOR.pillWidth - HOME_DECK_INDICATOR.dotSize) / 2 +
                        index * HOME_DECK_INDICATOR.step,
                    }}
                  />
                ))}
                <span
                  className="home-deck-pill"
                  style={{
                    transform: `translateX(${(pillSlot * HOME_DECK_INDICATOR.step).toFixed(2)}px)`,
                    transition: dragOffset !== 0 ? "none" : undefined,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="home-deck-caught-up">
          <AppText role="caption" secondary>You’re all caught up.</AppText>
          <button
            type="button"
            className="home-deck-reset"
            aria-label="Reset recommendations"
            onClick={resetDeck}
          >
            Reset
          </button>
        </div>
      )}
    </section>
  );
}
