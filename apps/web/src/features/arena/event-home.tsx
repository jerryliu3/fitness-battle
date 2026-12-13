"use client";
import Link from "next/link";
import { useId, useState, type CSSProperties } from "react";
import { competeCarouselNearestOffsetIndex, competeCarouselPillSlot, competeCarouselSnapOffsets, formatActivityAge, COARSE_COURSE_ROUTES, COMPETE_ART, COMPETE_ART_COLORS, CREDENTIAL_ART, COMPETE_CATEGORIES, competeHomeRank, COMPETE_ICONS, HOME_DECK_INDICATOR, SPORT_ICON_PATHS, APP_ICON_PATHS, SPORTS, sportById, competitionQueue, competeNow, competeHomeResult, exploreEventPresentation, sortSpecialEvents, specialEventFormatLabel, specialEventPhase, specialEventStatusBadge, type CompeteEvent, type CompeteState, type SpecialEventEdition, type SportId } from "@fitness-battle/shared";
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

export function EventHome({ state, onEnter, onRecovery, onRegister, active: enabled }: { active: boolean; state: CompeteState; onEnter(sport: SportId): void; onRecovery(): void; onRegister(): void }) {
  const [{ page, pillSlot }, setIndicator] = useState({ page: 0, pillSlot: 0 });
  const active = state.ratings.filter(r => r.optedIn);
  const sleep = state.healthRatings.some(r => r.optedIn);
  const count = active.length + Number(sleep);
  return <>
    <section className="compete-home-section" aria-label="Your events">
      <div className="compete-section-heading"><AppHeading>Your events</AppHeading><AppText role="caption" secondary>{active.length + Number(sleep)} registered</AppText></div>
      <div
        className={`compete-carousel compete-races${count === 1 ? " is-single" : ""}`}
        tabIndex={0}
        aria-label="Registered events carousel"
        onScroll={event => setIndicator(carouselMetrics(event.currentTarget))}
      >
        {active.map(rating => <RegisteredEventCard key={rating.sport} state={state} sport={rating.sport} active={enabled} onEnter={() => onEnter(rating.sport)} />)}
        {sleep && <button type="button" className="compete-recovery-card" onClick={onRecovery}><EventArt event="sleep" /><CompeteIcon name="sleep" /><AppHeading>Recovery</AppHeading><AppText secondary>Sleep competition</AppText><AppText role="label">View event →</AppText></button>}
      </div>
      <WebCarouselDots count={count} page={page} pillSlot={pillSlot} labelPrefix="Event" />
      {!active.length && !sleep && <button className="compete-empty" onClick={() => onRegister()}><CompeteIcon name="wreath" /><AppText role="label">Join your first event</AppText><AppText role="caption" secondary>Choose a sport below to find your field.</AppText></button>}
    </section>
  </>;
}

function RegisteredEventCard({ state, sport, active, onEnter }: { state: CompeteState; sport: SportId; active: boolean; onEnter(): void }) {
  const now = competeNow(state);
  const sportName = SPORTS.find(s => s.id === sport)?.name ?? sport;

  const queue = competitionQueue(state, sport, now);
  const queued = Boolean(queue?.queued || queue?.awaitingField);
  const { rows, loading, error } = useEventActivity(state, sport, active && !queued);
  const update = formatActivityAge(rows[0]?.at, now);
  const updateText = queued ? "Upcoming wave" : update !== "—" ? `Last update: ${update}` : !loading && !error ? "No updates yet" : null;
  return (
    <article className="compete-race-card compete-race-cover">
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

export function ExploreEvents({ onChoose, state, now, teamSports }: { onChoose(event: CompeteEvent): void; state: CompeteState; now: Date; teamSports: ReadonlySet<CompeteEvent> }) {
  const categories = COMPETE_CATEGORIES.filter((cat) => cat.events.length > 0);
  return <section id="compete-event-registration" className="compete-home-section" aria-label="Event registration">
    <AppHeading>Event registration</AppHeading>
    {categories.map(category => <div key={category.id} className="compete-category">
      <div className="compete-section-heading"><div><CompeteIcon name={category.id} size={22} /><AppHeading role="label" level={3}>{category.title}</AppHeading></div></div>
      <div className={`compete-carousel compete-sports is-${category.id}`} tabIndex={0} aria-label={`${category.title} events carousel`}>
        {category.events.map(event => {
          const name = event === "sleep" ? "Sleep" : sportById(event).name;
          const meta = exploreEventPresentation(state, event, teamSports, now);
          const isDistance = category.id === "distance" && event !== "sleep";
          return (
            <button type="button" key={event} className="compete-sport-card" style={{ "--event-tint": COMPETE_ART_COLORS[event] } as CSSProperties} onClick={() => onChoose(event)}>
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
                    <AppText role="caption" secondary>{meta.subtitle}</AppText>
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
    </div>)}
  </section>;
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
  onChoose,
  onSelectEdition,
}: {
  state?: CompeteState;
  editions?: SpecialEventEdition[];
  now?: Date;
  onChoose(sport: SportId): void;
  onSelectEdition?(edition: SpecialEventEdition): void;
}) {
  const [{ page, pillSlot }, setIndicator] = useState({ page: 0, pillSlot: 0 });
  if (editions.length > 0 && onSelectEdition) {
    const ordered = sortSpecialEvents(editions);
    return (
      <section className="compete-home-section" aria-label="Special events">
        <div
          className="compete-carousel compete-features"
          tabIndex={0}
          aria-label="Special events carousel"
          style={{ alignItems: "flex-start" }}
          onScroll={event => setIndicator(carouselMetrics(event.currentTarget))}
        >
          {ordered.map((edition) => {
            const status = specialEventStatusBadge(edition, now);
            const phase = specialEventPhase(edition, now);
            if (edition.entry && state) {
              return (
                <article key={edition.id} className="compete-race-card compete-race-cover">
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
                        <AppText role="support">{status} · {specialEventFormatLabel(edition.config)}</AppText>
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
                  <AppText role="caption">{edition.subtitle || `${edition.entrantCount} registered`}</AppText>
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
  return <section className="compete-home-section" aria-label="Special events"><div className="compete-carousel compete-features" tabIndex={0} aria-label="Crew events carousel" onScroll={event => setIndicator(carouselMetrics(event.currentTarget))}>
    {SPORTS.map(sport => <button type="button" key={sport.id} className="compete-feature-banner" onClick={() => onChoose(sport.id)}>
      <EventArt event="running" gold />
      <CompeteIcon name="crew" size={42} />
      <div className="compete-feature-copy"><span className="compete-special-badge"><CompeteIcon name="special" size={12} /><AppText role="caption">Special event</AppText></span><AppHeading role="label">{sport.name} challenge</AppHeading><AppText role="caption">Compete with your crew</AppText></div>
      <span className="compete-feature-arrow" aria-hidden="true">Join →</span>
    </button>)}
  </div><WebCarouselDots count={SPORTS.length} page={page} pillSlot={pillSlot} labelPrefix="Special event" /></section>;
}
