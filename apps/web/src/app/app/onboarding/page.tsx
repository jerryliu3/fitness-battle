"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  GUEST_INTRO_DRAFT_KEY,
  GUEST_SIGNUP_PENDING_KEY,
  INTEGRATION_ICONS,
  ONBOARDING_SETUP_TITLES as titles,
  PROVIDERS,
  SPORTS,
  athleteCardModel,
  commitOnboardingCalibrationSamples,
  detectDeviceTimeZone,
  filterHighlightSamplesForRecordReview,
  guestIntroForAccount,
  isGuestPhoto,
  onboardingAthleteCard,
  onboardingAthleteCardWithSyncedRecords,
  onboardingCalibrationChecklist,
  isOnboardingHistoryImportLockedError,
  onboardingRecordsFromExistingActivities,
  onboardingCountryAndUnitsFromLocale,
  onboardingPortrait,
  onboardingRhythmDesign,
  onboardingRhythmScore,
  onboardingWorldCircuitForSport,
  rankForElo,
  resolveOnboardingEventsToJoin,
  runCloudHistoryScan,
  sportById,
  type ActivitySample,
  type FitnessHistoryTicket,
  type HistoryImportProgress,
  type OnboardingRhythmId,
  type ProviderId,
  type SportId,
  type SyncedPersonalRecordItem,
  type UnitSystem,
} from "@fitness-battle/shared";
import { CountryCombobox } from "@/ui/country-combobox";
import { BackButton } from "@/ui/back-button";
import { Sheet } from "@/ui/sheet";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import { AuthGate } from "@/components/auth-gate";
import { useAuth } from "@/components/auth-context";
import { useCompete } from "@/components/compete-context";
import { AthleteCrest } from "@/features/athlete-card/athlete-crest";
import { PortraitPicker } from "@/features/you/portrait-picker";
import { OnboardingUnits } from "@/features/club/onboarding-units";
import { resolvePostOnboardingPath } from "@/lib/auth/login-redirect";
import { createClient } from "@/lib/supabase/client";
import { uploadWebProfileAvatar } from "@/lib/profile/avatar-upload";
import { EventRegistration } from "@/features/arena/event-registration";
import { CoursePreview } from "@/features/arena/course-preview";
import "@/features/arena/event-home.css";
import { readGuestIntroDraft } from "@/lib/guest-intro";
import "@/features/club/onboarding.css";

const WEB_PROVIDERS = PROVIDERS.filter((p) => p.id !== "apple_health" && p.id !== "google_health");
const WEB_PROVIDER_IDS = new Set<ProviderId>(WEB_PROVIDERS.map((p) => p.id));

function detectBrowserLocaleDefaults(): { countryCode: string; units: UnitSystem } {
  const tag = typeof navigator !== "undefined" ? navigator.language : undefined;
  return onboardingCountryAndUnitsFromLocale({ languageTag: tag });
}

async function historyJson<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  const body = await response.json();
  if (!response.ok || body.persisted === false) {
    throw new Error(body.message ?? "History import is unavailable. Please try again.");
  }
  return body as T;
}

