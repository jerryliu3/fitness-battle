"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { competeCarouselNearestOffsetIndex, competeCarouselPillSlot, competeCarouselSnapOffsets, formatActivityAge, COARSE_COURSE_ROUTES, COMPETE_ART, COMPETE_ART_COLORS, CREDENTIAL_ART, COMPETE_CATEGORIES, competeHomeRank, COMPETE_ICONS, HOME_DECK_INDICATOR, SPORT_ICON_PATHS, APP_ICON_PATHS, SPORTS, sportById, competitionQueue, competeNow, competeHomeResult, exploreEventPresentation, sortSpecialEvents, specialEventFormatLabel, specialEventPhase, specialEventStatusBadge, type CompeteCategory, type CompeteEvent, type CompeteState, type SpecialEventEdition, type SportId } from "@fitness-battle/shared";
import { AppHeading, AppText } from "@/ui/section";
import { useEventActivity } from "./use-event-activity";
import { CoursePreview } from "./course-preview";
import "./event-home.css";

export function CompeteIcon({ name, size = 26 }: { name: keyof typeof COMPETE_ICONS | CompeteEvent; size?: number }) {
  const path = name in COMPETE_ICONS ? COMPETE_ICONS[name as keyof typeof COMPETE_ICONS] : SPORT_ICON_PATHS[name as keyof typeof SPORT_ICON_PATHS];
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={path} fill={(name in SPORT_ICON_PATHS || name in APP_ICON_PATHS) ? "currentColor" : "none"} stroke={(name in SPORT_ICON_PATHS || name in APP_ICON_PATHS) ? "none" : undefined} /></svg>;
}
export function EventArt({ event, gold = false, credential = false }: { event: CompeteEvent; gold?: boolean; credential?: boolean }) {
  const id = useId();
  if (credential) {
    return (
      <svg className="compete-art compete-art-credential" aria-hidden="true" viewBox={CREDENTIAL_ART.viewBox} preserveAspectRatio="xMaxYMax slice">
        <defs>
          <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={CREDENTIAL_ART.gradientStart} />
            <stop offset="100%" stopColor={CREDENTIAL_ART.gradientEnd} />
          </linearGradient>
        </defs>
        <rect width="360" height="220" fill={`url(#${id})`} />
        {CREDENTIAL_ART.contours.map((contour) => (
          <path
            key={contour.d}
            d={contour.d}
            fill="none"
            stroke={contour.gold ? "var(--app-podium-gold)" : "#ffffff"}
            strokeOpacity={contour.strokeOpacity}
            strokeWidth={contour.strokeWidth}
            strokeLinecap={contour.roundCap ? "round" : undefined}
          />
        ))}
      </svg>
    );
  }
  return <svg className="compete-art" aria-hidden="true" viewBox="0 0 240 160" preserveAspectRatio="none">{COMPETE_ART[event].map((path, index) => <path key={path} d={path} fill={index === 0 || event === "sleep" ? gold ? "var(--app-podium-gold)" : COMPETE_ART_COLORS[event] : "none"} fillOpacity={index === 0 ? 0.45 : 0.25} stroke={event === "running" || event === "cycling" ? "var(--card)" : "none"} strokeWidth={index === 0 ? 0 : 3} />)}</svg>;
}

function carouselMetrics(el: HTMLDivElement) {
  const widths = Array.from(el.children, child => (child as HTMLElement).getBoundingClientRect().width);
  const offsets = competeCarouselSnapOffsets(widths, 12, 2, el.clientWidth);
  return {
    page: competeCarouselNearestOffsetIndex(el.scrollLeft, offsets),
    pillSlot: competeCarouselPillSlot(el.scrollLeft, offsets),
  };
}

