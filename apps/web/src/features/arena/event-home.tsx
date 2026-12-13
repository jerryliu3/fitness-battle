"use client";
import Link from "next/link";
import { useId, useState, type CSSProperties } from "react";
import { competeEventCarouselPageIndex, formatActivityAge, COMPETE_ART, COMPETE_ART_COLORS, CREDENTIAL_ART, COMPETE_CATEGORIES, competeRegistrationAction, competeHomeRank, COMPETE_ICONS, SPORT_ICON_PATHS, APP_ICON_PATHS, SPORTS, sportById, competitionQueue, competeNow, competeHomeResult, sortSpecialEvents, specialEventFormatLabel, specialEventPhase, specialEventStatusBadge, type CompeteEvent, type CompeteState, type SpecialEventEdition, type SportId } from "@fitness-battle/shared";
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

export function EventHome({ state, onEnter, onRecovery, onRegister, active: enabled }: { active: boolean; state: CompeteState; onEnter(sport: SportId): void; onRecovery(): void; onRegister(): void }) {
  const [page, setPage] = useState(0);
  const active = state.ratings.filter(r => r.optedIn);
  const sleep = state.healthRatings.some(r => r.optedIn);
  const count = active.length + Number(sleep);
  return <>
    <section className="compete-home-section" aria-label="Your events">
      <div className="compete-section-heading"><AppHeading>Your events</AppHeading><AppText role="caption" secondary>{active.length + Number(sleep)} registered</AppText></div>
      <div className={`compete-carousel compete-races${count === 1 ? " is-single" : ""}`} tabIndex={0} aria-label="Registered events carousel" onScroll={event => { const el = event.currentTarget; const width = el.firstElementChild?.getBoundingClientRect().width ?? 0; setPage(competeEventCarouselPageIndex(el.scrollLeft, width + 12, count)); }}>
        {active.map(rating => <RegisteredEventCard key={rating.sport} state={state} sport={rating.sport} active={enabled} onEnter={() => onEnter(rating.sport)} />)}
        {sleep && <button type="button" className="compete-recovery-card" onClick={onRecovery}><EventArt event="sleep" /><CompeteIcon name="sleep" /><AppHeading>Recovery</AppHeading><AppText secondary>Sleep competition</AppText><AppText role="label">View event →</AppText></button>}
      </div>
      {count > 1 && <div className="compete-carousel-dots" aria-label={`Event ${Math.min(page + 1, count)} of ${count}`}>{Array.from({ length: count }, (_, index) => <span key={index} data-active={index === Math.min(page, count - 1)} />)}</div>}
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

export function ExploreEvents({ onChoose, state, now, teamSports }: { onChoose(event: CompeteEvent): void; state: CompeteState; now: Date; teamSports: ReadonlySet<CompeteEvent> }) {
  const categories = COMPETE_CATEGORIES.filter((cat) => cat.events.length > 0);
  return <section id="compete-event-registration" className="compete-home-section" aria-label="Event registration">
    <AppHeading>Event registration</AppHeading>
    {categories.map(category => <div key={category.id} className="compete-category">
      <div className="compete-section-heading"><div><CompeteIcon name={category.id} size={22} /><AppHeading role="label" level={3}>{category.title}</AppHeading></div></div>
      <div className={`compete-carousel compete-sports is-${category.id}`} tabIndex={0} aria-label={`${category.title} events carousel`}>
        {category.events.map(event => <button type="button" key={event} className="compete-sport-card" style={{ "--event-tint": COMPETE_ART_COLORS[event] } as CSSProperties} onClick={() => onChoose(event)}>
          <EventArt event={event} />
          <CompeteIcon name={event} size={28} />
          <AppText role="label">{event === "sleep" ? "Sleep" : sportById(event).name}</AppText>
          <AppText role="caption" secondary>{teamSports.has(event) ? "View formats" : competeRegistrationAction(state, event, now)}</AppText>
        </button>)}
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
  if (editions.length > 0 && onSelectEdition) {
    const ordered = sortSpecialEvents(editions);
    return (
      <section className="compete-home-section" aria-label="Special events">
        <div className="compete-carousel compete-features" tabIndex={0} aria-label="Special events carousel" style={{ alignItems: "flex-start" }}>
          {ordered.map((edition) => {
            const status = specialEventStatusBadge(edition, now);
            const phase = specialEventPhase(edition, now);
            if (edition.entry && state) {
              return (
                <article key={edition.id} className="compete-race-card" style={{ minWidth: 300, maxWidth: 360 }}>
                  <div className="compete-race-heading">
                    <span className="compete-sport-icon"><CompeteIcon name={edition.sport} /></span>
                    <div>
                      <AppText role="label">{edition.title}</AppText>
                      <AppText role="support" secondary>{specialEventFormatLabel(edition.config)}</AppText>
                    </div>
                    <span className="compete-place-badge"><AppText role="caption" secondary>{status}</AppText></span>
                  </div>
                  <div style={{ position: "relative" }}>
                    <CoursePreview sport={edition.sport} queued={phase !== "active"} state={state} />
                    <button
                      type="button"
                      aria-label={`Open ${edition.title} fullscreen`}
                      onClick={() => onSelectEdition(edition)}
                      style={{ position: "absolute", inset: 0, zIndex: 1, padding: 0, border: 0, background: "transparent", cursor: "pointer" }}
                    />
                  </div>
                  <button type="button" className="compete-race-entry" aria-label={`Enter ${edition.title}`} onClick={() => onSelectEdition(edition)}>
                    <AppText role="label">See event</AppText><span aria-hidden="true">→</span>
                  </button>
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
      </section>
    );
  }
  return <section className="compete-home-section" aria-label="Special events"><div className="compete-carousel compete-features" tabIndex={0} aria-label="Crew events carousel">
    {SPORTS.map(sport => <button type="button" key={sport.id} className="compete-feature-banner" onClick={() => onChoose(sport.id)}>
      <EventArt event="running" gold />
      <CompeteIcon name="crew" size={42} />
      <div className="compete-feature-copy"><span className="compete-special-badge"><CompeteIcon name="special" size={12} /><AppText role="caption">Special event</AppText></span><AppHeading role="label">{sport.name} challenge</AppHeading><AppText role="caption">Compete with your crew</AppText></div>
      <span className="compete-feature-arrow" aria-hidden="true">Join →</span>
    </button>)}
  </div></section>;
}
