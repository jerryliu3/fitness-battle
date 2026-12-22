import { useEffect, useRef, useState } from "react";
import { Animated, Easing, View } from "react-native";
import {
  HISTORY_LOOKBACK_OPTIONS,
  activeMultiplier,
  commitHistoryInBatches,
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
  type ReadinessSample,
  type SleepNight,
  type SyncResult,
} from "@fitness-battle/shared";
import { requestApi } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { createAppleHealthDeps, createHealthConnectDeps, syncAppleHealth, syncHealthConnect } from "../lib/device-health";
import { mobileEnv } from "../lib/env";
import { providersForDevice } from "../lib/platform-providers";
import { useThemeColors } from "../theme";
import { FocusButton, FocusSegments, FocusSheet } from "../ui/focus";
import { NumberPicker } from "../ui/form-picker";
import { AppText, SectionHeader } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";

const supported = new Set(["apple_health", "google_health", "strava", "whoop", "oura"]);

type HistoryImportProps = { offer: ProviderId | null; onDismiss: () => void; showSettings?: boolean };

type ImportConfirmation =
  | { pending: true; mode: HistoryImportMode }
  | { pending: false; mode: HistoryImportMode; boost?: HistoryEffortAward; highlightCount?: number; importedCount?: number; truncated?: boolean };

type HighlightReviewDraft = {
  lease: string;
  provider: ProviderId;
  mode: HistoryImportMode;
  highlights: ActivitySample[];
  summary: HistoryHighlightSummary;
};

function HistoryScanProgressView({
  progress,
  onFinishSplitsEarly,
}: {
  progress: HistoryImportProgress;
  onFinishSplitsEarly: () => void;
}) {
  const c = useThemeColors();
  const reduced = useReducedMotion();
  const vm = historyProgressViewModel(progress);
  const barAnim = useRef(typeof Animated?.Value === "function" ? new Animated.Value(vm.fraction) : null).current;
  const pulseAnim = useRef(typeof Animated?.Value === "function" ? new Animated.Value(0.6) : null).current;

  useEffect(() => {
    if (!barAnim || typeof Animated?.timing !== "function") return;
    Animated.timing(barAnim, {
      toValue: vm.fraction,
      duration: reduced ? 0 : 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [barAnim, vm.fraction, reduced]);

  useEffect(() => {
    if (!pulseAnim || reduced || typeof Animated?.loop !== "function") return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.45, duration: 750, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim, reduced]);

  const widthInterpolate = barAnim
    ? barAnim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] })
    : `${vm.percent}%`;

  return (
    <View style={{ gap: 14, paddingVertical: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Animated.View
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: c.tennis,
            ...(pulseAnim ? { opacity: pulseAnim } : {}),
          }}
        />
        <AppText role="label">{vm.phaseTitle}</AppText>
      </View>

      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.line, overflow: "hidden" }}>
        {barAnim ? (
          <Animated.View style={{ height: "100%", width: widthInterpolate, backgroundColor: c.tennis, borderRadius: 4 }} />
        ) : (
          <View style={{ height: "100%", width: `${vm.percent}%`, backgroundColor: c.tennis }} />
        )}
      </View>

      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
        <AppText role="caption" secondary>{vm.scannedLabel}</AppText>
        <AppText role="caption" secondary>{vm.foundLabel}</AppText>
      </View>

      {progress.phase === "analyzing_splits" && (
        <FocusButton secondary label="Finish with found so far" onPress={onFinishSplitsEarly} />
      )}
    </View>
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
    importedCount: confirmation.pending ? 0 : confirmation.importedCount,
    truncated: confirmation.pending ? false : confirmation.truncated,
  });
  return (
    <FocusSheet open fullScreen title={title} body={body} onClose={onContinue}>
      <View style={{ alignItems: "center", gap: 24, paddingBlock: 24 }}>
        {boost && <AppText role="display">{boost.label}</AppText>}
        {!confirmation.pending && <FocusButton label="Continue" onPress={onContinue} />}
      </View>
    </FocusSheet>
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
    : <FocusButton secondary label="Preview history import" onPress={() => setConfirmation({ pending: true, mode: "initial" })} />;
}

