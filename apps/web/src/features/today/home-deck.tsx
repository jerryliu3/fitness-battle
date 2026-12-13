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
  clampHomeDeckIndex,
  competeNow,
  HOME_DECK_UNDO_MS,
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
import { playCue } from "@/lib/haptics";
import { AppHeading, AppParagraph, AppText, SectionHeader } from "@/ui/section";
import { useHomeDeckDismissals } from "./home-deck-dismissals";
import "./home-deck.css";

export interface HomeDeckDismissNotice {
  record: HomeDeckDismissalRecord;
  nonce: number;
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

export function HomeDeckSnackbar({
  notice,
  onUndo,
  onExpire,
}: {
  notice: HomeDeckDismissNotice | null;
  onUndo: (record: HomeDeckDismissalRecord) => void;
  onExpire: () => void;
}) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remainingRef = useRef(HOME_DECK_UNDO_MS);
  const startedAtRef = useRef(0);
  const pausedByInteraction = useRef(false);
  const pausedByHidden = useRef(typeof document !== "undefined" ? document.hidden : false);
  const snackRef = useRef<HTMLDivElement | null>(null);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleTimer = useCallback(() => {
    clearTimer();
    if (!notice || pausedByInteraction.current || pausedByHidden.current) return;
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
    (source: "interaction" | "visibility") => {
      if (source === "interaction") pausedByInteraction.current = true;
      else pausedByHidden.current = true;
      if (timerRef.current !== null) {
        clearTimer();
        remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
      }
    },
    [clearTimer],
  );

  const resume = useCallback(
    (source: "interaction" | "visibility") => {
      if (source === "interaction") pausedByInteraction.current = false;
      else pausedByHidden.current = false;
      scheduleTimer();
    },
    [scheduleTimer],
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => {
      if (document.hidden) pause("visibility");
      else resume("visibility");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [pause, resume]);

  useEffect(() => {
    clearTimer();
    if (!notice) return;
    pausedByInteraction.current = false;
    remainingRef.current = HOME_DECK_UNDO_MS;
    scheduleTimer();
    return () => clearTimer();
  }, [clearTimer, notice, scheduleTimer]);

  if (!notice) return null;

  return (
    <div
      ref={snackRef}
      className="home-deck-snack"
      role="status"
      aria-live="polite"
      onPointerEnter={() => pause("interaction")}
      onPointerLeave={() => resume("interaction")}
      onFocusCapture={() => pause("interaction")}
      onBlurCapture={(e) => {
        if (!snackRef.current?.contains(e.relatedTarget as Node | null)) {
          resume("interaction");
        }
      }}
    >
      <span>Recommendation dismissed</span>
      <button
        type="button"
        aria-label="Undo dismiss recommendation"
        onClick={() => {
          clearTimer();
          void playCue("selection");
          onUndo(notice.record);
        }}
      >
        Undo
      </button>
    </div>
  );
}

export function DismissedHomeRecommendations({
  accountKey,
  state,
}: {
  accountKey: string;
  state: CompeteState;
}) {
  const { dismissals, restoreInstance } = useHomeDeckDismissals(accountKey);
  const now = competeNow(state);
  const allCards = useMemo(() => buildHomeDeck(state, { now }), [state, now]);
  const restorable = useMemo(
    () => restorableHomeDeckDismissals(allCards, dismissals),
    [allCards, dismissals],
  );

  if (restorable.length === 0) return null;

  return (
    <section className="fb-card club-preferences home-deck-restore-section">
      <SectionHeader title="Dismissed recommendations" />
      <AppParagraph typographyRole="caption" className="fb-note">
        Restore recommendations you dismissed on Home while they remain relevant.
      </AppParagraph>
      {restorable.map((item) => (
        <div key={item.instanceKey} className="club-preference-row">
          <div>
            <small>{item.badge}</small>
            <strong>{item.title}</strong>
          </div>
          <button
            type="button"
            className="home-deck-restore-btn"
            aria-label={`Restore ${item.title}`}
            onClick={() => {
              void playCue("selection");
              restoreInstance(item.instanceKey);
            }}
          >
            Restore
          </button>
        </div>
      ))}
    </section>
  );
}

export function HomeDeck({
  accountKey,
  state,
  initialIndex = 0,
  onOpenTodaySession,
  onOpenActivities,
  onDismissed,
  restoreFocusKey,
}: {
  accountKey: string;
  state: CompeteState;
  initialIndex?: number;
  onOpenTodaySession: () => void;
  onOpenActivities: (activities: Activity[], title?: string) => void;
  onDismissed?: (record: HomeDeckDismissalRecord) => void;
  restoreFocusKey?: { instanceKey: string; nonce: number } | null;
}) {
  const router = useRouter();
  const now = competeNow(state);
  const { storageKey, dismissals, dismissInstance, restoreInstance } =
    useHomeDeckDismissals(accountKey);

  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [dragOffset, setDragOffset] = useState(0);
  const [dismissing, setDismissing] = useState<{
    instanceKey: string;
    direction: "left" | "right";
  } | null>(null);
  const [internalNotice, setInternalNotice] = useState<HomeDeckDismissNotice | null>(null);

  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const handledRestoreNonce = useRef(-1);
  useEffect(() => {
    handledRestoreNonce.current = -1;
    setDismissing(null);
    setDragOffset(0);
    setInternalNotice(null);
    return () => {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, [storageKey]);

  useEffect(() => {
    if (typeof initialIndex === "number") {
      setActiveIndex(initialIndex);
    }
  }, [initialIndex]);

  const dragStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(
    null,
  );
  const suppressClickRef = useRef(false);

  const allCards = useMemo(() => buildHomeDeck(state, { now }), [state, now]);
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
      (c) => c.instanceKey === restoreFocusKey.instanceKey,
    );
    if (restoredIdx >= 0) {
      handledRestoreNonce.current = restoreFocusKey.nonce;
      setActiveIndex(restoredIdx);
      queueMicrotask(() => stageRef.current?.focus());
    }
  }, [restoreFocusKey, visibleCards]);

  const runExit = useCallback(
    (instanceKey: string, direction: "left" | "right", onComplete: () => void) => {
      if (dismissing) return;
      void playCue("light");
      setDismissing({ instanceKey, direction });
      dismissTimer.current = setTimeout(() => {
        setDragOffset(0);
        onComplete();
      }, 280);
    },
    [dismissing],
  );

  const dismissCard = useCallback(
    (
      card: HomeDeckCard,
      direction: "left" | "right" = "left",
    ) => {
      const nextCount = Math.max(0, visibleCards.length - 1);
      const nextIndex = clampHomeDeckIndex(safeIndex, nextCount);
      runExit(card.instanceKey, direction, () => {
        setActiveIndex(nextIndex);
        const record = dismissInstance(card, now.toISOString());
        if (onDismissed) {
          onDismissed(record);
        } else {
          setInternalNotice((prev) => ({ record, nonce: (prev?.nonce ?? 0) + 1 }));
        }
      });
    },
    [dismissInstance, now, onDismissed, runExit, safeIndex, visibleCards.length],
  );

  const stepCard = useCallback(
    (direction: "left" | "right") => {
      if (!activeCard) return;
      const nextIdx = stepHomeDeckIndex(safeIndex, direction, visibleCards.length);
      if (nextIdx === null) {
        setDragOffset(0);
        return;
      }
      runExit(activeCard.instanceKey, direction, () => {
        setActiveIndex(nextIdx);
      });
    },
    [activeCard, runExit, safeIndex, visibleCards.length],
  );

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
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      const blocked =
        (dx < 0 && safeIndex >= visibleCards.length - 1) ||
        (dx > 0 && safeIndex <= 0);
      setDragOffset(blocked ? dx * 0.22 : dx);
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
    const decision = shouldSwipeDismiss(dx, dy, 48);
    if (decision) {
      if (stepHomeDeckIndex(safeIndex, decision, visibleCards.length) !== null) {
        suppressClickRef.current = true;
      }
      stepCard(decision);
    } else {
      setDragOffset(0);
    }
  };