function Setup({ preview }: { preview: boolean }) {
  const { state, dispatch, loadStatus, refresh } = useCompete();
  const { user, offlineMode } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const previewSport = preview ? SPORTS.find((item) => item.id === params.get("sport"))?.id : undefined;
  const finished = useRef(false);
  const top = useRef<HTMLElement>(null);
  const key = `onboarding-draft:v8:${user?.id ?? "guest"}`;
  const [loadedKey, setLoadedKey] = useState("");
  const [step, setStep] = useState(0);
  const [registered, setRegistered] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const owner = useRef(user?.id);
  owner.current = user?.id;
  useEffect(() => () => { owner.current = undefined; }, []);

  const localeDefaults = useMemo(() => detectBrowserLocaleDefaults(), []);
  const [name, setName] = useState("");
  const [countryCode, setCountryCode] = useState(localeDefaults.countryCode);
  const [sport, setSport] = useState<SportId>("running");
  const [selectedSports, setSelectedSports] = useState<SportId[]>([]);
  const [rhythm, setRhythm] = useState<OnboardingRhythmId>("regular");
  const [units, setUnits] = useState<UnitSystem>(localeDefaults.units);
  const [timezone, setTimezone] = useState(() => detectDeviceTimeZone());
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [avatarPortraitChoice, setAvatarPortraitChoice] = useState<import("@fitness-battle/shared").Portrait | undefined>();
  const [guestImported, setGuestImported] = useState(false);

  // Card Studio sheets
  const [portraitPickerOpen, setPortraitPickerOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Wearables & Calibration
  const [selectedProvider, setSelectedProvider] = useState<ProviderId | null>(null);
  const [skipWarningOpen, setSkipWarningOpen] = useState(false);
  const [wearableBusy, setWearableBusy] = useState(false);
  const [wearableNote, setWearableNote] = useState<string | null>(null);
  const [calibrationMode, setCalibrationMode] = useState<"sync" | "provisional">("provisional");
  const [calibrationProvider, setCalibrationProvider] = useState<ProviderId | null>(null);
  const [calibStep, setCalibStep] = useState(0);
  const [calibDone, setCalibDone] = useState(false);
  const [calibError, setCalibError] = useState<string | null>(null);
  const [scanStats, setScanStats] = useState<{
    scanned: number;
    found: number;
    verified: boolean;
    personalRecords: SyncedPersonalRecordItem[];
  }>({
    scanned: 0,
    found: 0,
    verified: false,
    personalRecords: [],
  });
  const [alertsBusy, setAlertsBusy] = useState(false);
  const [alertsDialogOpen, setAlertsDialogOpen] = useState(false);
  const [ticketSport, setTicketSport] = useState<SportId>("running");
  const alertsHandled = useRef(false);
  const calibrationStartedForRun = useRef<string | null>(null);
  const calibrationSnapshotRef = useRef<{
    runKey: string;
    foundCount: number;
    scannedCount: number;
    verified: boolean;
    personalRecords: SyncedPersonalRecordItem[];
  } | null>(null);
  const calibDoneRef = useRef(calibDone);
  useEffect(() => {
    calibDoneRef.current = calibDone;
  }, [calibDone]);
  const [pendingHighlightCommit, setPendingHighlightCommit] = useState<{
    provider: ProviderId;
    lease: string;
    highlightSamples: ActivitySample[];
  } | null>(null);
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(() => new Set());
  const [recordsBusy, setRecordsBusy] = useState(false);

  useEffect(() => { top.current?.scrollIntoView({ block: "start" }); }, [step]);

  useEffect(() => {
    if (!state) return;
    let saved: Record<string, unknown> | null = null;
    let pending: string | null = null;
    try {
      const raw: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (!preview && raw && typeof raw === "object") saved = raw as Record<string, unknown>;
      pending = localStorage.getItem(GUEST_SIGNUP_PENDING_KEY);
    } catch {}
    const guest = preview ? null : guestIntroForAccount(readGuestIntroDraft(), pending, user?.email);
    const initialSport = previewSport ?? guest?.sport ?? state.primary;
    finished.current = false;

    const returnProviderParam = params.get("calibratedProvider") as ProviderId | null;
    const returnProvider = returnProviderParam && WEB_PROVIDER_IDS.has(returnProviderParam) ? returnProviderParam : null;
    const savedStep = returnProvider
      ? 2
      : Math.max(0, Math.min(4, Math.trunc(Number(saved?.step) || 0)));

    if (returnProvider) {
      setCalibrationMode("sync");
      setCalibrationProvider(returnProvider);
      setSelectedProvider(returnProvider);
    } else if (typeof saved?.calibrationMode === "string") {
      setCalibrationMode(saved.calibrationMode === "sync" ? "sync" : "provisional");
      const savedProvider =
        typeof saved.calibrationProvider === "string" && WEB_PROVIDER_IDS.has(saved.calibrationProvider as ProviderId)
          ? (saved.calibrationProvider as ProviderId)
          : null;
      if (savedProvider) {
        setCalibrationProvider(savedProvider);
        setSelectedProvider(savedProvider);
      }
    }

    const rawName = typeof saved?.name === "string"
      ? saved.name
      : guest?.name?.trim()
        ? guest.name
        : user?.displayName || state.name;
    setStep(savedStep);
    setRegistered(false);
    setName(rawName);
    setCountryCode(
      typeof saved?.countryCode === "string" && saved.countryCode
        ? saved.countryCode
        : guest?.countryCode || state.countryCode || localeDefaults.countryCode,
    );
    setUnits(
      saved?.units === "us" || saved?.units === "metric"
        ? saved.units
        : state.countryCode
          ? state.units
          : localeDefaults.units,
    );
    setSport(initialSport);
    setSelectedSports(guest?.selectedSports?.length ? guest.selectedSports : [initialSport]);
    setRhythm(
      guest?.rhythm
        ?? (typeof saved?.rhythm === "string" ? (saved.rhythm as OnboardingRhythmId) : "regular"),
    );
    setTimezone(typeof saved?.timezone === "string" ? saved.timezone : detectDeviceTimeZone());
    setPhotoDataUrl(guest?.photo);
    setGuestImported(Boolean(guest));
    setLoadedKey(key);
  }, [key, preview, previewSport, user?.email, Boolean(state), params]);

  useEffect(() => {
    if (loadedKey !== key || preview) return;
    try {
      sessionStorage.setItem(key, JSON.stringify({ step, name, countryCode, units, timezone, rhythm, calibrationMode, calibrationProvider }));
    } catch {}
  }, [loadedKey, key, preview, step, name, countryCode, units, timezone, rhythm, calibrationMode, calibrationProvider]);

  useEffect(() => {
    if (!preview && state?.onboardingCompleted) router.replace(resolvePostOnboardingPath(params.get("next")));
  }, [preview, state?.onboardingCompleted, params, router]);

  const canWrite = loadStatus === "ready" || loadStatus === "local";

  // Real calibration / history backfill runner on Screen 8
  useEffect(() => {
    if (step !== 2 || loadedKey !== key) return;
    const runKey = `${calibrationMode}:${calibrationProvider ?? "none"}:${preview ? "preview" : "live"}`;
    let alive = true;

    const instant =
      typeof window === "undefined"
      || typeof window.matchMedia !== "function"
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const finishSteps = async (
      foundCount: number,
      scannedCount: number,
      verified: boolean,
      personalRecords: SyncedPersonalRecordItem[],
      replay: "full" | "instant" = "full",
    ) => {
      const pause = (ms: number) =>
        instant || ms <= 0 ? Promise.resolve() : new Promise<void>((resolve) => setTimeout(resolve, ms));

      const commitCalibration = () => {
        calibrationSnapshotRef.current = { runKey, foundCount, scannedCount, verified, personalRecords };
        const selected = new Set(personalRecords.map((record) => record.id));
        setSelectedRecordIds(selected);
        setScanStats({ scanned: scannedCount, found: foundCount, verified, personalRecords });
        setCalibStep(4);
        setCalibDone(true);
      };

      if (replay === "instant") {
        if (!alive) return;
        commitCalibration();
        return;
      }

      if (!alive) return;
      setCalibStep(1);
      if (scannedCount > 0 && !instant) {
        for (const frac of [0.25, 0.55, 0.85, 1]) {
          if (!alive) return;
          setScanStats((prev) => ({ ...prev, scanned: Math.max(prev.scanned, Math.round(scannedCount * frac)) }));
          await pause(375);
        }
      } else {
        await pause(1500);
      }

      if (!alive) return;
      setCalibStep(2);
      if (foundCount > 0 && !instant) {
        for (const frac of [0.35, 0.7, 1]) {
          if (!alive) return;
          setScanStats((prev) => ({
            ...prev,
            scanned: scannedCount,
            found: Math.max(prev.found, Math.round(foundCount * frac)),
          }));
          await pause(500);
        }
      } else {
        setScanStats((prev) => ({ ...prev, scanned: scannedCount, found: foundCount }));
        await pause(1500);
      }

      if (!alive) return;
      setCalibStep(3);
      setScanStats({ scanned: scannedCount, found: foundCount, verified, personalRecords });
      setSelectedRecordIds(new Set(personalRecords.map((record) => record.id)));
      await pause(1500);

      if (!alive) return;
      setCalibStep(4);
      await pause(1500);
      if (!alive) return;
      commitCalibration();
    };

    if (calibrationStartedForRun.current === runKey) {
      if (calibDoneRef.current) return;
      const snap = calibrationSnapshotRef.current;
      if (snap?.runKey === runKey) {
        void finishSteps(snap.foundCount, snap.scannedCount, snap.verified, snap.personalRecords, "instant");
        return () => { alive = false; };
      }
      calibrationStartedForRun.current = null;
    }
    calibrationStartedForRun.current = runKey;
    setCalibDone(false);
    setCalibError(null);
    setCalibStep(0);
    setScanStats({ scanned: 0, found: 0, verified: false, personalRecords: [] });

    if (preview || calibrationMode === "provisional" || !user || !state || offlineMode) {
      void finishSteps(0, 0, false, []);
      return () => { alive = false; };
    }

    const activeProvider = calibrationProvider ?? selectedProvider ?? "strava";
    void (async () => {
      let scannedCount = 0;
      let foundCount = 0;
      let verified = false;
      let personalRecords: SyncedPersonalRecordItem[] = [];
      let ticket: FitnessHistoryTicket | undefined;

      try {
        setCalibStep(1);
        if (activeProvider === "garmin") {
          await finishSteps(0, 0, false, []);
          return;
        }

        ticket = await historyJson<FitnessHistoryTicket>("/api/fitness/history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: activeProvider, days: 90, lookback: "all" }),
        });
        if (!alive) return;

        const outcome = await runCloudHistoryScan({
          provider: activeProvider,
          ticket,
          existingActivities: state.activities,
          postScanChunk: (body) =>
            historyJson("/api/fitness/history/scan", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }),
          postSplitBatch: (body) =>
            historyJson("/api/fitness/history/scan", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }),
          onProgress: (p: HistoryImportProgress) => {
            if (!alive) return;
            scannedCount = p.activitiesScanned;
            setScanStats((prev) => ({ ...prev, scanned: p.activitiesScanned }));
          },
          shouldStopSplits: () => !alive,
          isCancelled: () => !alive,
        });
        if (!alive) return;

        if (outcome.extracted.kept.length > 0) {
          await historyJson("/api/fitness/history/scan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "stage",
              provider: activeProvider,
              historyLease: ticket.lease,
              activities: outcome.extracted.kept,
              readiness: outcome.readiness,
              dailyHealth: outcome.dailyHealth,
              sleepNights: outcome.sleepNights,
            }),
          });
        }

        const committed = await commitOnboardingCalibrationSamples({
          provider: activeProvider,
          lease: ticket.lease,
          baselineSamples: outcome.extracted.baseline,
          highlightSamples: outcome.extracted.highlights,
          existingActivities: state.activities,
          units,
          scannedCount,
          isAlive: () => alive,
          onSyncStep: () => setCalibStep(2),
          deferHighlightCommit: outcome.extracted.highlights.length > 0,
          commitBaseline: async (selected) => {
            await historyJson("/api/fitness/sync", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ historyLease: ticket!.lease, selected }),
            });
          },
          commitHighlights: async (provider, lease, activities) => {
            await historyJson("/api/fitness/history", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ provider, lease, activities }),
            });
          },
          releaseLease: async (lease) => {
            await historyJson("/api/fitness/history", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ lease }),
            });
          },
          onVerifiedRefresh: () => refresh({ skipSyncReview: true }),
        });
        foundCount = committed.foundCount;
        scannedCount = committed.scannedCount;
        verified = committed.verified;
        personalRecords = committed.personalRecords;
        if (committed.deferredHighlights.length > 0 && ticket) {
          setPendingHighlightCommit({
            provider: activeProvider,
            lease: ticket.lease,
            highlightSamples: committed.deferredHighlights,
          });
        } else {
          setPendingHighlightCommit(null);
        }
        if (!committed.leaseOpen) ticket = undefined;
      } catch (err) {
        if (alive && state) {
          const message = err instanceof Error ? err.message : "";
          if (isOnboardingHistoryImportLockedError(message)) {
            const recovered = onboardingRecordsFromExistingActivities(state.activities, units, { provider: activeProvider });
            foundCount = recovered.foundCount;
            scannedCount = Math.max(scannedCount, recovered.foundCount);
            verified = recovered.verified;
            personalRecords = recovered.personalRecords;
            setCalibError(null);
          } else {
            setCalibError(message || "Could not finish history calibration.");
          }
        }
      } finally {
        if (ticket) {
          await historyJson("/api/fitness/history", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lease: ticket.lease }),
          }).catch(() => {});
        }
      }

      if (alive) await finishSteps(foundCount, scannedCount, verified, personalRecords);
    })();

    return () => { alive = false; };
  }, [step, loadedKey, key, calibrationMode, calibrationProvider, preview]);

  const eventsToJoin = resolveOnboardingEventsToJoin(sport, selectedSports);

  const commitPendingHighlights = async (selected: Set<string>) => {
    const pending = pendingHighlightCommit;
    if (!pending || offlineMode) return;
    const activities = filterHighlightSamplesForRecordReview(
      pending.highlightSamples,
      scanStats.personalRecords,
      selected,
    );
    if (activities.length > 0) {
      await historyJson("/api/fitness/history", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: pending.provider, lease: pending.lease, activities }),
      });
    }
    await historyJson("/api/fitness/history", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lease: pending.lease }),
    }).catch(() => {});
    setPendingHighlightCommit(null);
    await refresh({ skipSyncReview: true });
  };

  const goToTicketStep = () => {
    setTicketSport(eventsToJoin[0] ?? sport);
    setStep(4);
  };

  const advanceAfterCalibration = () => {
    if (scanStats.personalRecords.length > 0) {
      setSelectedRecordIds(new Set(scanStats.personalRecords.map((record) => record.id)));
      setStep(3);
      return;
    }
    void commitPendingHighlights(new Set())
      .then(goToTicketStep)
      .catch((err) => setCalibError(err instanceof Error ? err.message : "Could not save personal records."));
  };

  const finishRecordReview = () => {
    setRecordsBusy(true);
    void commitPendingHighlights(selectedRecordIds)
      .then(goToTicketStep)
      .catch((err) => setCalibError(err instanceof Error ? err.message : "Could not save personal records."))
      .finally(() => setRecordsBusy(false));
  };

  useEffect(() => {
    if (step !== 4 || registered || !state || loadedKey !== key || (!preview && (!user || !canWrite))) return;
    if (!preview && user) {
      dispatch({ type: "rename", name: name.trim() || "Athlete" });
      dispatch({ type: "set-country", countryCode });
      dispatch({ type: "set-units", units });
      dispatch({ type: "set-timezone", timezone });
      for (const item of eventsToJoin) {
        if (!state.ratings.some((r) => r.sport === item && r.optedIn)) dispatch({ type: "opt-in", sport: item, accountId: user.id });
      }
      dispatch({ type: "set-primary", sport });
    }
    setRegistered(true);
  }, [step, registered, state, loadedKey, key, preview, user, canWrite, sport, selectedSports, name, countryCode, units, timezone, dispatch, eventsToJoin]);

  if (!state || loadedKey !== key) return <AppParagraph>Loading setup…</AppParagraph>;

  const circuit = onboardingWorldCircuitForSport(sport);
  const displayName = name.trim() || "Athlete";
  const activeAvatarUrl = photoDataUrl ?? state.avatarUrl ?? onboardingPortrait({ sport, name: displayName, city: "", countryCode });

  const baselineScore = onboardingRhythmScore(rhythm);
  const baselineDesign = onboardingRhythmDesign(rhythm);
  const baseStudioModel = preview
    ? onboardingAthleteCard(
        { sport, name: displayName, city: "", countryCode, photo: activeAvatarUrl },
        { previewScore: baselineScore, design: baselineDesign },
      )
    : {
        ...athleteCardModel({
          ...state,
          name: displayName,
          countryCode: countryCode || null,
          primary: sport,
          avatarUrl: activeAvatarUrl,
        }),
        sport: sportById(sport).name,
      };
  const studioCardModel = (() => {
    const base =
      !scanStats.verified && (baseStudioModel.score ?? 0) === 0
        ? {
            ...baseStudioModel,
            score: baselineScore,
            rank: rankForElo(baselineScore).name,
            design: baselineDesign,
          }
        : baseStudioModel;
    if (scanStats.personalRecords.length > 0 && step >= 2 && step <= 3) {
      return onboardingAthleteCardWithSyncedRecords(base, scanStats.personalRecords, selectedRecordIds);
    }
    return base;
  })();

  const liveEffortScore = studioCardModel.score ?? 0;
  const liveRankName = studioCardModel.rank ?? rankForElo(liveEffortScore).name;
  const activeProviderMeta = WEB_PROVIDERS.find((p) => p.id === (calibrationProvider ?? selectedProvider));

  function lockInStudio() {
    setSaveError(null);
    if (!preview && user && canWrite) {
      dispatch({ type: "rename", name: displayName });
      dispatch({ type: "set-country", countryCode });
      dispatch({ type: "set-units", units });
      dispatch({ type: "set-timezone", timezone });
      dispatch({ type: "set-primary", sport });
    }
    setStep(1);
  }

  async function choosePhoto(file: File, portrait?: import("@fitness-battle/shared").Portrait) {
    setPhotoBusy(true);
    setSaveError(null);
    try {
      const photo = await uploadWebProfileAvatar({ file });
      if (!isGuestPhoto(photo)) throw new Error("Choose a smaller photo.");
      setPhotoDataUrl(photo);
      if (portrait) setAvatarPortraitChoice(portrait);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not read that photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function startWearableConnect(provider: ProviderId) {
    if (wearableBusy) return;
    setWearableNote(null);
    if (preview) {
      calibrationStartedForRun.current = null;
      setCalibrationMode("sync");
      setCalibrationProvider(provider);
      setStep(2);
      return;
    }

    const alreadyConnected = state?.links.some((l) => l.provider === provider && l.status === "connected");
    if (alreadyConnected) {
      calibrationStartedForRun.current = null;
      setCalibrationMode("sync");
      setCalibrationProvider(provider);
      setStep(2);
      return;
    }

    if (offlineMode || !user) {
      setWearableNote("Trackers require a live signed-in account. Keep your starting baseline for now.");
      return;
    }

    setWearableBusy(true);
    try {
      try { sessionStorage.setItem(`onboarding-connect-return:${user.id}`, "1"); } catch {}
      const response = await fetch("/api/fitness/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const body = (await response.json()) as { authorizeUrl?: string; status?: string; message?: string };
      if (!response.ok) throw new Error(body.message ?? "Could not start tracker connection.");
      if (body.authorizeUrl) {
        window.location.assign(body.authorizeUrl);
        return;
      }
      if (body.status === "stub") {
        try { sessionStorage.removeItem(`onboarding-connect-return:${user.id}`); } catch {}
        setWearableNote("Credentials are not configured yet. Keep your starting baseline for now.");
        return;
      }
      if (body.status === "connected") {
        try { sessionStorage.removeItem(`onboarding-connect-return:${user.id}`); } catch {}
        dispatch({ type: "apply-sync", provider, activities: [], linkStatus: "connected" });
        calibrationStartedForRun.current = null;
        setCalibrationMode("sync");
        setCalibrationProvider(provider);
        setStep(2);
        return;
      }
      setWearableNote(body.message ?? "Could not connect that tracker.");
    } catch (err) {
      try { sessionStorage.removeItem(`onboarding-connect-return:${user.id}`); } catch {}
      setWearableNote(err instanceof Error ? err.message : "Could not connect that tracker.");
    } finally {
      setWearableBusy(false);
    }
  }

  function skipWearables() {
    setWearableNote(null);
    calibrationStartedForRun.current = null;
    setCalibrationMode("provisional");
    setCalibrationProvider(null);
    setStep(2);
  }

  const activeTicketSport = eventsToJoin.includes(ticketSport) ? ticketSport : (eventsToJoin[0] ?? sport);

  async function handleAlertsChoice(enable: boolean) {
    if (alertsBusy) return;
    setAlertsBusy(true);
    try {
      if (enable && !preview && typeof Notification !== "undefined" && Notification.permission === "default") {
        await Notification.requestPermission().catch(() => "denied" as NotificationPermission);
      }
    } finally {
      setAlertsBusy(false);
    }
  }

  function handleTicketContinue() {
    if (alertsHandled.current) {
      void finish();
      return;
    }
    setAlertsDialogOpen(true);
  }

  async function respondToAlertsDialog(enable: boolean) {
    alertsHandled.current = true;
    setAlertsDialogOpen(false);
    await handleAlertsChoice(enable);
    await finish();
  }

  async function finish() {
    if (preview) { router.replace("/app/arena"); return; }
    if (!user || !state || !canWrite || finished.current) return;
    finished.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const guest = guestIntroForAccount(readGuestIntroDraft(), localStorage.getItem(GUEST_SIGNUP_PENDING_KEY), user.email);
      const photoToUpload = photoDataUrl ?? guest?.photo;
      if (photoToUpload && isGuestPhoto(photoToUpload)) {
        const blob = await (await fetch(photoToUpload)).blob();
        const avatarUrl = offlineMode
          ? photoToUpload
          : await uploadWebProfileAvatar({
              file: new File([blob], "athlete.jpg", { type: "image/jpeg" }),
              userId: user.id,
              previousAvatarUrl: state.avatarUrl,
              supabase: createClient(),
              requireStorage: true,
            });
        if (owner.current !== user.id) return;
        const portrait = avatarPortraitChoice ?? guest?.portrait;
        dispatch({
          type: "set-avatar",
          avatarUrl,
          ...(portrait ? { avatarPortrait: portrait } : {}),
          accountId: user.id,
        });
      }
    } catch (err) {
      finished.current = false;
      setSaveError(err instanceof Error ? err.message : "Could not save your photo. Please try again.");
      return;
    } finally {
      setSaving(false);
    }
    if (owner.current !== user.id) return;
    dispatch({ type: "rename", name: name.trim() || "Athlete" });
    dispatch({ type: "set-country", countryCode });
    dispatch({ type: "set-units", units });
    dispatch({ type: "set-timezone", timezone });
    for (const item of eventsToJoin) {
      if (!state.ratings.some((r) => r.sport === item && r.optedIn)) dispatch({ type: "opt-in", sport: item, accountId: user.id });
    }
    dispatch({ type: "set-primary", sport });
    dispatch({ type: "complete-onboarding" });
    try {
      sessionStorage.removeItem(key);
      if (guestImported) {
        localStorage.removeItem(GUEST_INTRO_DRAFT_KEY);
        localStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
      }
    } catch {}
    router.replace(resolvePostOnboardingPath(params.get("next")));
  }

  const calibRows = onboardingCalibrationChecklist({
    synced: scanStats.verified || (calibrationMode === "sync" && scanStats.scanned > 0),
    scannedCount: scanStats.scanned,
    foundCount: scanStats.found,
    personalRecordCount: scanStats.personalRecords.length,
    divisionLabel: liveRankName,
    cityLabel: circuit.shortLabel,
    sportLabels: resolveOnboardingEventsToJoin(sport, selectedSports).map((s) => sportById(s).name),
  });

  const headerTitle =
    step === 0
      ? titles[0]
      : step === 2
        ? (calibDone ? (scanStats.verified ? "Career verified." : "Calibration complete.") : "Calibrating...")
        : step === 4
          ? "Get ready!"
          : titles[step];

  const headerSub =
    step === 0
      ? "Review your details"
      : step === 1
        ? "Pick one tracker to start syncing workouts automatically."
        : step === 2
          ? calibDone
            ? scanStats.verified
              ? "Your training history updated your card with verified data."
              : "You're ready to go. Connect a tracker anytime in Profile."
            : activeProviderMeta
              ? `Reading ${activeProviderMeta.name} history and matching your division...`
              : "Preparing your athlete profile and matching your division..."
          : step === 3
            ? "Uncheck anything you do not want added to your athlete profile."
            : "Your entry is ready for this week's wave. You can join more events anytime.";

  const renderTicket = (item: SportId) => (
    <EventRegistration
      state={state}
      event={item}
      registered={registered}
      ticketOnly
      showCourseMap
      hideTicketAction
      busy={saving || (!preview && !canWrite)}
      error={saveError ?? ""}
      onBack={() => { setRegistered(false); setStep(scanStats.personalRecords.length > 0 ? 3 : 2); }}
      onClaim={handleTicketContinue}
      onView={handleTicketContinue}
    />
  );

  return (
    <section ref={top} className="onboarding fb-stack">
      {state && step < 4 ? (
        <div className="onboarding-map-prefetch" aria-hidden>
          {eventsToJoin.map((item) => (
            <CoursePreview key={item} sport={item} queued={false} state={state} discovery />
          ))}
        </div>
      ) : null}
      <div className="onboarding-progress" role="img" aria-label={`Setup step ${step + 1} of ${titles.length}`}>
        {titles.map((title, i) => <span key={title} data-complete={i <= step} />)}
      </div>

      <div className="onboarding-head-row">
        <div>
          <AppHeading level={1} role="display">{headerTitle}</AppHeading>
          <AppParagraph typographyRole="caption" style={{ color: "var(--muted)", marginTop: 4 }}>
            {headerSub}
          </AppParagraph>
        </div>
      </div>

      {step === 0 && (
        <>
          <div style={{ display: "grid", justifyItems: "center", gap: 10 }}>
            <div style={{ width: "min(220px, 100%)" }}>
              <AthleteCrest model={studioCardModel} />
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <label className="onboarding-photo fb-btn-line" style={{ cursor: "pointer" }}>
                Upload photo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={photoBusy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    await choosePhoto(file);
                  }}
                />
              </label>
              <button
                type="button"
                className="fb-btn-line"
                disabled={photoBusy}
                onClick={() => setPortraitPickerOpen(true)}
              >
                Customize avatar
              </button>
            </div>
          </div>

          <div className="onboarding-profile-fields">
            <label className="fb-field">
              Name
              <input
                aria-label="Name"
                placeholder="Your name"
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <CountryCombobox
              label="Country"
              value={countryCode}
              onChange={(nextCode) => {
                setCountryCode(nextCode);
                if (nextCode) {
                  setUnits(onboardingCountryAndUnitsFromLocale({ regionCode: nextCode }).units);
                }
              }}
            />
            <OnboardingUnits value={units} onChange={setUnits} />
          </div>

          {saveError && <AppParagraph role="alert">{saveError}</AppParagraph>}

          <button type="button" className="fb-btn" onClick={lockInStudio}>
            Continue
          </button>
        </>
      )}

      {step === 1 && (
        <>
          <div className="onboarding-provider-list" role="radiogroup" aria-label="Activity tracker">
            {WEB_PROVIDERS.map((provider) => {
              const icon = INTEGRATION_ICONS[provider.id];
              const selected = selectedProvider === provider.id;
              return (
                <button
                  key={provider.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className="onboarding-provider-row"
                  onClick={() => {
                    setWearableNote(null);
                    setSelectedProvider((cur) => (cur === provider.id ? null : provider.id));
                  }}
                >
                  <span className="onboarding-provider-icon" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24">
                      <path d={icon.path} fill={icon.color} fillRule="evenodd" />
                    </svg>
                  </span>
                  <span className="onboarding-provider-copy">
                    <strong>{provider.name}</strong>
                    <small>{provider.blurb}</small>
                  </span>
                  <span className="onboarding-provider-radio" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <AppText role="caption" secondary>
              <strong style={{ color: "var(--app-action-primary)", marginRight: 6 }}>✓</strong>
              Brings in your past workout history so your feed starts live
            </AppText>
            <AppText role="caption" secondary>
              <strong style={{ color: "var(--app-action-primary)", marginRight: 6 }}>✓</strong>
              Completes your athlete profile with verified personal bests
            </AppText>
            <AppText role="caption" secondary>
              <strong style={{ color: "var(--app-action-primary)", marginRight: 6 }}>✓</strong>
              Unlocks a starting effort bonus and matches your level
            </AppText>
            <AppText role="caption" secondary>
              <strong style={{ color: "var(--app-action-primary)", marginRight: 6 }}>✓</strong>
              Read-only access — we never post without permission
            </AppText>
          </div>

          {wearableNote && <AppParagraph role="alert">{wearableNote}</AppParagraph>}

          <div className="onboarding-actions">
            <BackButton disabled={wearableBusy} onClick={() => setStep(0)} />
            <button
              type="button"
              className="fb-btn"
              disabled={wearableBusy}
              onClick={() => {
                if (!selectedProvider) {
                  setSkipWarningOpen(true);
                  return;
                }
                void startWearableConnect(selectedProvider);
              }}
            >
              {wearableBusy ? "Connecting…" : "Continue"}
            </button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <div className="onboarding-calib-stage" style={{ width: "min(228px, 100%)", marginInline: "auto" }}>
            <AthleteCrest model={studioCardModel} />
            {!calibDone && <div className="onboarding-scan-bar" aria-hidden="true" />}
          </div>

          <div className="onboarding-calib-card">
            {calibRows.map(([label, value], i) => {
              const done = calibDone || calibStep >= 4 || calibStep > i;
              return (
                <div key={label} className="onboarding-calib-row" data-done={done}>
                  <span>
                    <strong style={{ color: "var(--app-action-primary)", marginRight: 7 }}>
                      {done ? "✓" : "•"}
                    </strong>
                    {label}
                  </span>
                  <strong style={{ color: "var(--muted)" }}>
                    {done ? value : "…"}
                  </strong>
                </div>
              );
            })}
          </div>

          {calibError && <AppParagraph role="alert">{calibError}</AppParagraph>}
          {saveError && <AppParagraph role="alert">{saveError}</AppParagraph>}

          <div className="onboarding-actions">
            <BackButton onClick={() => setStep(1)} />
            <button
              type="button"
              className="fb-btn"
              disabled={!calibDone}
              onClick={advanceAfterCalibration}
            >
              {calibDone ? "Continue" : "Calibrating…"}
            </button>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <div className="onboarding-pr-review" role="group" aria-label="Personal records to import">
            {scanStats.personalRecords.map((record) => {
              const selected = selectedRecordIds.has(record.id);
              return (
                <label key={record.id} className="onboarding-pr-review-row" data-selected={selected}>
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => {
                      setSelectedRecordIds((current) => {
                        const next = new Set(current);
                        if (next.has(record.id)) next.delete(record.id);
                        else next.add(record.id);
                        return next;
                      });
                    }}
                  />
                  <span className="onboarding-pr-review-copy">
                    <strong>{record.label}</strong>
                    <small>{record.dateLabel}</small>
                  </span>
                  <strong>{record.value}</strong>
                </label>
              );
            })}
          </div>
          {calibError && <AppParagraph role="alert">{calibError}</AppParagraph>}
          <div className="onboarding-actions">
            <BackButton disabled={recordsBusy} onClick={() => setStep(2)} />
            <button type="button" className="fb-btn" disabled={recordsBusy} onClick={finishRecordReview}>
              {recordsBusy ? "Saving…" : "Continue"}
            </button>
          </div>
        </>
      )}

      {step === 4 && (
        <>
          {eventsToJoin.length > 1 && (
            <div className="onboarding-ticket-pills" role="tablist" aria-label="Confirmed events">
              {eventsToJoin.map((item) => {
                const activeItem = activeTicketSport === item;
                const itemCircuit = onboardingWorldCircuitForSport(item);
                return (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    aria-selected={activeItem}
                    className="onboarding-ticket-pill"
                    data-active={activeItem}
                    onClick={() => {
                      setTicketSport(item);
                      document.getElementById(`onboarding-ticket-${item}`)?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
                    }}
                  >
                    {`${itemCircuit.sportName} · ${itemCircuit.shortLabel}`}
                  </button>
                );
              })}
            </div>
          )}

          {eventsToJoin.length > 1 ? (
            <div
              style={{
                display: "flex",
                gap: 12,
                overflowX: "auto",
                scrollSnapType: "x mandatory",
                scrollbarWidth: "none",
              }}
              onScroll={(e) => {
                const el = e.currentTarget;
                if (el.clientWidth <= 0) return;
                const idx = Math.round(el.scrollLeft / el.clientWidth);
                const nextSport = eventsToJoin[Math.max(0, Math.min(eventsToJoin.length - 1, idx))];
                if (nextSport && nextSport !== ticketSport) setTicketSport(nextSport);
              }}
            >
              {eventsToJoin.map((item) => (
                <div
                  key={item}
                  id={`onboarding-ticket-${item}`}
                  style={{ flex: "0 0 100%", scrollSnapAlign: "start" }}
                >
                  {renderTicket(item)}
                </div>
              ))}
            </div>
          ) : (
            renderTicket(activeTicketSport)
          )}

          <div className="onboarding-actions">
            <BackButton disabled={saving || alertsBusy} onClick={() => { setRegistered(false); setStep(scanStats.personalRecords.length > 0 ? 3 : 2); }} />
            <button
              type="button"
              className="fb-btn"
              disabled={saving || alertsBusy || (!preview && !canWrite)}
              onClick={handleTicketContinue}
            >
              {saving || alertsBusy ? "Entering…" : "Continue"}
            </button>
          </div>
        </>
      )}

      <Sheet
        open={alertsDialogOpen}
        title="Turn on event notifications?"
        body="Get notified when the race starts, and stay updated on results and activity updates."
        onClose={() => {
          void respondToAlertsDialog(false);
        }}
      >
        <div className="onboarding-actions" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="fb-btn-line"
            disabled={alertsBusy}
            onClick={() => void respondToAlertsDialog(false)}
          >
            Not now
          </button>
          <button
            type="button"
            className="fb-btn"
            disabled={alertsBusy}
            onClick={() => void respondToAlertsDialog(true)}
          >
            Continue
          </button>
        </div>
      </Sheet>

      <Sheet
        open={skipWarningOpen}
        title="Continue without a tracker?"
        body="Not recommended — connecting Garmin, Strava, or another wearable verifies your workouts and starts your score live."
        onClose={() => setSkipWarningOpen(false)}
      >
        <div className="fb-stack" style={{ marginTop: 12 }}>
          <button type="button" className="fb-btn" onClick={() => setSkipWarningOpen(false)}>
            Choose a tracker
          </button>
          <button
            type="button"
            className="fb-btn-line"
            onClick={() => {
              setSkipWarningOpen(false);
              skipWearables();
            }}
          >
            Continue anyway
          </button>
        </div>
      </Sheet>

      {portraitPickerOpen && (
        <PortraitPicker
          sport={sport}
          onClose={() => setPortraitPickerOpen(false)}
          onChoose={(file, portrait) => void choosePhoto(file, portrait)}
        />
      )}
    </section>
  );
}

function Entry() {
  const preview = useSearchParams().get("preview") === "1";
  return preview ? <Setup preview /> : <AuthGate reason="Sign in to save your preferences and join your first field."><Setup preview={false} /></AuthGate>;
}

export default function OnboardingPage() {
  return <Suspense fallback={<AppParagraph>Loading setup…</AppParagraph>}><Entry /></Suspense>;
}