function WebCarouselDots({ count, page, pillSlot, labelPrefix }: { count: number; page: number; pillSlot: number; labelPrefix: string }) {
  if (count <= 1) return null;
  return (
    <div className="compete-carousel-dots" aria-label={`${labelPrefix} ${Math.min(page + 1, count)} of ${count}`}>
      <div
        className="compete-carousel-dots-track"
        style={{
          width: HOME_DECK_INDICATOR.pillWidth + (count - 1) * HOME_DECK_INDICATOR.step,
          height: HOME_DECK_INDICATOR.dotSize,
        }}
      >
        {Array.from({ length: count }, (_, index) => (
          <span
            key={index}
            className="compete-carousel-dot"
            style={{
              left: (HOME_DECK_INDICATOR.pillWidth - HOME_DECK_INDICATOR.dotSize) / 2 + index * HOME_DECK_INDICATOR.step,
              width: HOME_DECK_INDICATOR.dotSize,
              height: HOME_DECK_INDICATOR.dotSize,
            }}
          />
        ))}
        <span
          className="compete-carousel-pill"
          style={{
            width: HOME_DECK_INDICATOR.pillWidth,
            height: HOME_DECK_INDICATOR.dotSize,
            transform: `translateX(${(pillSlot * HOME_DECK_INDICATOR.step).toFixed(2)}px)`,
          }}
        />
      </div>
    </div>
  );
}

function useWebSyncedCarousel({
  count,
  scrollRequest,
  onSettleIndex,
}: {
  count: number;
  scrollRequest?: { index: number; seq: number } | null;
  onSettleIndex?: (index: number) => void;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const [{ page, pillSlot }, setIndicator] = useState({ page: 0, pillSlot: 0 });
  const programmaticUntilRef = useRef(0);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSeqRef = useRef<number | null>(null);
  const onSettleRef = useRef(onSettleIndex);
  onSettleRef.current = onSettleIndex;

  useEffect(() => () => {
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
  }, []);

  useEffect(() => {
    if (!scrollRequest || scrollRequest.seq === lastSeqRef.current) return;
    lastSeqRef.current = scrollRequest.seq;
    const clamped = Math.max(0, Math.min(scrollRequest.index, Math.max(0, count - 1)));
    const rail = railRef.current;
    if (!rail) return;
    const widths = Array.from(rail.children, (child) => (child as HTMLElement).getBoundingClientRect().width);
    const offsets = competeCarouselSnapOffsets(widths, 12, 2, rail.clientWidth);
    const targetLeft = offsets[clamped] ?? 0;
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    programmaticUntilRef.current = Date.now() + (reduced ? 120 : 520);
    setIndicator({ page: clamped, pillSlot: clamped });
    rail.scrollTo?.({ left: targetLeft, behavior: reduced ? "auto" : "smooth" });
  }, [count, scrollRequest]);

  const handleScroll = (el: HTMLDivElement) => {
    const metrics = carouselMetrics(el);
    setIndicator(metrics);
    if (Date.now() < programmaticUntilRef.current) return;
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => {
      if (Date.now() < programmaticUntilRef.current) return;
      onSettleRef.current?.(carouselMetrics(el).page);
    }, 110);
  };

  return { railRef, page, pillSlot, handleScroll };
}

