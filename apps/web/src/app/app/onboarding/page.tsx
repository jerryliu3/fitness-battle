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
  activityFromSample,
  athleteCardModel,
  countryFlagEmoji,
  countryName,
  detectDeviceTimeZone,
  guestIntroForAccount,
  isGuestPhoto,
  onboardingAthleteCard,
  onboardingCountryAndUnitsFromLocale,
  onboardingPortrait,
  onboardingWorldCircuitForSport,
  rankForElo,
  runCloudHistoryScan,
  sportById,
  type FitnessHistoryTicket,
  type HistoryImportProgress,
  type ProviderId,
  type SportId,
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
  const [units, setUnits] = useState<UnitSystem>(localeDefaults.units);
  const [timezone, setTimezone] = useState(() => detectDeviceTimeZone());
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [avatarPortraitChoice, setAvatarPortraitChoice] = useState<import("@fitness-battle/shared").Portrait | undefined>();
  const [guestImported, setGuestImported] = useState(false);

  // Card Studio sheets
  const [nameSheetOpen, setNameSheetOpen] = useState(false);
  const [draftNameInput, setDraftNameInput] = useState("");
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [portraitPickerOpen, setPortraitPickerOpen] = useState(false);
  const [countrySheetOpen, setCountrySheetOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Wearables & Calibration
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>("strava");
  const [wearableBusy, setWearableBusy] = useState(false);
  const [wearableNote, setWearableNote] = useState<string | null>(null);
  const [calibrationMode, setCalibrationMode] = useState<"sync" | "provisional">("provisional");
  const [calibrationProvider, setCalibrationProvider] = useState<ProviderId | null>(null);
  const [calibStep, setCalibStep] = useState(0);
  const [calibDone, setCalibDone] = useState(false);
  const [calibError, setCalibError] = useState<string | null>(null);
  const [scanStats, setScanStats] = useState<{ scanned: number; found: number; verified: boolean }>({
    scanned: 0,
    found: 0,
    verified: false,
  });
  const [alertsBusy, setAlertsBusy] = useState(false);
  const calibrationStartedForRun = useRef<string | null>(null);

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
    setTimezone(typeof saved?.timezone === "string" ? saved.timezone : detectDeviceTimeZone());
    setPhotoDataUrl(guest?.photo);
    setGuestImported(Boolean(guest));
    setLoadedKey(key);
  }, [key, preview, previewSport, user?.email, Boolean(state), params]);

  useEffect(() => {
    if (loadedKey !== key || preview) return;
    try {
      sessionStorage.setItem(key, JSON.stringify({ step, name, countryCode, units, timezone, calibrationMode }));
    } catch {}
  }, [loadedKey, key, preview, step, name, countryCode, units, timezone, calibrationMode]);

  useEffect(() => {
    if (!preview && state?.onboardingCompleted) router.replace(resolvePostOnboardingPath(params.get("next")));
  }, [preview, state?.onboardingCompleted, params, router]);

  const canWrite = loadStatus === "ready" || loadStatus === "local";

  useEffect(() => {
    if (step !== 4 || registered || !state || loadedKey !== key || (!preview && (!user || !canWrite))) return;
    if (!preview && user) {
      dispatch({ type: "rename", name: name.trim() || "Athlete" });
      dispatch({ type: "set-country", countryCode });
      dispatch({ type: "set-units", units });
      dispatch({ type: "set-timezone", timezone });
      const eventsToJoin = selectedSports.includes(sport) ? selectedSports : [sport, ...selectedSports];
      for (const item of eventsToJoin) {
        if (!state.ratings.some((r) => r.sport === item && r.optedIn)) dispatch({ type: "opt-in", sport: item, accountId: user.id });
      }
      dispatch({ type: "set-primary", sport });
    }
    setRegistered(true);
  }, [step, registered, state, loadedKey, key, preview, user, canWrite, sport, name, countryCode, units, timezone, dispatch]);

  // Real calibration / history backfill runner on Screen 8
  useEffect(() => {
    if (step !== 2 || loadedKey !== key) return;
    const runKey = `${calibrationMode}:${calibrationProvider ?? "none"}:${preview ? "preview" : "live"}`;
    if (calibrationStartedForRun.current === runKey) return;
    calibrationStartedForRun.current = runKey;

    let alive = true;
    setCalibDone(false);
    setCalibError(null);
    setCalibStep(0);
    setScanStats({ scanned: 0, found: 0, verified: false });

    const finishSteps = async (foundCount: number, scannedCount: number, verified: boolean) => {
      for (let s = 1; s <= 4; s++) {
        if (!alive) return;
        setCalibStep(s);
        if (s < 4) await new Promise((resolve) => setTimeout(resolve, 360));
      }
      if (!alive) return;
      setScanStats({ scanned: scannedCount, found: foundCount, verified });
      setCalibDone(true);
    };

    if (preview || calibrationMode === "provisional" || !user || !state || offlineMode) {
      void finishSteps(0, 0, false);
      return () => { alive = false; };
    }

    const activeProvider = calibrationProvider ?? selectedProvider;
    void (async () => {
      let scannedCount = 0;
      let foundCount = 0;
      let verified = false;
      let ticket: FitnessHistoryTicket | undefined;

      try {
        setCalibStep(1);
        if (activeProvider === "garmin") {
          await finishSteps(0, 0, false);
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

        const baselineActivities = outcome.extracted.baseline.flatMap((sample) => {
          const a = activityFromSample(sample, "recorded");
          return a ? [a] : [];
        });
        foundCount = baselineActivities.length + outcome.extracted.highlights.length;
        scannedCount = Math.max(scannedCount, foundCount);

        if (baselineActivities.length > 0) {
          setCalibStep(2);
          await historyJson("/api/fitness/sync", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ historyLease: ticket.lease, selected: baselineActivities.map((a) => a.id) }),
          });
          ticket = undefined;
          verified = true;
          await refresh({ skipSyncReview: true });
        } else if (outcome.extracted.highlights.length > 0) {
          setCalibStep(2);
          await historyJson("/api/fitness/history", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ provider: activeProvider, lease: ticket.lease, activities: outcome.extracted.highlights }),
          });
          ticket = undefined;
          verified = true;
          await refresh({ skipSyncReview: true });
        } else {
          await historyJson("/api/fitness/history", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lease: ticket.lease }),
          }).catch(() => {});
          ticket = undefined;
        }
      } catch (err) {
        if (alive) setCalibError(err instanceof Error ? err.message : "Could not finish history calibration.");
      } finally {
        if (ticket) {
          await historyJson("/api/fitness/history", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lease: ticket.lease }),
          }).catch(() => {});
        }
      }

      if (alive) await finishSteps(foundCount, scannedCount, verified);
    })();

    return () => { alive = false; };
  }, [step, loadedKey, key, calibrationMode, calibrationProvider, preview]);

  if (!state || loadedKey !== key) return <AppParagraph>Loading setup…</AppParagraph>;

  const circuit = onboardingWorldCircuitForSport(sport);
  const displayName = name.trim() || "Athlete";
  const firstName = displayName.split(/\s+/)[0] || "Athlete";
  const activeAvatarUrl = photoDataUrl ?? state.avatarUrl ?? onboardingPortrait({ sport, name: displayName, city: "", countryCode });

  const studioCardModel = preview
    ? onboardingAthleteCard({ sport, name: displayName, city: "", countryCode, photo: activeAvatarUrl })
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

  const liveEffortScore = studioCardModel.score ?? 0;
  const liveRankName = studioCardModel.rank ?? rankForElo(liveEffortScore).name;
  const selectedProviderMeta = WEB_PROVIDERS.find((p) => p.id === selectedProvider) ?? WEB_PROVIDERS[0]!;

  function lockInStudio() {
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
      setPhotoSheetOpen(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not read that photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function startWearableConnect() {
    if (wearableBusy) return;
    setWearableNote(null);
    if (preview) {
      calibrationStartedForRun.current = null;
      setCalibrationMode("sync");
      setCalibrationProvider(selectedProvider);
      setStep(2);
      return;
    }

    const alreadyConnected = state?.links.some((l) => l.provider === selectedProvider && l.status === "connected");
    if (alreadyConnected) {
      calibrationStartedForRun.current = null;
      setCalibrationMode("sync");
      setCalibrationProvider(selectedProvider);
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
        body: JSON.stringify({ provider: selectedProvider }),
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
        dispatch({ type: "apply-sync", provider: selectedProvider, activities: [], linkStatus: "connected" });
        calibrationStartedForRun.current = null;
        setCalibrationMode("sync");
        setCalibrationProvider(selectedProvider);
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

  async function handleAlertsChoice(enable: boolean) {
    if (alertsBusy) return;
    setAlertsBusy(true);
    try {
      if (enable && typeof Notification !== "undefined" && Notification.permission === "default") {
        await Notification.requestPermission().catch(() => {});
      }
    } finally {
      setAlertsBusy(false);
      setStep(4);
    }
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

  const calibRows = scanStats.verified || (calibrationMode === "sync" && scanStats.scanned > 0)
    ? [
        ["Scanning workout history", scanStats.scanned > 0 ? `${scanStats.scanned} scanned` : "Checked"],
        ["Normalizing pace & effort", scanStats.found > 0 ? `${scanStats.found} workouts` : "Baseline ready"],
        ["Assigned starting division", liveRankName],
        [`Matched ${circuit.shortLabel} wave`, "Ready"],
      ]
    : [
        ["Applying starting profile", "Done"],
        ["Assigned starting division", liveRankName],
        [`Seeded ${circuit.shortLabel} wave`, "Ready"],
        ["Sync a wearable anytime in Profile", "Optional"],
      ];

  const headerTitle =
    step === 0
      ? (displayName !== "Athlete" ? `Looking sharp, ${firstName}.` : titles[0])
      : step === 2
        ? (calibDone ? (scanStats.verified ? "Career verified." : "Wave seeded.") : "Calibrating...")
        : titles[step];

  const headerSub =
    step === 0
      ? "Pulled from your account. Tap anything to tweak."
      : step === 1
        ? "Sync your workouts to start with your real Effort Score and division."
        : step === 2
          ? calibDone
            ? scanStats.verified
              ? "Your training history updated your card with verified data."
              : "You're seeded and ready. Connect a tracker anytime in Profile."
            : `Reading ${selectedProviderMeta.name} history and matching your division...`
          : step === 3
            ? `Get a heads-up when a rival passes you or your ${circuit.shortLabel} wave is about to close.`
            : "Your entry is locked for this week's wave. You can join more events anytime.";

  return (
    <section ref={top} className="onboarding fb-stack">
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
        {step === 2 && calibDone && (
          <span className="onboarding-live-pill" style={{ borderColor: "var(--app-action-primary)" }}>
            {liveRankName.toUpperCase()}
          </span>
        )}
      </div>

      {step === 0 && (
        <>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <div style={{ width: "min(280px, 100%)" }}>
              <AthleteCrest model={studioCardModel} />
            </div>
          </div>

          <div className="onboarding-studio-chips">
            <button type="button" className="onboarding-studio-chip" onClick={() => setPhotoSheetOpen(true)}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--app-action-primary)" }} />
              Edit Photo
            </button>
            <button
              type="button"
              className="onboarding-studio-chip"
              onClick={() => {
                setDraftNameInput(displayName === "Athlete" ? "" : displayName);
                setNameSheetOpen(true);
              }}
            >
              Name: <strong>{displayName}</strong> ✎
            </button>
            <button type="button" className="onboarding-studio-chip" onClick={() => setCountrySheetOpen(true)}>
              {countryFlagEmoji(countryCode) ? `${countryFlagEmoji(countryCode)} ` : ""}
              {countryCode || "US"} · <strong>{units === "us" ? "mi" : "km"}</strong>
            </button>
          </div>

          <div style={{ display: "flex", justifyContent: "center" }}>
            <OnboardingUnits value={units} onChange={setUnits} />
          </div>

          <AppParagraph typographyRole="caption" style={{ textAlign: "center", color: "var(--muted)" }}>
            Units and region auto-detected from your browser. Change anytime in Settings.
          </AppParagraph>

          <button type="button" className="fb-btn" onClick={lockInStudio}>
            Lock In Card
          </button>
        </>
      )}

      {step === 1 && (
        <>
          <div className="onboarding-wearable-hub">
            <div style={{ width: "min(190px, 100%)", marginInline: "auto" }}>
              <AthleteCrest model={studioCardModel} />
            </div>
            <div className="onboarding-provider-grid">
              {WEB_PROVIDERS.map((provider) => {
                const icon = INTEGRATION_ICONS[provider.id];
                return (
                  <button
                    key={provider.id}
                    type="button"
                    className="onboarding-provider-pill"
                    aria-pressed={selectedProvider === provider.id}
                    onClick={() => setSelectedProvider(provider.id)}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                      <path d={icon.path} fill={icon.color} fillRule="evenodd" />
                    </svg>
                    <span>{provider.name}</span>
                  </button>
                );
              })}
            </div>
            <div
              style={{
                borderRadius: 12,
                padding: "10px 12px",
                background: "var(--app-action-tint)",
                border: "1px solid var(--app-action-highlight)",
              }}
            >
              <AppText role="caption">Connect Strava, Garmin, WHOOP, or Oura to import recent workouts automatically.</AppText>
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <AppText role="caption" secondary>
              <strong style={{ color: "var(--app-action-primary)", marginRight: 6 }}>✓</strong>
              Pulls recent workout history so your home tab starts live
            </AppText>
            <AppText role="caption" secondary>
              <strong style={{ color: "var(--app-action-primary)", marginRight: 6 }}>✓</strong>
              Read-only access — we never post without permission
            </AppText>
          </div>

          {wearableNote && <AppParagraph role="alert">{wearableNote}</AppParagraph>}

          <div className="onboarding-actions">
            <BackButton disabled={wearableBusy} onClick={() => setStep(0)} />
            <button type="button" className="fb-btn" disabled={wearableBusy} onClick={() => void startWearableConnect()}>
              {wearableBusy ? "Connecting…" : `Connect ${selectedProviderMeta.name}`}
            </button>
          </div>
          <button type="button" className="fb-btn-ghost" disabled={wearableBusy} onClick={skipWearables}>
            Keep Provisional Score for now
          </button>
        </>
      )}

      {step === 2 && (
        <>
          <div className="onboarding-calib-stage" style={{ width: "min(250px, 100%)", marginInline: "auto" }}>
            <AthleteCrest model={studioCardModel} />
            {!calibDone && <div className="onboarding-scan-bar" aria-hidden="true" />}
          </div>

          <div className="onboarding-calib-card">
            {calibRows.map(([label, value], i) => {
              const done = calibStep > i;
              return (
                <div key={label} className="onboarding-calib-row" data-done={done}>
                  <span>
                    <strong style={{ color: "var(--app-action-primary)", marginRight: 7 }}>
                      {done ? "✓" : "•"}
                    </strong>
                    {label}
                  </span>
                  <strong style={{ color: i === 2 && done ? "var(--app-action-primary)" : "var(--muted)" }}>
                    {done ? value : "…"}
                  </strong>
                </div>
              );
            })}
          </div>

          {calibError && <AppParagraph role="alert">{calibError}</AppParagraph>}

          <button type="button" className="fb-btn" disabled={!calibDone} onClick={() => setStep(3)}>
            {calibDone ? (scanStats.verified ? "Claim Verified License" : "Continue") : "Calibrating…"}
          </button>
        </>
      )}

      {step === 3 && (
        <>
          <div style={{ textAlign: "center", paddingBlock: 8, display: "grid", gap: 2 }}>
            <AppText role="caption" secondary>
              {new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
            </AppText>
            <AppText role="hero">9:41</AppText>
          </div>

          <div style={{ display: "grid", gap: 12 }}>
            {[
              {
                time: "now",
                title: `Alex just overtook you in ${circuit.shortLabel}`,
                body: "You dropped to #4 — log a session to reclaim your podium spot.",
              },
              {
                time: "2h ago",
                title: `${circuit.sportName} wave closes in 3 hours`,
                body: `Hold Top 3 in ${circuit.shortLabel} ${circuit.sportName} to lock in your weekly podium.`,
              },
            ].map((notif) => (
              <div key={notif.title} className="onboarding-notif-card">
                <AppText
                  role="row"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: "var(--app-action-primary)",
                    color: "var(--app-text-on-action)",
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                  }}
                >
                  !
                </AppText>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "var(--muted)" }}>
                    <AppText role="nav" secondary>OVERTAEK</AppText>
                    <AppText role="nav" secondary>{notif.time}</AppText>
                  </div>
                  <div><AppText role="label">{notif.title}</AppText></div>
                  <AppText role="caption" secondary>{notif.body}</AppText>
                </div>
              </div>
            ))}
          </div>

          <div className="onboarding-actions">
            <BackButton disabled={alertsBusy} onClick={() => setStep(2)} />
            <button type="button" className="fb-btn" disabled={alertsBusy} onClick={() => void handleAlertsChoice(true)}>
              Turn On Race Alerts
            </button>
          </div>
          <button type="button" className="fb-btn-ghost" disabled={alertsBusy} onClick={() => void handleAlertsChoice(false)}>
            Not now
          </button>
        </>
      )}

      {step === 4 && (
        <>
          <EventRegistration
            state={state}
            event={sport}
            registered={registered}
            ticketOnly
            showCourseMap
            hideTicketAction
            busy={saving || (!preview && !canWrite)}
            error={saveError ?? ""}
            onBack={() => { setRegistered(false); setStep(3); }}
            onClaim={finish}
            onView={finish}
          />
          <button
            type="button"
            className="fb-btn"
            disabled={saving || (!preview && !canWrite)}
            onClick={() => void finish()}
          >
            {saving ? "Entering…" : "Enter the Start Line"}
          </button>
        </>
      )}

      <Sheet open={nameSheetOpen} title="Edit Athlete Name" body="Shown on your 3D Athlete Card and weekly wave standings." onClose={() => setNameSheetOpen(false)}>
        <div className="fb-stack" style={{ marginTop: 12 }}>
          <label className="fb-field">
            Athlete name
            <input
              aria-label="Athlete name"
              value={draftNameInput}
              maxLength={80}
              onChange={(e) => setDraftNameInput(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="fb-btn"
            onClick={() => {
              if (draftNameInput.trim()) setName(draftNameInput.trim());
              setNameSheetOpen(false);
            }}
          >
            Save Name
          </button>
        </div>
      </Sheet>

      <Sheet open={photoSheetOpen} title="Update Race Look" body="" onClose={() => setPhotoSheetOpen(false)}>
        <div className="fb-stack" style={{ marginTop: 12 }}>
          <label className="onboarding-photo fb-btn">
            {photoBusy ? "Reading photo…" : "Upload profile photo"}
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
            onClick={() => {
              setPhotoSheetOpen(false);
              setPortraitPickerOpen(true);
            }}
          >
            Customize athlete look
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

      <Sheet open={countrySheetOpen} title="Region & Country" body="" onClose={() => setCountrySheetOpen(false)}>
        <div className="fb-stack" style={{ marginTop: 12 }}>
          <CountryCombobox
            label="Country"
            value={countryCode}
            onChange={(nextCode) => {
              setCountryCode(nextCode);
              if (nextCode) {
                setUnits(onboardingCountryAndUnitsFromLocale({ regionCode: nextCode }).units);
              }
              setCountrySheetOpen(false);
            }}
          />
          {countryName(countryCode) ? (
            <AppText role="caption" secondary>Selected: {countryName(countryCode)}</AppText>
          ) : null}
        </div>
      </Sheet>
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
