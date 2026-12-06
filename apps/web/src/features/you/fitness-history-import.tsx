"use client";

import { useEffect, useRef, useState } from "react";
import {
  HISTORY_LOOKBACK_OPTIONS,
  activeMultiplier,
  activityFromSample,
  competeNow,
  dayKey,
  formatAccountDateTime,
  formatHighlightMetric,
  highlightReviewBody,
  historyEffortCredit,
  historyImportResultCopy,
  historyProgressViewModel,
  runCloudHistoryScan,
  sportById,
  type ActivitySample,
  type FitnessHistoryStatus,
  type FitnessHistoryTicket,
  type HistoryEffortAward,
  type HistoryHighlightSummary,
  type HistoryImportMode,
  type HistoryImportProgress,
  type HistoryLookback,
  type ProviderId,
  type SyncReviewReceipt,
} from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { Sheet } from "@/ui/sheet";
import { AppParagraph, AppText, SectionHeader } from "@/ui/section";

import { SyncReview } from "../club/sync-review";

const providers = [{ id: "strava", name: "Strava" }, { id: "whoop", name: "WHOOP" }, { id: "oura", name: "Oura" }] as const;

async function historyRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  const body = await response.json();
  if (!response.ok || body.persisted === false) throw new Error(body.message ?? "History import is unavailable. Please try again.");
  return body as T;
}

type HistoryImportProps = { offer: ProviderId | null; onDismiss: () => void; showSettings?: boolean };

type ImportConfirmation =
  | { pending: true; mode: HistoryImportMode }
  | { pending: false; mode: HistoryImportMode; boost?: HistoryEffortAward; highlightCount?: number };

type HighlightReviewDraft = {
  lease: string;
  provider: ProviderId;
  mode: HistoryImportMode;
  highlights: ActivitySample[];
  summary: HistoryHighlightSummary;
};

function HistoryScanProgressWeb({
  progress,
  onFinishSplitsEarly,
}: {
  progress: HistoryImportProgress;
  onFinishSplitsEarly: () => void;
}) {
  const vm = historyProgressViewModel(progress);
  return (
    <div style={{ display: "grid", gap: 12, padding: "8px 0" }}>
      <AppText role="label">{vm.phaseTitle}</AppText>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={vm.percent}
        style={{ height: 8, borderRadius: 4, background: "var(--app-line, #e0e5dc)", overflow: "hidden" }}
      >
        <div
          style={{
            height: "100%",
            width: `${vm.percent}%`,
            background: "var(--app-action-primary)",
            transition: "width 240ms ease-out",
          }}
        />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <AppText role="caption">{vm.scannedLabel}</AppText>
        <AppText role="caption">{vm.foundLabel}</AppText>
      </div>
      {progress.phase === "analyzing_splits" && (
        <button type="button" className="fb-btn-line" onClick={onFinishSplitsEarly}>
          Finish with found so far
        </button>
      )}
    </div>
  );
}

function HistoryImportResult({ confirmation, onContinue }: {
  confirmation: ImportConfirmation;
  onContinue: () => void;
}) {
  const boost = confirmation.pending ? null : activeMultiplier(confirmation.boost, new Date());
  const headStart = !confirmation.pending && confirmation.boost ? historyEffortCredit(confirmation.boost) : 0;
  const { title, body } = historyImportResultCopy({
    pending: confirmation.pending,
    mode: confirmation.mode,
    boostLabel: boost?.label,
    headStart,
    highlightCount: confirmation.pending ? 0 : confirmation.highlightCount,
  });
  return (
    <Sheet open fullScreen title={title} body={body} onClose={onContinue}>
      <div className="history-import-reveal">
        {boost && <strong className="history-import-reveal-value">{boost.label}</strong>}
        {!confirmation.pending && <button type="button" className="fb-btn" onClick={onContinue}>Continue</button>}
      </div>
    </Sheet>
  );
}

export function HistoryImportPreview() {
  const [confirmation, setConfirmation] = useState<ImportConfirmation | null>(null);
  useEffect(() => {
    if (!confirmation?.pending) return;
    const timer = setTimeout(() => {
      const now = Date.now();
      setConfirmation({
        pending: false,
        mode: "initial",
        boost: {
          multiplier: 3,
          coveredHistoryDays: 90,
          primarySport: "running",
          weeklyVolumes: { running: 35 * 1609.344 },
          startsAt: new Date(now).toISOString(),
          boostEndsAt: new Date(now + 30 * 86_400_000).toISOString(),
        },
      });
    }, 650);
    return () => clearTimeout(timer);
  }, [confirmation]);
  return confirmation
    ? <HistoryImportResult confirmation={confirmation} onContinue={() => { if (!confirmation.pending) setConfirmation(null); }} />
    : <button type="button" className="fb-btn-line" onClick={() => setConfirmation({ pending: true, mode: "initial" })}>Preview history import</button>;
}