export function EventHome({
  state,
  onEnter,
  onRecovery,
  onRegister,
  active: enabled,
  selectedEventKey = null,
  cityByEvent,
  scrollRequest,
  onFocusEvent,
}: {
  active: boolean;
  state: CompeteState;
  onEnter(sport: SportId): void;
  onRecovery(): void;
  onRegister(): void;
  selectedEventKey?: CompeteEvent | null;
  cityByEvent?: Partial<Record<CompeteEvent, string>>;
  scrollRequest?: { index: number; seq: number } | null;
  onFocusEvent?: (event: CompeteEvent) => void;
}) {
  const active = state.ratings.filter(r => r.optedIn);
  const sleep = state.healthRatings.some(r => r.optedIn);
  const orderedKeys: CompeteEvent[] = [
    ...active.map(r => r.sport),
    ...(sleep ? (["sleep"] as const) : []),
  ];
  const count = orderedKeys.length;
  const { railRef, page, pillSlot, handleScroll } = useWebSyncedCarousel({
    count,
    scrollRequest,
    onSettleIndex: (idx) => {
      const ev = orderedKeys[idx];
      if (ev) onFocusEvent?.(ev);
    },
  });
  return <>
    <section className="compete-home-section" aria-label="Your events">
      <div className="compete-section-heading"><AppHeading>Your events</AppHeading><AppText role="caption" secondary>{active.length + Number(sleep)} registered</AppText></div>
      <div
        ref={railRef}
        className={`compete-carousel compete-races${count === 1 ? " is-single" : ""}`}
        tabIndex={0}
        aria-label="Registered events carousel"
        onScroll={event => handleScroll(event.currentTarget)}
      >
        {active.map(rating => <RegisteredEventCard key={rating.sport} state={state} sport={rating.sport} cityLabel={cityByEvent?.[rating.sport]} highlighted={selectedEventKey === rating.sport} active={enabled} onEnter={() => onEnter(rating.sport)} />)}
        {sleep && <button type="button" className="compete-recovery-card" data-selected={selectedEventKey === "sleep"} onClick={onRecovery}><EventArt event="sleep" /><CompeteIcon name="sleep" /><AppHeading>Recovery</AppHeading><AppText secondary>{cityByEvent?.sleep ? `${cityByEvent.sleep} · Sleep competition` : "Sleep competition"}</AppText><AppText role="label">View event →</AppText></button>}
      </div>
      <WebCarouselDots count={count} page={page} pillSlot={pillSlot} labelPrefix="Event" />
      {!active.length && !sleep && <button className="compete-empty" onClick={() => onRegister()}><CompeteIcon name="wreath" /><AppText role="label">Join your first event</AppText><AppText role="caption" secondary>Choose a sport below to find your field.</AppText></button>}
    </section>
  </>;
}

function RegisteredEventCard({ state, sport, cityLabel, highlighted = false, active, onEnter }: { state: CompeteState; sport: SportId; cityLabel?: string; highlighted?: boolean; active: boolean; onEnter(): void }) {
  const now = competeNow(state);
  const sportName = SPORTS.find(s => s.id === sport)?.name ?? sport;

  const queue = competitionQueue(state, sport, now);
  const queued = Boolean(queue?.queued || queue?.awaitingField);
  const { rows, loading, error } = useEventActivity(state, sport, active && !queued);
  const update = formatActivityAge(rows[0]?.at, now);
  const statusText = queued ? "Upcoming wave" : update !== "—" ? `Last update: ${update}` : !loading && !error ? "No updates yet" : null;
  const updateText = [cityLabel, statusText].filter(Boolean).join(" · ") || null;
  return (
    <article className="compete-race-card compete-race-cover" data-selected={highlighted}>
      <CoursePreview sport={sport} queued={queued} state={state} immersiveCover />
      <button type="button" className="compete-race-cover-hit" aria-label={`Enter ${sportName} field`} onClick={onEnter} />
      <div className="compete-race-overlay">
        <span className="compete-sport-icon"><CompeteIcon name={sport} size={22} /></span>
        <div className="compete-race-overlay-copy">
          <AppText role="label">{sportName}</AppText>
          {updateText ? (
            <div className="compete-last-update">
              {!queued && <span aria-hidden="true" className="compete-live-dot" data-active={active} />}
              <AppText role="support">{updateText}</AppText>
            </div>
          ) : null}
        </div>
        <span className="compete-race-overlay-chevron" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d={APP_ICON_PATHS.chevron} /></svg>
        </span>
      </div>
    </article>
  );
}