  const onStageKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      stepCard("left");
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      stepCard("right");
    }
  };

  return (
    <>
      {activeCard ? (
        <section className="home-deck-section" aria-label="Recommendations">
          <div className="home-deck-wrapper">
            <div
              ref={stageRef}
              tabIndex={0}
              aria-label="Recommendation carousel. Use left and right arrow keys."
              className={`home-deck-stage${nextCard ? " has-back" : ""}${
                dismissing ? " is-dismissing" : ""
              }`}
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
              {/* Depth 2 Preview Card */}
              {depth2Card && (
                <div
                  key={`depth2-${depth2Card.instanceKey}`}
                  aria-hidden="true"
                  className={`home-deck-card depth-2 tone-${depth2Card.tone}`}
                />
              )}

              {/* Depth 1 Card: Next Card Immediately Rendered Underneath */}
              {nextCard && (
                <div
                  key={`depth1-${nextCard.instanceKey}`}
                  aria-hidden="true"
                  className={`home-deck-card depth-1 tone-${nextCard.tone}`}
                >
                  <DeckCardContent card={nextCard} />
                </div>
              )}

              {/* Active Top Card */}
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
            {visibleCards.length > 1 && (
              <div className="home-deck-dots">
                {visibleCards.map((card, index) => (
                  <button
                    key={card.instanceKey}
                    type="button"
                    className={index === safeIndex ? "is-active" : undefined}
                    aria-label={`Recommendation ${index + 1} of ${visibleCards.length}`}
                    aria-current={index === safeIndex ? "true" : undefined}
                    onClick={() => {
                      if (dismissing) return;
                      void playCue("selection");
                      setActiveIndex(index);
                    }}
                  >
                    <span aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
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
            queueMicrotask(() => stageRef.current?.focus());
          }}
          onExpire={() => setInternalNotice(null)}
        />
      )}
    </>
  );
}