export function FitnessHistoryImport(props: HistoryImportProps) {
  const { user } = useAuth();
  return <AccountHistoryImport key={user?.id ?? "guest"} {...props} />;
}

function AccountHistoryImport({ offer, onDismiss, showSettings = true }: HistoryImportProps) {
  const { user, offlineMode } = useAuth();
  const { state, refresh } = useCompete();
  const [status, setStatus] = useState<FitnessHistoryStatus | null>(null);
  const [provider, setProvider] = useState<ProviderId | null>(null);
  const [days, setDays] = useState(90);
  const [lookback, setLookback] = useState<HistoryLookback>("all");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<HistoryImportProgress | null>(null);
  const [confirmation, setConfirmation] = useState<ImportConfirmation | null>(null);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{
    lease: string;
    provider: ProviderId;
    receipt: SyncReviewReceipt;
    highlightIds: string[];
  } | null>(null);
  const [highlightReview, setHighlightReview] = useState<HighlightReviewDraft | null>(null);
  const flight = useRef(false);
  const stopSplits = useRef(false);
  const afterClose = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const live = Boolean(user && !offlineMode);
  const completed = Boolean(state?.calibrated || status?.completed);
  const connected = providers.filter((p) => state?.links.some((l) => l.provider === p.id && l.status === "connected"));

  useEffect(() => {
    if (!live) return;
    if (offer && !providers.some((p) => p.id === offer)) { dismiss.current(); return; }
    let alive = true;
    void historyRequest<FitnessHistoryStatus>("/api/fitness/history").then((result) => {
      if (!alive) return;
      setStatus((current) => (current?.completed ? current : result));
      if (!offer || flight.current) return;
      if (result.completed || state?.calibrated) dismiss.current();
      else { setDays(90); setLookback("all"); setError(""); setProvider(offer); }
    }).catch(() => {
      if (alive) { setError("Could not check history import. Please try again."); if (offer) setProvider(offer); }
    });
    return () => { alive = false; };
  }, [live, offer, state?.calibrated]);

  function close() {
    if (flight.current) return;
    afterClose.current = () => { if (mounted.current) dismiss.current(); };
    setProvider(null);
    setProgress(null);
    setError("");
  }

  async function commitHistoryLease(params: {
    lease: string;
    provider: ProviderId;
    mode: HistoryImportMode;
    confirmed: boolean;
    selected?: readonly string[];
    highlights?: ActivitySample[];
    clear: () => void;
  }) {
    if (flight.current) return;
    flight.current = true;
    try {
      if (params.confirmed) {
        setConfirmation({ pending: true, mode: params.mode });
        if (params.mode === "highlights") {
          const highlights = params.highlights ?? [];
          await historyRequest<{ persisted: boolean; count: number }>("/api/fitness/history", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ provider: params.provider, lease: params.lease, activities: highlights }),
          });
          if (!mounted.current) return;
          setStatus((prev) => prev ? { ...prev, lastHighlightSyncAt: new Date().toISOString() } : prev);
          void refresh({ skipSyncReview: true });
          setConfirmation({ pending: false, mode: "highlights", highlightCount: highlights.length });
        } else {
          const result = await historyRequest<{ boost?: HistoryEffortAward }>("/api/fitness/sync", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ historyLease: params.lease, selected: params.selected ?? [] }),
          });
          if (!mounted.current) return;
          setStatus((prev) => ({
            completed: true,
            provider: params.provider,
            days: Number(days),
            lastHighlightSyncAt: prev?.lastHighlightSyncAt ?? null,
          }));
          void refresh({ skipSyncReview: true });
          setConfirmation({ pending: false, mode: "initial", boost: result.boost, highlightCount: params.highlights?.length ?? 0 });
        }
        return;
      }
      await historyRequest("/api/fitness/history", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lease: params.lease }),
      });
      if (mounted.current) dismiss.current();
    } catch (err) {
      if (mounted.current) {
        setConfirmation(null);
        setError(err instanceof Error ? err.message : "Could not finish the history import.");
        setProvider(params.provider);
        await historyRequest("/api/fitness/history", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lease: params.lease }),
        }).catch(() => {});
      }
    } finally {
      if (mounted.current) params.clear();
      flight.current = false;
    }
  }

  async function importHistory() {
    if (!user || !provider || !live || !state || flight.current) return;
    const id = user.id;
    const mode: HistoryImportMode = completed ? "highlights" : "initial";
    flight.current = true;
    stopSplits.current = false;
    setBusy(true);
    setError("");
    setProgress({ phase: "scanning", windowsDone: 0, windowsTotal: 1, activitiesScanned: 0, splitsAnalyzed: 0, splitsTotal: 0, highlightsFound: 0 });
    let ticket: FitnessHistoryTicket | undefined;
    try {
      ticket = await historyRequest<FitnessHistoryTicket>("/api/fitness/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "highlights" ? { provider, mode: "highlights", lookback } : { provider, days, lookback }),
      });
      if (!mounted.current) return;

      const outcome = await runCloudHistoryScan({
        provider,
        ticket,
        existingActivities: state.activities,
        postScanChunk: (body) =>
          historyRequest("/api/fitness/history/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
        postSplitBatch: (body) =>
          historyRequest("/api/fitness/history/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
        onProgress: (next) => { if (mounted.current) setProgress(next); },
        shouldStopSplits: () => stopSplits.current || !mounted.current,
        isCancelled: () => !mounted.current,
      });
      if (!mounted.current) return;

      if (mode === "initial" && outcome.extracted.kept.length > 0) {
        await historyRequest("/api/fitness/history/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "stage",
            provider,
            historyLease: ticket.lease,
            activities: outcome.extracted.kept,
            readiness: outcome.readiness,
            dailyHealth: outcome.dailyHealth,
            sleepNights: outcome.sleepNights,
          }),
        });
      }
      if (!mounted.current) return;

      const baselineForReview = mode === "initial"
        ? outcome.extracted.baseline.flatMap((sample) => {
            const activity = activityFromSample(sample, "recorded");
            return activity ? [activity] : [];
          })
        : [];

      if (mode === "highlights" && !outcome.extracted.highlights.length) throw new Error("No new personal records found in that time range.");
      if (mode === "initial" && !baselineForReview.length && !outcome.extracted.highlights.length) throw new Error("No activities found for that time range.");

      if (mode === "highlights" || !baselineForReview.length) {
        const draft: HighlightReviewDraft = { lease: ticket.lease, provider, mode, highlights: outcome.extracted.highlights, summary: outcome.extracted.summary };
        afterClose.current = () => { if (mounted.current) setHighlightReview(draft); };
      } else {
        const draft = {
          lease: ticket.lease,
          provider,
          highlightIds: outcome.extracted.highlights.map((h) => h.id),
          receipt: { account: id, day: dayKey(competeNow(state)), activities: baselineForReview, preview: false, confirmBeforeSave: true },
        };
        afterClose.current = () => { if (mounted.current) setReview(draft); };
      }
      setProvider(null);
      ticket = undefined;
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "History import failed. Please try again.");
    } finally {
      if (ticket && mounted.current) {
        await historyRequest("/api/fitness/history", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lease: ticket.lease }) }).catch(() => {});
      }
      flight.current = false;
      if (mounted.current) { setBusy(false); setProgress(null); }
    }
  }

  if (confirmation) {
    return (
      <HistoryImportResult
        confirmation={confirmation}
        onContinue={() => { if (!confirmation.pending) { setConfirmation(null); dismiss.current(); } }}
      />
    );
  }
  if (review && state) {
    return (
      <SyncReview
        receipt={review.receipt}
        state={state}
        onComplete={(selected, quiet) =>
          void commitHistoryLease({
            lease: review.lease,
            provider: review.provider,
            mode: "initial",
            confirmed: !quiet && Boolean(selected?.length || review.highlightIds.length),
            selected: [...new Set([...(selected ?? []), ...review.highlightIds])],
            clear: () => setReview(null),
          })
        }
      />
    );
  }

  return <>
    {showSettings && <section className="fb-card">
      <SectionHeader title={completed ? "Sync record history" : "Import fitness history"} />
      <AppParagraph>
        {completed
          ? "Scan your tracker for personal bests, longest distances, and longest durations without changing your Effort Score."
          : "Import up to 90 days of workouts plus your all-time PB, distance, and duration highlights."}
      </AppParagraph>
      <button
        type="button"
        className="fb-btn-line"
        disabled={busy || !status || !live || !connected.length}
        onClick={() => { setDays(90); setLookback("all"); setError(""); setProvider(connected[0].id); }}
      >
        {completed ? "Sync record history" : "Import fitness history"}
      </button>
      {!connected.length && (
        <AppParagraph>Connect Strava, WHOOP or Oura to import here, or use the mobile app for Apple Health and Health Connect.</AppParagraph>
      )}
      {error && !provider && !highlightReview ? <>
        <AppParagraph role="alert">{error}</AppParagraph>
        <button type="button" className="fb-btn-line" onClick={() => {
          void historyRequest<FitnessHistoryStatus>("/api/fitness/history").then((result) => {
            if (mounted.current) { setStatus(result); setError(""); }
          }).catch(() => {});
        }}>Retry</button>
      </> : null}
    </section>}

    <Sheet
      open={Boolean(provider)}
      title={completed ? "Sync record history" : "Import your fitness history"}
      body={
        completed
          ? "Find progressive time PBs, longest distance, and longest duration milestones across your history."
          : "Choose your baseline window and how far back to scan for personal records. You can re-sync records anytime in Settings."
      }
      onClose={close}
      onClosed={() => { const next = afterClose.current; afterClose.current = null; next?.(); }}
    >
      <div style={{ display: "grid", gap: 16 }}>
        {connected.length > 1 && !offer && !busy ? (
          <label>
            Tracker{" "}
            <select disabled={busy} value={provider ?? ""} onChange={(e) => setProvider(e.target.value as ProviderId)}>
              {connected.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        ) : null}

        {busy && progress ? (
          <HistoryScanProgressWeb progress={progress} onFinishSplitsEarly={() => { stopSplits.current = true; }} />
        ) : (
          <>
            {!completed && (
              <label style={{ display: "grid", gap: 12 }}>Last {days} days (baseline)
                <input
                  type="range"
                  aria-label="History to import in days"
                  min={1}
                  max={90}
                  step={1}
                  value={days}
                  disabled={busy}
                  onChange={(e) => setDays(Number(e.target.value))}
                  style={{ width: "100%", accentColor: "var(--app-action-primary)" }}
                />
              </label>
            )}
            <label style={{ display: "grid", gap: 8 }}>
              Record lookback
              <select aria-label="Record lookback" disabled={busy} value={lookback} onChange={(e) => setLookback(e.target.value as HistoryLookback)}>
                {HISTORY_LOOKBACK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <AppParagraph>
              {completed
                ? "Scans workout summaries and splits automatically without affecting Effort Score."
                : "1–90 days counts toward your Effort Boost. Older records populate your PB charts only."}
            </AppParagraph>
            {error ? <AppParagraph role="alert">{error}</AppParagraph> : null}
            <button type="button" className="fb-btn" disabled={busy} onClick={() => void importHistory()}>
              {completed ? "Scan for records" : `Import ${days} days`}
            </button>
            <button type="button" className="fb-btn-line" disabled={busy} onClick={close}>
              {completed ? "Close" : "Later"}
            </button>
          </>
        )}
      </div>
    </Sheet>

    <Sheet
      open={Boolean(highlightReview)}
      title="Records found"
      body={highlightReview ? highlightReviewBody(highlightReview.summary) : ""}
      onClose={() =>
        highlightReview &&
        void commitHistoryLease({
          lease: highlightReview.lease,
          provider: highlightReview.provider,
          mode: highlightReview.mode,
          confirmed: false,
          clear: () => setHighlightReview(null),
        })
      }
    >
      {highlightReview ? (
        <div style={{ display: "grid", gap: 12 }}>
          {highlightReview.highlights.slice(0, 6).map((item) => (
            <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div>
                <strong>{sportById(item.categorySlug).name}</strong>
                <div>
                  <AppText role="caption">
                    {state ? formatAccountDateTime(state, item.startedAt, { year: true }) : item.startedAt.slice(0, 10)}
                  </AppText>
                </div>
              </div>
              <strong>{formatHighlightMetric(item, state?.units ?? "us")}</strong>
            </div>
          ))}
          {highlightReview.highlights.length > 6 && (
            <AppParagraph>+{highlightReview.highlights.length - 6} more records included</AppParagraph>
          )}
          <button
            type="button"
            className="fb-btn"
            onClick={() =>
              void commitHistoryLease({
                lease: highlightReview.lease,
                provider: highlightReview.provider,
                mode: highlightReview.mode,
                confirmed: true,
                selected: highlightReview.highlights.map((h) => h.id),
                highlights: highlightReview.highlights,
                clear: () => setHighlightReview(null),
              })
            }
          >
            {`Save ${highlightReview.highlights.length} ${highlightReview.highlights.length === 1 ? "record" : "records"}`}
          </button>
          <button
            type="button"
            className="fb-btn-line"
            onClick={() =>
              void commitHistoryLease({
                lease: highlightReview.lease,
                provider: highlightReview.provider,
                mode: highlightReview.mode,
                confirmed: false,
                clear: () => setHighlightReview(null),
              })
            }
          >
            Cancel
          </button>
        </div>
      ) : null}
    </Sheet>
  </>;
}