function CoarseCourseCover({ sport }: { sport: "running" | "cycling" | "walking" }) {
  const route = COARSE_COURSE_ROUTES[sport];
  return (
    <svg className="compete-coarse-cover" aria-hidden="true" viewBox="0 0 240 140" preserveAspectRatio="xMidYMid slice">
      <rect width="240" height="140" className="compete-coarse-bg" />
      <g transform="rotate(-14 120 70)">
        <path
          d="M-30 16 H270 M-30 48 H270 M-30 80 H270 M-30 112 H270 M-30 144 H270 M10 -20 V170 M46 -20 V170 M82 -20 V170 M118 -20 V170 M154 -20 V170 M190 -20 V170 M226 -20 V170"
          className="compete-coarse-road"
          strokeWidth="5"
        />
        <rect x="17" y="23" width="22" height="18" rx="3" className="compete-coarse-block" />
        <rect x="53" y="55" width="22" height="18" rx="3" className="compete-coarse-block" />
        <rect x="161" y="23" width="22" height="18" rx="3" className="compete-coarse-park" />
        <rect x="125" y="55" width="22" height="18" rx="3" className="compete-coarse-park" />
        <rect x="89" y="87" width="22" height="18" rx="3" className="compete-coarse-park" />
        <rect x="197" y="87" width="22" height="18" rx="3" className="compete-coarse-block" />
      </g>
      <path d={route.path} fill="none" className="compete-coarse-casing" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
      <path d={route.path} fill="none" className="compete-coarse-core" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={route.start[0]} cy={route.start[1]} r="4.5" className="compete-coarse-start" strokeWidth="1.5" />
      <circle cx={route.finish[0]} cy={route.finish[1]} r="4.5" className="compete-coarse-finish" strokeWidth="1.5" />
    </svg>
  );
}

export function ExploreEvents({
  onChoose,
  state,
  now,
  teamSports,
  selectedEventKey = null,
  cityByEvent,
  categoryScrollRequest,
  onFocusEvent,
  registerCategoryElement,
}: {
  onChoose(event: CompeteEvent): void;
  state: CompeteState;
  now: Date;
  teamSports: ReadonlySet<CompeteEvent>;
  selectedEventKey?: CompeteEvent | null;
  cityByEvent?: Partial<Record<CompeteEvent, string>>;
  categoryScrollRequest?: { categoryId: CompeteCategory; index: number; seq: number } | null;
  onFocusEvent?: (event: CompeteEvent) => void;
  registerCategoryElement?: (categoryId: CompeteCategory, element: HTMLDivElement | null) => void;
}) {
  const categories = COMPETE_CATEGORIES.filter((cat) => cat.events.length > 0);
  return <section id="compete-event-registration" className="compete-home-section" aria-label="Event registration">
    <AppHeading>Event registration</AppHeading>
    {categories.map(category => (
      <ExploreCategoryRow
        key={category.id}
        category={category}
        state={state}
        now={now}
        teamSports={teamSports}
        selectedEventKey={selectedEventKey}
        cityByEvent={cityByEvent}
        scrollRequest={categoryScrollRequest?.categoryId === category.id ? categoryScrollRequest : null}
        onChoose={onChoose}
        onFocusEvent={onFocusEvent}
        registerElement={(el) => registerCategoryElement?.(category.id, el)}
      />
    ))}
  </section>;
}