export function FitnessHistoryImport(props: HistoryImportProps) {
  const { user } = useAuth();
  return <AccountHistoryImport key={user?.id ?? "guest"} {...props} />;
}

function AccountHistoryImport({ offer, onDismiss, showSettings = true }: HistoryImportProps) {
  const { user, accessToken, offlineMode } = useAuth();
  const { state, refresh } = useCompeteStore();
  const [status, setStatus] = useState<FitnessHistoryStatus | null>(null);
  const [provider, setProvider] = useState<ProviderId | null>(null);
  const [days, setDays] = useState("90");
  const [lookback, setLookback] = useState<HistoryLookback>("all");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<HistoryImportProgress | null>(null);
  const [confirmation, setConfirmation] = useState<ImportConfirmation | null>(null);
  const [error, setError] = useState("");
  const [highlightReview, setHighlightReview] = useState<HighlightReviewDraft | null>(null);
  const flight = useRef(false);
  const stopSplits = useRef(false);
  const afterClose = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const live = Boolean(user && accessToken && !offlineMode);
  const completed = Boolean(state?.calibrated || status?.completed);
  const providers = providersForDevice().filter(
    (p) => supported.has(p.id) && state?.links.some((l) => l.provider === p.id && l.status === "connected"),
  );

  useEffect(() => {
    if (!live) return;
    if (offer && !supported.has(offer)) { dismiss.current(); return; }
    let alive = true;
    void requestApi<FitnessHistoryStatus>(mobileEnv.apiUrl, accessToken, "/api/fitness/history").then((result) => {
      if (!alive) return;
      setStatus((current) => (current?.completed ? current : result));
      if (!offer || flight.current) return;
      if (result.completed || state?.calibrated) dismiss.current();
      else { setDays("90"); setLookback("all"); setError(""); setProvider(offer); }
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
          await requestApi<{ persisted: boolean; count: number }>(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
            method: "PATCH",
            body: { provider: params.provider, lease: params.lease, activities: highlights },
          });
          if (!mounted.current) return;
          setStatus((prev) => prev ? { ...prev, lastHighlightSyncAt: new Date().toISOString() } : prev);
          void refresh({ skipSyncReview: true });
          setConfirmation({ pending: false, mode: "highlights", highlightCount: highlights.length });
        } else {
          const result = await requestApi<{ boost?: HistoryEffortAward }>(mobileEnv.apiUrl, accessToken, "/api/fitness/sync", {
            method: "PATCH",
            body: { historyLease: params.lease, selected: params.selected ?? [] },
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
      await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
        method: "DELETE",
        body: { lease: params.lease },
      });
      if (mounted.current) dismiss.current();
    } catch (err) {
      if (mounted.current) {
        setConfirmation(null);
        setError(err instanceof Error ? err.message : "Could not finish the history import.");
        setProvider(params.provider);
        await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
          method: "DELETE",
          body: { lease: params.lease },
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
    const token = accessToken;
    const mode: HistoryImportMode = completed ? "highlights" : "initial";
    flight.current = true;
    stopSplits.current = false;
    setBusy(true);
    setError("");
    setProgress({ phase: "scanning", windowsDone: 0, windowsTotal: 1, activitiesScanned: 0, splitsAnalyzed: 0, splitsTotal: 0, highlightsFound: 0 });
    let ticket: FitnessHistoryTicket | undefined;
    try {
      ticket = await requestApi<FitnessHistoryTicket>(mobileEnv.apiUrl, token, "/api/fitness/history", {
        body: mode === "highlights" ? { provider, mode: "highlights", lookback } : { provider, days: Number(days), lookback },
      });
      if (!mounted.current) return;

      let highlightSamples: ActivitySample[] = [];
      let keptSamples: ActivitySample[] = [];
      let truncated = false;
      let readiness: ReadinessSample[] = [];
      let dailyHealth: SyncResult["dailyHealth"] = [];
      let sleepNights: SleepNight[] = [];
      let summary: HistoryHighlightSummary = { pbCount: 0, distanceCount: 0, durationCount: 0, totalHighlights: 0 };

      if (provider === "apple_health" || provider === "google_health") {
        const deps = {
          syncRange: ticket,
          historyLease: ticket.lease,
          reviewHistory: mode === "initial",
          highlightSince: ticket.highlightSince ?? ticket.since,
          baselineSince: ticket.baselineSince ?? ticket.since,
          historyMode: mode,
          existingActivities: state.activities,
          onProgress: (next: HistoryImportProgress) => { if (mounted.current) setProgress(next); },
          shouldStopSplits: () => stopSplits.current || !mounted.current,
          getAccessToken: async () => ({ token: token ?? undefined, userId: id }),
        };
        const result = provider === "apple_health"
          ? await syncAppleHealth(createAppleHealthDeps(deps))
          : await syncHealthConnect(createHealthConnectDeps(deps));
        if (!result.ok) throw new Error(result.message);
        if (result.extracted) ({ highlights: highlightSamples, summary } = result.extracted);
        keptSamples = result.kept ?? result.activities ?? [];
        truncated = Boolean(result.truncated);
        readiness = [];
        dailyHealth = result.healthExtra?.dailyHealth ?? [];
        sleepNights = result.healthExtra?.sleepNights ?? [];
      } else {
        const outcome = await runCloudHistoryScan({
          provider,
          ticket,
          existingActivities: state.activities,
          postScanChunk: (body) => requestApi(mobileEnv.apiUrl, token, "/api/fitness/history/scan", { body }),
          postSplitBatch: (body) => requestApi(mobileEnv.apiUrl, token, "/api/fitness/history/scan", { body }),
          onProgress: (next) => { if (mounted.current) setProgress(next); },
          shouldStopSplits: () => stopSplits.current || !mounted.current,
          isCancelled: () => !mounted.current,
        });
        if (!mounted.current) return;
        ({ highlights: highlightSamples, summary } = outcome.extracted);
        keptSamples = outcome.kept;
        truncated = outcome.truncated;
        readiness = outcome.readiness;
        dailyHealth = outcome.dailyHealth;
        sleepNights = outcome.sleepNights;
      }
      if (!mounted.current) return;

      if (mode === "highlights") {
        if (!highlightSamples.length) throw new Error("No new personal records found in that time range.");
        const draft: HighlightReviewDraft = { lease: ticket.lease, provider, mode, highlights: highlightSamples, summary };
        afterClose.current = () => { if (mounted.current) setHighlightReview(draft); };
        setProvider(null);
        ticket = undefined;
        return;
      }

      if (!keptSamples.length) throw new Error("No activities found for that time range.");

      await commitHistoryInBatches(keptSamples, async (batch) => {
        await requestApi(mobileEnv.apiUrl, token, "/api/fitness/history", {
          method: "PUT",
          body: { action: "batch", provider, lease: ticket!.lease, activities: batch },
        });
      });
      const lastActivityAt = keptSamples.map((a) => a.startedAt).sort().at(-1) ?? null;
      const result = await requestApi<{ boost?: HistoryEffortAward }>(mobileEnv.apiUrl, token, "/api/fitness/history", {
        method: "PUT",
        body: {
          action: "complete",
          provider,
          lease: ticket.lease,
          readiness,
          dailyHealth,
          sleepNights,
          lastActivityAt,
        },
      });
      if (!mounted.current) return;
      ticket = undefined;
      setProvider(null);
      setStatus((prev) => ({
        completed: true,
        provider,
        days: Number(days),
        lastHighlightSyncAt: prev?.lastHighlightSyncAt ?? null,
      }));
      void refresh({ skipSyncReview: true });
      setConfirmation({
        pending: false,
        mode: "initial",
        boost: result.boost,
        highlightCount: highlightSamples.length,
        importedCount: keptSamples.length,
        truncated,
      });
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "History import failed. Please try again.");
    } finally {
      if (ticket) {
        await requestApi(mobileEnv.apiUrl, token, "/api/fitness/history", { method: "DELETE", body: { lease: ticket.lease } }).catch(() => {});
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

  return <>
    {showSettings && (
      <View style={{ gap: 12 }}>
        <SectionHeader title={completed ? "Sync record history" : "Import fitness history"} />
        <AppText secondary>
          {completed
            ? "Scan your tracker for personal bests, longest distances, and longest durations. Doesn't change your Effort Score."
            : "Import up to 3,000 workouts from your tracker (most recent first) plus all your personal records."}
        </AppText>
        <FocusButton
          secondary
          label={completed ? "Sync record history" : "Import fitness history"}
          disabled={busy || !status || !live || !providers.length}
          onPress={() => { setDays("90"); setLookback("all"); setError(""); setProvider(providers[0].id); }}
        />
        {!providers.length && (
          <AppText secondary>
            Connect Apple Health, Health Connect, Strava, WHOOP or Oura to import history. Demo and offline accounts have no linked tracker, so import stays unavailable until you connect on Athlete.
          </AppText>
        )}
        {error && !provider && !highlightReview ? <>
          <AppText secondary>{error}</AppText>
          <FocusButton secondary label="Retry" onPress={() => {
            void requestApi<FitnessHistoryStatus>(mobileEnv.apiUrl, accessToken, "/api/fitness/history").then((result) => {
              if (mounted.current) { setStatus(result); setError(""); }
            }).catch(() => {});
          }} />
        </> : null}
      </View>
    )}

    <FocusSheet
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
      <View style={{ gap: 16 }}>
        {providers.length > 1 && !offer && !busy
          ? providers.map((p) => (
              <FocusButton key={p.id} secondary={provider !== p.id} label={p.name} disabled={busy} onPress={() => setProvider(p.id)} />
            ))
          : null}

        {busy && progress ? (
          <HistoryScanProgressView progress={progress} onFinishSplitsEarly={() => { stopSplits.current = true; }} />
        ) : (
          <>
            {!completed && <NumberPicker label="Recent baseline" value={days} onChange={setDays} max={90} unit="days" />}
            <View style={{ gap: 6 }}>
              <AppText role="label">Record lookback</AppText>
              <FocusSegments compact label="Record lookback" value={lookback} options={HISTORY_LOOKBACK_OPTIONS} onChange={setLookback} />
            </View>
            <AppText secondary>
              {completed
                ? "Scans workout summaries and splits automatically without affecting Effort Score."
                : "Up to 3,000 workouts are imported into your training history. The last 1–90 days calibrate your Effort Boost."}
            </AppText>
            {error ? <AppText secondary>{error}</AppText> : null}
            <FocusButton
              label={completed ? "Scan for records" : `Import ${days} days`}
              disabled={busy || (!completed && (!Number.isInteger(Number(days)) || Number(days) < 1 || Number(days) > 90))}
              onPress={() => void importHistory()}
            />
            <FocusButton secondary label={completed ? "Close" : "Later"} disabled={busy} onPress={close} />
          </>
        )}
      </View>
    </FocusSheet>

    <FocusSheet
      open={Boolean(highlightReview)}
      title="Records found"
      body={highlightReview ? highlightReviewBody(highlightReview.summary) : undefined}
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
        <View style={{ gap: 12 }}>
          {highlightReview.highlights.slice(0, 6).map((item) => (
            <View key={item.id} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <AppText role="label">{sportById(item.categorySlug).name}</AppText>
                <AppText role="caption" secondary>
                  {state ? formatAccountDateTime(state, item.startedAt, { year: true }) : item.startedAt.slice(0, 10)}
                </AppText>
              </View>
              <AppText role="label">{formatHighlightMetric(item, state?.units ?? "us")}</AppText>
            </View>
          ))}
          {highlightReview.highlights.length > 6 && (
            <AppText role="caption" secondary>+{highlightReview.highlights.length - 6} more records included</AppText>
          )}
          <FocusButton
            label={`Save ${highlightReview.highlights.length} ${highlightReview.highlights.length === 1 ? "record" : "records"}`}
            onPress={() =>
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
          />
          <FocusButton
            secondary
            label="Cancel"
            onPress={() =>
              void commitHistoryLease({
                lease: highlightReview.lease,
                provider: highlightReview.provider,
                mode: highlightReview.mode,
                confirmed: false,
                clear: () => setHighlightReview(null),
              })
            }
          />
        </View>
      ) : null}
    </FocusSheet>
  </>;
}
