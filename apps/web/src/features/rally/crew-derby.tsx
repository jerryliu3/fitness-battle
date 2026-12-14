"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { crewDerbyOpponent, crewDerbyScore, findCrewRelayEdition, specialEventPhase, specialEventStatusBadge, weeklyCompetitionLastDay, APP_ICON_PATHS, APP_TIMEZONE, type CrewDerby, type SpecialEventEdition, type UnitSystem } from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { CompeteIcon } from "@/features/arena/event-home";
import { CoursePreview } from "@/features/arena/course-preview";
import { SpecialEventFullscreen } from "@/features/arena/special-event-fullscreen";
import { SpecialEventRelayPanel } from "@/features/arena/special-event-relay-panel";
import "@/features/arena/event-home.css";
import { AppHeading, AppText } from "@/ui/section";
import { Sheet } from "@/ui/sheet";

export function CrewDerbyCard({ crewId, sport, units }: { crewId: string; sport?: string; units?: UnitSystem }) {
  const { user, offlineMode } = useAuth();
  const { state } = useCompete();
  const [derby, setDerby] = useState<CrewDerby | null>(null);
  const [relay, setRelay] = useState<SpecialEventEdition | null>(null);
  const [relayOpen, setRelayOpen] = useState(false);
  const [relayFullscreen, setRelayFullscreen] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const reload = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(`/api/crews/derby?crewId=${encodeURIComponent(crewId)}`, { cache: "no-store", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000) });
    if (!response.ok) throw Error("Crew Derby could not refresh.");
    const result = await response.json();
    setDerby(result.derby); setError("");
  }, [crewId]);
  useEffect(() => {
    if (!user || offlineMode) return;
    const controller = new AbortController();
    void reload(controller.signal).catch(() => { if (!controller.signal.aborted) setError("Crew Derby unavailable."); });
    void fetch("/api/special-events", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : { editions: [] }))
      .then((data) => {
        if (controller.signal.aborted) return;
        const list = (Array.isArray(data.editions) ? data.editions : []) as SpecialEventEdition[];
        setRelay(findCrewRelayEdition(list, crewId, sport));
      })
      .catch(() => {});
    const refresh = () => { if (!document.hidden) void reload(controller.signal).catch(() => setError("Crew Derby could not refresh.")); };
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); window.removeEventListener("focus", refresh); };
  }, [user?.id, offlineMode, reload, crewId, sport]);
  const own = derby?.teams.find(team => team.crew_id === crewId);
  const opponent = derby && crewDerbyOpponent(derby, crewId);
  const now = new Date();
  const relayPhase = relay ? specialEventPhase(relay, now) : "registering";
  const relayStatus = relay ? specialEventStatusBadge(relay, now) : "";
  const relayCard = relay ? <>
    <article className="compete-race-card compete-race-cover" style={{ width: "100%", maxWidth: "none" }}>
      {state ? <CoursePreview sport={relay.sport} queued={relayPhase !== "active"} state={state} immersiveCover /> : null}
      <button type="button" className="compete-race-cover-hit" aria-label={`Open ${relay.title}`} onClick={() => setRelayOpen(true)} />
      <div className="compete-race-overlay">
        <span className="compete-sport-icon"><CompeteIcon name={relay.sport} size={22} /></span>
        <div className="compete-race-overlay-copy">
          <AppText role="label">{relay.title}</AppText>
          <div className="compete-last-update">
            {relayPhase === "active" && <span aria-hidden="true" className="compete-live-dot" />}
            <AppText role="support">{relayStatus} · {relay.subtitle || "Daily crew baton relay"}</AppText>
          </div>
        </div>
        <span className="compete-race-overlay-chevron" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d={APP_ICON_PATHS.chevron} /></svg>
        </span>
      </div>
    </article>
    <Sheet open={relayOpen} title={relay.title} body="" minimal onClose={() => setRelayOpen(false)}>
      <div className="crew-editor">
        <SpecialEventRelayPanel edition={relay} crewId={crewId} units={units ?? "us"} />
        {specialEventPhase(relay, new Date()) === "active" || relay.finalizedAt ? (
          <button type="button" className="fb-btn" onClick={() => { setRelayOpen(false); setRelayFullscreen(true); }}>
            {relay.entry ? "Open live heat" : "Watch live heat"}
          </button>
        ) : (
          <Link className="fb-btn" onClick={() => setRelayOpen(false)} href="/arena">Open on Compete</Link>
        )}
      </div>
    </Sheet>
    {relayFullscreen && state ? (
      <SpecialEventFullscreen
        state={state}
        edition={relay}
        busy={false}
        error=""
        onCancel={() => {}}
        onClose={() => setRelayFullscreen(false)}
      />
    ) : null}
  </> : null;
  if (!derby || !own || !opponent) return relayCard;
  return <>
    {relayCard}
    <button type="button" className="crew-derby-card" onClick={() => { setOpen(true); void reload().catch(() => setError("Crew Derby could not refresh.")); }}>
      <AppText role="caption">Crew Derby</AppText>
      <span className="crew-derby-pair"><span><strong>{own.name}</strong><AppText role="value">{crewDerbyScore(derby.sport, own.score, units)}</AppText></span><span aria-hidden="true">vs</span><span><strong>{opponent.name}</strong><AppText role="value">{crewDerbyScore(derby.sport, opponent.score, units)}</AppText></span></span>
    </button>
    <Sheet open={open} title="Crew Derby" body="" minimal onClose={() => setOpen(false)}>
      <div className="crew-editor"><AppText role="caption">{new Date(derby.wave_start).toLocaleDateString("en-US", { timeZone: APP_TIMEZONE })} – {weeklyCompetitionLastDay(new Date(derby.week_end)).toLocaleDateString("en-US", { timeZone: APP_TIMEZONE })} · {derby.sport}</AppText>
      <AppHeading level={3} role="heading">Crew standings</AppHeading>
      {derby.teams.map(team => <div className="crew-derby-standing" key={team.crew_id} aria-label={`${team.name}, place ${team.place}, ${crewDerbyScore(derby.sport, team.score, units)}`}><AppText role="caption">{team.place}</AppText><AppText role="row">{team.name}{team.crew_id === crewId ? " · Us" : ""}</AppText><AppText role="value">{crewDerbyScore(derby.sport, team.score, units)}</AppText></div>)}
      <AppText role="caption" secondary>Each crew’s total is the sum of its registered members’ normal event scores.</AppText>
      {error && <AppText role="caption">{error}</AppText>}
      <Link className="fb-btn" onClick={() => setOpen(false)} href={`/arena?event=${derby.sport}`}>Open sport event</Link></div>
    </Sheet>
  </>;
}