function ExploreCategoryRow({
  category,
  state,
  now,
  teamSports,
  selectedEventKey,
  cityByEvent,
  scrollRequest,
  onChoose,
  onFocusEvent,
  registerElement,
}: {
  category: (typeof COMPETE_CATEGORIES)[number];
  state: CompeteState;
  now: Date;
  teamSports: ReadonlySet<CompeteEvent>;
  selectedEventKey: CompeteEvent | null;
  cityByEvent?: Partial<Record<CompeteEvent, string>>;
  scrollRequest?: { index: number; seq: number } | null;
  onChoose: (event: CompeteEvent) => void;
  onFocusEvent?: (event: CompeteEvent) => void;
  registerElement?: (el: HTMLDivElement | null) => void;
}) {
  const { railRef, page, pillSlot, handleScroll } = useWebSyncedCarousel({
    count: category.events.length,
    scrollRequest,
    onSettleIndex: (idx) => {
      const ev = category.events[idx];
      if (ev) onFocusEvent?.(ev);
    },
  });
  return (
    <div ref={registerElement} className="compete-category">
      <div className="compete-section-heading"><div><CompeteIcon name={category.id} size={22} /><AppHeading role="label" level={3}>{category.title}</AppHeading></div></div>
      <div
        ref={railRef}
        className={`compete-carousel compete-sports is-${category.id}`}
        tabIndex={0}
        aria-label={`${category.title} events carousel`}
        onScroll={event => handleScroll(event.currentTarget)}
      >
        {category.events.map(event => {
          const name = event === "sleep" ? "Sleep" : sportById(event).name;
          const meta = exploreEventPresentation(state, event, teamSports, now);
          const isDistance = category.id === "distance" && event !== "sleep";
          const cityLabel = cityByEvent?.[event];
          const subtitle = cityLabel ? `${cityLabel} · ${meta.subtitle.replace("Weekly · ", "")}` : meta.subtitle;
          return (
            <button type="button" key={event} className="compete-sport-card" data-selected={selectedEventKey === event} style={{ "--event-tint": COMPETE_ART_COLORS[event] } as CSSProperties} onClick={() => onChoose(event)}>
              <div className="compete-sport-cover">
                {isDistance ? (
                  <CoarseCourseCover sport={event as "running" | "cycling" | "walking"} />
                ) : (
                  <EventArt event={event} />
                )}
                <span className="compete-sport-status"><AppText role="caption">{meta.badgeLabel}</AppText></span>
              </div>
              <div className="compete-sport-body">
                <div className="compete-sport-head">
                  <CompeteIcon name={event} size={20} />
                  <div>
                    <AppText role="label">{name}</AppText>
                    <AppText role="caption" secondary>{subtitle}</AppText>
                  </div>
                </div>
                <span className="compete-sport-cta" data-primary={meta.ctaPrimary}>
                  <AppText role="label">{meta.ctaLabel}</AppText>
                  <span aria-hidden="true">›</span>
                </span>
              </div>
            </button>
          );
        })}
      </div>
      <WebCarouselDots count={category.events.length} page={page} pillSlot={pillSlot} labelPrefix={category.title} />
    </div>
  );
}

export function CompeteResults({ state }: { state: CompeteState }) {
  const result = competeHomeResult(state);
  return <section className="compete-home-section" aria-label="Results and rankings"><AppHeading>Results & rankings</AppHeading>
    <div className="compete-result-grid">
      {[{ label: "Latest result", ...result, icon: "trophy" as const, action: "Competition history", href: "/you/history", art: "cycling" as const }, { label: "Your rank", value: competeHomeRank(state), icon: "crown" as const, action: "All-time standings", href: "/pace", art: "sleep" as const }].map(item => <Link key={item.label} href={item.href} className="compete-result-card"><div><EventArt event={item.art} gold /><CompeteIcon name={item.icon} /><div><AppText role="caption" secondary>{item.label}</AppText><AppHeading>{item.value}</AppHeading></div></div><footer><AppText role="caption">{item.action}</AppText><span aria-hidden="true">→</span></footer></Link>)}
    </div>
  </section>;
}

