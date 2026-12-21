"use client";
import { AppParagraph } from "@/ui/section";


import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { accountTimeZone, activityFromSample, competeNow, isProviderLive, manualActivityInstant, parseManualActivity, SPORTS, sportById, type ActivitySample, type ProviderId, type ReadinessSample, type SportId } from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { Sheet } from "@/ui/sheet";

export function ActivityActions({ compact = false, includeSync = true }: { compact?: boolean; includeSync?: boolean }) {
  const { user } = useAuth();
  const owner = useRef(user?.id);
  owner.current = user?.id;
  const { state, dispatch, loadStatus,
    beginSyncReviewBatch,
    endSyncReviewBatch,
  } = useCompete();
  const [open, setOpen] = useState(false);
  const [sport, setSport] = useState<SportId | "">("");
  const [time, setTime] = useState("");
  const [miles, setMiles] = useState("");
  const [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  useEffect(() => {
    if (note !== "Activity added on this device. Account save pending.") return;
    const timer = window.setTimeout(() => setNote(""), 10000);
    return () => window.clearTimeout(timer);
  }, [note]);
  if (!state) return null;
  const ready = Boolean(user) && loadStatus !== "loading" && loadStatus !== "failed";

  async function sync() {
    if (!ready || busy) return;
    const accountId = user!.id;
    const syncable = new Set<ProviderId>(
      (["strava", "garmin", "whoop", "oura"] as const).filter(isProviderLive),
    );
    const providers = state!.links.filter((link) => link.linked && syncable.has(link.provider));
    if (!providers.length) { setNote("Connect a tracker in Athlete to sync activities."); return; }
    setBusy(true);
    beginSyncReviewBatch?.(accountId);
    setNote("");
    const messages: string[] = [];
    try {
      for (const link of providers) {
        if (owner.current !== accountId) return;
        const response = await fetch("/api/fitness/sync", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: link.provider, userId: user!.id }),
        });
        const body = (await response.json()) as { activities?: ActivitySample[]; readiness?: ReadinessSample[]; usedMock?: boolean; persisted?: boolean; error?: string; message?: string };
        if (owner.current !== accountId) return;
        if (!response.ok) { messages.push(`${link.provider}: ${body.message ?? "sync failed. Try again in Athlete."}`); continue; }
        const activities = (body.activities ?? []).flatMap((sample) => {
          const activity = activityFromSample(sample, body.usedMock ? "demo" : "recorded");
          return activity ? [activity] : [];
        });
        dispatch({ type: "apply-sync", provider: link.provider, activities, readiness: (body.readiness ?? []).flatMap((sample) => sample.provider === link.provider ? [{ id: sample.id, provider: link.provider, day: sample.day, score: sample.score }] : []), linkStatus: body.usedMock ? "stub" : "connected" });
        messages.push(body.message ?? (body.usedMock ? `${link.provider}: not connected.` : `${link.provider}: sync complete.`));
      }
      if (owner.current === accountId) setNote(messages.join(" "));
    } catch { if (owner.current === accountId) setNote("Sync could not finish. Retry from Athlete → Connections."); }
    finally {
      endSyncReviewBatch?.(accountId);
      setBusy(false); }
  }

  return (
    <>
    <div
      className={compact ? "focus-chart-actions" : "focus-actions"}
      aria-label="Activity actions"
    >
      {includeSync && <button
        type="button"
        className={compact ? "club-icon-button club-icon-button-primary" : "fb-btn-line"}
        aria-label={busy ? "Syncing activities" : "Sync activities"}
        disabled={!ready || busy}
        onClick={() => void sync()}
      >
        {compact ? (busy ? "…" : "↻") : busy ? "Syncing…" : "Sync activities"}
      </button>}
      <button
        type="button"
        className={compact ? "club-icon-button-dotted" : "fb-btn"}
        aria-label="Add activity"
        disabled={!ready || busy}
        onClick={() => {
          setFormError("");
          setSport("");
          setMiles("");
          setOpen(true);
        }}
      >
        {compact ? (
          <>
            <svg viewBox="0 0 28 28" aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
              <circle cx="14" cy="14" r="12.75" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3.2 4.8" strokeLinecap="round" />
            </svg>
            +
          </>
        ) : (
          "Add activity"
        )}
      </button>
      {!user && !compact && (
          <Link href="/login?next=/today">Sign in to add or sync</Link>
        )}
    </div>
    {note && <AppParagraph typographyRole="caption" role="status" className={compact ? "fb-note focus-sync-status" : "fb-note"}>{note} <Link href="/athlete?panel=connections">Tracker settings</Link> <button type="button" aria-label="Dismiss activity message" onClick={() => setNote("")}>×</button></AppParagraph>}
    <Sheet open={open} onClose={() => setOpen(false)} title="Add manual activity" body="" minimal>
      <form
        style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16, minHeight: "340px" }}
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready || !sport) return;
          const parsed = parseManualActivity(sport, miles, minutes, state.units);
          if (parsed.error !== null) { setFormError(parsed.error); return; }
          const when = manualActivityInstant(time, competeNow(state), accountTimeZone(state));
          if (when.error !== null) { setFormError(when.error); return; }
          const { movingSec, distanceM } = parsed;
          dispatch({ type: "log-manual", sport, movingSec, distanceM, startedAt: when.startedAt, activityId: `manual-${crypto.randomUUID()}` });
          setOpen(false); setMiles(""); setMinutes(""); setTime(""); setSport(""); setNote("Activity added on this device. Account save pending.");
        }}
      >
        <div style={{ display: "grid", gap: 16 }}>
          <label>Sport<select required className="fb-input" value={sport} onChange={(event) => { setSport(event.target.value as SportId); setMiles(""); }}><option value="" disabled>Choose a sport</option>{SPORTS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          {sport && <>
          <label>Duration (minutes)<input className="fb-input" required type="number" min="0.1" max="1440" step="0.1" value={minutes} onChange={(event) => setMinutes(event.target.value)}/></label>
          {sport && sportById(sport).gps && <label>Distance ({state.units === "metric" ? "km" : "mi"})<input className="fb-input" required type="number" min="0" max={state.units === "metric" ? "2000" : "1242"} step="0.01" value={miles} onChange={(event) => setMiles(event.target.value)}/></label>}
          <label>Time of day (optional)<input className="fb-input" type="time" value={time} onChange={event => setTime(event.target.value)} /></label>
          </>}
        </div>
        <div style={{ display: "grid", gap: 12 }}>
          {formError && <AppParagraph typographyRole="caption" role="alert" className="fb-note">{formError}</AppParagraph>}
          {sport && (
            <button
              disabled={
                !ready ||
                !minutes.trim() ||
                (sportById(sport).gps && !miles.trim())
              }
              type="submit"
              className="fb-btn"
            >
              Add activity
            </button>
          )}
        </div>
      </form>
    </Sheet>
  </>
  );
}