export function CrewEvents({
  state,
  editions = [],
  now = new Date(),
  selectedEditionId = null,
  cityByEdition,
  scrollRequest,
  onFocusEdition,
  onChoose,
  onSelectEdition,
}: {
  state?: CompeteState;
  editions?: SpecialEventEdition[];
  now?: Date;
  selectedEditionId?: string | null;
  cityByEdition?: Record<string, string>;
  scrollRequest?: { index: number; seq: number } | null;
  onFocusEdition?: (editionId: string) => void;
  onChoose(sport: SportId): void;
  onSelectEdition?(edition: SpecialEventEdition): void;
}) {
  const ordered = editions.length > 0 && onSelectEdition ? sortSpecialEvents(editions) : [];
  const { railRef, page, pillSlot, handleScroll } = useWebSyncedCarousel({
    count: ordered.length || SPORTS.length,
    scrollRequest,
    onSettleIndex: (idx) => {
      const edition = ordered[idx];
      if (edition) onFocusEdition?.(edition.id);
    },
  });
  if (editions.length > 0 && onSelectEdition) {
    return (
      <section className="compete-home-section" aria-label="Special events">
        <div
          ref={railRef}
          className="compete-carousel compete-features"
          tabIndex={0}
          aria-label="Special events carousel"
          style={{ alignItems: "flex-start" }}
          onScroll={event => handleScroll(event.currentTarget)}
        >
          {ordered.map((edition) => {
            const status = specialEventStatusBadge(edition, now);
            const phase = specialEventPhase(edition, now);
            const highlighted = selectedEditionId === edition.id;
            const cityLabel = cityByEdition?.[edition.id];
            if (edition.entry && state) {
              return (
                <article key={edition.id} className="compete-race-card compete-race-cover" data-selected={highlighted}>
                  <CoursePreview sport={edition.sport} queued={phase !== "active"} state={state} immersiveCover />
                  <button
                    type="button"
                    className="compete-race-cover-hit"
                    aria-label={`Enter ${edition.title}`}
                    onClick={() => onSelectEdition(edition)}
                  />
                  <div className="compete-race-overlay">
                    <span className="compete-sport-icon"><CompeteIcon name={edition.sport} size={22} /></span>
                    <div className="compete-race-overlay-copy">
                      <AppText role="label">{edition.title}</AppText>
                      <div className="compete-last-update">
                        {phase === "active" && <span aria-hidden="true" className="compete-live-dot" />}
                        <AppText role="support">{[cityLabel, status, specialEventFormatLabel(edition.config)].filter(Boolean).join(" · ")}</AppText>
                      </div>
                    </div>
                    <span className="compete-race-overlay-chevron" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d={APP_ICON_PATHS.chevron} /></svg>
                    </span>
                  </div>
                </article>
              );
            }
            return (
              <button
                type="button"
                key={edition.id}
                className="compete-feature-banner"
                data-selected={highlighted}
                onClick={() => onSelectEdition(edition)}
              >
                <EventArt event={edition.sport} gold />
                <CompeteIcon name={edition.sport} size={42} />
                <div className="compete-feature-copy">
                  <span className="compete-special-badge">
                    <CompeteIcon name="special" size={12} />
                    <AppText role="caption">{specialEventFormatLabel(edition.config)}</AppText>
                  </span>
                  <AppHeading role="label">{edition.title}</AppHeading>
                  <AppText role="caption">{cityLabel ? `${cityLabel} · ${edition.subtitle || `${edition.entrantCount} registered`}` : edition.subtitle || `${edition.entrantCount} registered`}</AppText>
                </div>
                <span className="compete-feature-arrow" aria-hidden="true">{status} →</span>
              </button>
            );
          })}
        </div>
        <WebCarouselDots count={ordered.length} page={page} pillSlot={pillSlot} labelPrefix="Special event" />
      </section>
    );
  }
  return <section className="compete-home-section" aria-label="Special events"><div ref={railRef} className="compete-carousel compete-features" tabIndex={0} aria-label="Crew events carousel" onScroll={event => handleScroll(event.currentTarget)}>
    {SPORTS.map(sport => <button type="button" key={sport.id} className="compete-feature-banner" onClick={() => onChoose(sport.id)}>
      <EventArt event="running" gold />
      <CompeteIcon name="crew" size={42} />
      <div className="compete-feature-copy"><span className="compete-special-badge"><CompeteIcon name="special" size={12} /><AppText role="caption">Special event</AppText></span><AppHeading role="label">{sport.name} challenge</AppHeading><AppText role="caption">Compete with your crew</AppText></div>
      <span className="compete-feature-arrow" aria-hidden="true">Join →</span>
    </button>)}
  </div><WebCarouselDots count={SPORTS.length} page={page} pillSlot={pillSlot} labelPrefix="Special event" /></section>;
}
