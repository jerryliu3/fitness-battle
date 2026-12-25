import { OnboardingProgress } from "../src/ui/onboarding-progress";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { getLocales } from "expo-localization";
import {
  ONBOARDING_SETUP_TITLES as titles,
  PROVIDERS,
  SPORTS,
  activityFromSample,
  athleteCardModel,
  commitHistoryInBatches,
  competeNow,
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
  onboardingSyncedPersonalRecords,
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
  type ReadinessSample,
  type SleepNight,
  type SportId,
  type SyncResult,
  type SyncedPersonalRecordItem,
  type UnitSystem,
} from "@fitness-battle/shared";
import { GUEST_INTRO_DRAFT_KEY, GUEST_SIGNUP_PENDING_KEY, readGuestIntroDraft, type GuestIntroDraft } from "../src/lib/guest-intro";
import { CountryPicker } from "../src/ui/country-picker";
import { TextField } from "../src/ui/text-field";
import { IconButton } from "../src/ui/icon-button";
import { AppText } from "../src/ui/section";
import { FocusButton, FocusSegments, FocusSheet, useFocusStyles } from "../src/ui/focus";
import { EventRegistration } from "../src/features/event-registration";
import { OnboardingTicketMapPrefetch } from "../src/features/event-home";
import { useAthleteBlocks } from "../src/lib/athlete-blocks";
import { AthleteCrest } from "../src/features/athlete-crest";
import { PortraitPicker } from "../src/features/portrait-picker";
import { RacerStudioSheet } from "../src/features/racer-studio-sheet";
import { cacheCustomRacerGlb } from "../src/lib/racer-glb-cache";
import { supabase } from "../src/lib/supabase";
import { IntegrationIcon } from "../src/ui/integration-icon";
import { requestNativeNotificationPermission } from "../src/lib/expo-push-register";
import { dismissNotificationOptIn, enableNativePush } from "../src/lib/push-notifications";
import { scheduleWaveStartReminder } from "../src/lib/wave-start-reminder";
import { AppIcon } from "../src/ui/app-icon";
import { SHELL_RADIUS, useThemeColors } from "../src/theme";
import { decodePhoto } from "../src/lib/profile-photo";
import { uploadNativeProfileAvatar } from "../src/lib/avatar-upload";
import { useReducedMotion } from "../src/ui/use-reduced-motion";
import { useBootOpened } from "../src/ui/boot-readiness";
import { useAuth } from "../src/lib/auth";
import { useCompeteStore } from "../src/lib/compete-store";
import { requestApi } from "../src/lib/api";
import { mobileEnv } from "../src/lib/env";
import { useOnboardingCatalog } from "../src/lib/onboarding-catalog";
import { providersForDevice } from "../src/lib/platform-providers";
import { createAppleHealthDeps, createHealthConnectDeps, requestDeviceHealthAuthorization, syncAppleHealth, syncHealthConnect } from "../src/lib/device-health";
import { isCloudOAuthProvider } from "../src/lib/tracker-connect";
import {
  telemetryTrackerProvider,
  trackProductEvent,
} from "../src/lib/product-telemetry";
import { connectCloudTrackerWithTelemetry } from "../src/lib/tracker-connect-telemetry";
import { useTrackMobileEvent } from "../src/lib/analytics";

const ONBOARDING_STEP_IDS = ["profile", "tracker", "calibrate", "ticket"] as const;
import { playCue, playPattern } from "../src/lib/haptics";

const CALIBRATION_SUPPORTED_PROVIDERS = new Set<ProviderId>(["apple_health", "google_health", "strava", "garmin", "whoop", "oura"]);

function detectLocaleDefaults(): { countryCode: string; units: UnitSystem } {
  try {
    const locales = getLocales();
    const first = locales?.[0];
    return onboardingCountryAndUnitsFromLocale({
      regionCode: first?.regionCode,
      measurementSystem: first?.measurementSystem,
      languageTag: first?.languageTag,
    });
  } catch {
    return onboardingCountryAndUnitsFromLocale();
  }
}

export default function Onboarding() {
  const f = useFocusStyles();
  const c = useThemeColors();
  const reduced = useReducedMotion();
  const { state, canWrite, canWriteLocal, dispatch, refresh, accountKey, debugActive } = useCompeteStore();
  const { blocks } = useAthleteBlocks();
  const { user, accessToken, offlineMode } = useAuth();
  const { routePins } = useOnboardingCatalog();
  const writable = canWrite || canWriteLocal || offlineMode;
  const router = useRouter();
  const params = useLocalSearchParams<{ preview?: string; sport?: string; invite?: string; calibratedProvider?: string }>();
  const completionRoute = params.invite
    ? { pathname: "/field" as const, params: { invite: params.invite } }
    : "/today";
  const preview = params.preview === "1";
  const previewSport = preview ? SPORTS.find((item) => item.id === params.sport)?.id : undefined;
  const key = `onboarding-draft:v8:${user?.id ?? "guest"}`;
  const bootOpened = useBootOpened();
  const [ready, setReady] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");

  const track = useTrackMobileEvent();
  const previousOnboardingStep = useRef(0);
  const [step, setStep] = useState(0);
  const [registered, setRegistered] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const owner = useRef(user?.id);
  owner.current = user?.id;
  useEffect(() => () => { owner.current = undefined; }, []);

  useEffect(() => {
    if (preview || !ready) return;
    if (step > previousOnboardingStep.current) {
      track("onboarding_step_completed", {
        step: ONBOARDING_STEP_IDS[previousOnboardingStep.current] ?? String(previousOnboardingStep.current),
        step_index: previousOnboardingStep.current,
      });
    }
    previousOnboardingStep.current = step;
  }, [step, preview, ready, track]);

  const localeDefaults = useMemo(() => detectLocaleDefaults(), []);
  const [name, setName] = useState("");
  const [countryCode, setCountryCode] = useState(localeDefaults.countryCode);
  const [sport, setSport] = useState<SportId>("running");
  const [selectedSports, setSelectedSports] = useState<SportId[]>([]);
  const [rhythm, setRhythm] = useState<OnboardingRhythmId>("regular");
  const [step0SlotSize, setStep0SlotSize] = useState<{ width: number; height: number } | null>(null);
  const [units, setUnits] = useState<UnitSystem>(localeDefaults.units);
  const [timezone, setTimezone] = useState(() => detectDeviceTimeZone());
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [avatarPortraitChoice, setAvatarPortraitChoice] = useState<import("@fitness-battle/shared").Portrait | undefined>();
  const [guestImported, setGuestImported] = useState(false);

  // Card Studio sheets
  const [portraitPickerOpen, setPortraitPickerOpen] = useState(false);
  const [racerStudioOpen, setRacerStudioOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Wearables & Calibration state
  const deviceProviders = useMemo(() => providersForDevice(), []);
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

  // Alerts state
  const [alertsBusy, setAlertsBusy] = useState(false);
  const [alertsDialogOpen, setAlertsDialogOpen] = useState(false);
  const [ticketSport, setTicketSport] = useState<SportId>("running");
  const [step3Width, setStep3Width] = useState(0);
  const ticketCarouselRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const [pendingHighlightCommit, setPendingHighlightCommit] = useState<{
    provider: ProviderId;
    lease: string;
    highlightSamples: ActivitySample[];
  } | null>(null);
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(() => new Set());
  const [recordsBusy, setRecordsBusy] = useState(false);

  const finished = useRef(false);
  const alertsHandled = useRef(false);
  const scanBarAnim = useRef(new Animated.Value(0)).current;
  const flipAnim = useRef(new Animated.Value(0)).current;
  const trackerIntroAnim = useRef(new Animated.Value(0)).current;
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

  useEffect(() => {
    if (!state) return;
    let alive = true;
    setReady(false);
    void (async () => {
      const [raw, pending, guest] = await Promise.all([
        AsyncStorage.getItem(key),
        AsyncStorage.getItem(GUEST_SIGNUP_PENDING_KEY),
        readGuestIntroDraft(),
      ]);
      if (!alive) return;
      let saved: Record<string, unknown> | null = null;
      try { saved = !preview && raw ? JSON.parse(raw) : null; } catch { /* Ignore corrupt drafts. */ }
      const imported = preview ? null : guestIntroForAccount(guest, pending, user?.email);
      const useGuest = Boolean(imported);
      const initialSport = previewSport ?? imported?.sport ?? state.primary;
      finished.current = false;

      const returnProvider =
        typeof params.calibratedProvider === "string" && CALIBRATION_SUPPORTED_PROVIDERS.has(params.calibratedProvider as ProviderId)
          ? (params.calibratedProvider as ProviderId)
          : null;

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
          typeof saved.calibrationProvider === "string" && CALIBRATION_SUPPORTED_PROVIDERS.has(saved.calibrationProvider as ProviderId)
            ? (saved.calibrationProvider as ProviderId)
            : null;
        if (savedProvider) {
          setCalibrationProvider(savedProvider);
          setSelectedProvider(savedProvider);
        }
      }

      const rawName = typeof saved?.name === "string"
        ? saved.name
        : imported?.name?.trim()
          ? imported.name
          : user?.displayName ?? state.name ?? "";
      setStep(savedStep);
      setRegistered(false);
      setName(rawName);
      setCountryCode(
        typeof saved?.countryCode === "string" && saved.countryCode
          ? saved.countryCode
          : imported?.countryCode || state.countryCode || localeDefaults.countryCode,
      );
      setUnits(
        saved?.units === "us" || saved?.units === "metric"
          ? saved.units
          : state.countryCode
            ? state.units
            : localeDefaults.units,
      );
      setSport(initialSport);
      setSelectedSports(imported?.selectedSports?.length ? imported.selectedSports : [initialSport]);
      setRhythm(
        imported?.rhythm
          ?? (typeof saved?.rhythm === "string" ? (saved.rhythm as OnboardingRhythmId) : "regular"),
      );
      setTimezone(typeof saved?.timezone === "string" ? saved.timezone : detectDeviceTimeZone());
      setPhotoDataUrl(imported?.photo);
      setGuestImported(useGuest);
      setLoadedKey(key);
      setReady(true);
    })().catch(() => {
      if (alive) {
        setName(user?.displayName ?? state?.name ?? "Athlete");
        setLoadedKey(key);
        setReady(true);
      }
    });
    return () => { alive = false; };
  }, [key, preview, previewSport, user?.email, Boolean(state), params.calibratedProvider]);

  useEffect(() => {
    if (!ready || loadedKey !== key || preview) return;
    void AsyncStorage.setItem(
      key,
      JSON.stringify({ step, name, countryCode, units, timezone, rhythm, calibrationMode, calibrationProvider }),
    ).catch(() => {});
  }, [ready, loadedKey, preview, key, step, name, countryCode, units, timezone, rhythm, calibrationMode, calibrationProvider]);

  useEffect(() => {
    if (step !== 1) return;
    if (reduced) {
      trackerIntroAnim.setValue(1);
      return;
    }
    trackerIntroAnim.setValue(0);
    const anim = Animated.timing(trackerIntroAnim, {
      toValue: 1,
      duration: 620,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [step, reduced, trackerIntroAnim]);

  // Scan bar animation on Screen 8
  useEffect(() => {
    if (step !== 2 || calibDone || reduced) return;
    scanBarAnim.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanBarAnim, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(scanBarAnim, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [step, calibDone, reduced, scanBarAnim]);

  // Card flip reveal when calibration finishes
  useEffect(() => {
    if (step !== 2 || !calibDone) {
      flipAnim.setValue(0);
      return;
    }
    if (reduced) return;
    Animated.sequence([
      Animated.timing(flipAnim, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(flipAnim, { toValue: 0, duration: 320, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [step, calibDone, reduced, flipAnim]);

  // Real calibration / history backfill runner on Screen 8
  useEffect(() => {
    if (step !== 2 || !ready) return;
    const runKey = `${calibrationMode}:${calibrationProvider ?? "none"}:${preview ? "preview" : "live"}`;
    let alive = true;

    const finishSteps = async (
      foundCount: number,
      scannedCount: number,
      verified: boolean,
      personalRecords: SyncedPersonalRecordItem[],
      replay: "full" | "instant" = "full",
    ) => {
      const pause = (ms: number) =>
        reduced || ms <= 0 ? Promise.resolve() : new Promise<void>((resolve) => setTimeout(resolve, ms));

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
        void playPattern("confirm");
        return;
      }

      if (!alive) return;
      setCalibStep(1);
      if (scannedCount > 0 && !reduced) {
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
      if (foundCount > 0 && !reduced) {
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
      void playPattern("confirm");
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

    if (preview || calibrationMode === "provisional" || !user || !state) {
      void finishSteps(0, 0, false, []);
      return () => { alive = false; };
    }

    const activeProvider = calibrationProvider ?? selectedProvider ?? "apple_health";
    const liveApi = Boolean(accessToken && !offlineMode);

    void (async () => {
      let scannedCount = 0;
      let foundCount = 0;
      let verified = false;
      let personalRecords: SyncedPersonalRecordItem[] = [];
      let ticket: FitnessHistoryTicket | undefined;

      try {
        setCalibStep(1);
        if (activeProvider === "garmin") {
          // Garmin sends new activities automatically via push webhooks.
          await finishSteps(0, 0, false, []);
          return;
        }

        if ((activeProvider === "apple_health" || activeProvider === "google_health") && !liveApi) {
          const deps = {
            localOnly: true,
            getAccessToken: async () => ({ userId: user.id }),
            onProgress: (p: HistoryImportProgress) => {
              if (!alive) return;
              scannedCount = p.activitiesScanned;
              setScanStats((prev) => ({ ...prev, scanned: p.activitiesScanned }));
            },
          };
          const res = activeProvider === "apple_health"
            ? await syncAppleHealth(createAppleHealthDeps(deps))
            : await syncHealthConnect(createHealthConnectDeps(deps));
          if (!alive) return;
          if (!res.ok && res.message) {
            setCalibError(res.message);
          }
          if (res.ok || res.authorized) {
            const activities = (res.activities ?? []).flatMap((sample) => {
              const a = activityFromSample(sample, "recorded");
              return a ? [a] : [];
            });
            foundCount = activities.length;
            scannedCount = Math.max(scannedCount, res.scannedCount ?? foundCount);
            verified = foundCount > 0;
            personalRecords = onboardingSyncedPersonalRecords(res.activities ?? [], state.activities, units);
            dispatch({
              type: "apply-sync",
              provider: activeProvider,
              accountId: user.id,
              activities,
              linkStatus: "connected",
            });
          }
          await finishSteps(foundCount, scannedCount, verified, personalRecords);
          return;
        }

        if (liveApi && (activeProvider === "apple_health" || activeProvider === "google_health" || isCloudOAuthProvider(activeProvider))) {
          ticket = await requestApi<FitnessHistoryTicket>(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
            body: { provider: activeProvider, days: 90, lookback: "all" },
          });
          if (!alive) return;

          let keptSamples: ActivitySample[] = [];
          let readiness: ReadinessSample[] = [];
          let dailyHealth: SyncResult["dailyHealth"] = [];
          let sleepNights: SleepNight[] = [];

          if (activeProvider === "apple_health" || activeProvider === "google_health") {
            const deps = {
              syncRange: ticket,
              historyLease: ticket.lease,
              reviewHistory: true,
              highlightSince: ticket.highlightSince ?? ticket.since,
              baselineSince: ticket.baselineSince ?? ticket.since,
              historyMode: "initial" as const,
              existingActivities: state.activities,
              onProgress: (p: HistoryImportProgress) => {
                if (!alive) return;
                scannedCount = p.activitiesScanned;
                setScanStats((prev) => ({ ...prev, scanned: p.activitiesScanned }));
              },
              shouldStopSplits: () => !alive,
              getAccessToken: async () => ({ token: accessToken ?? undefined, userId: user.id }),
            };
            const res = activeProvider === "apple_health"
              ? await syncAppleHealth(createAppleHealthDeps(deps))
              : await syncHealthConnect(createHealthConnectDeps(deps));
            if (!alive) return;
            if (!res.ok && res.message) {
              setCalibError(res.message);
            }
            if (res.ok || res.authorized) {
              dispatch({ type: "apply-sync", provider: activeProvider, accountId: user.id, activities: [], linkStatus: "connected" });
            }
            keptSamples = res.kept ?? res.activities ?? [];
            readiness = [];
            dailyHealth = res.healthExtra?.dailyHealth ?? [];
            sleepNights = res.healthExtra?.sleepNights ?? [];
          } else {
            const outcome = await runCloudHistoryScan({
              provider: activeProvider,
              ticket,
              existingActivities: state.activities,
              postScanChunk: (body) => requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history/scan", { body }),
              postSplitBatch: (body) => requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history/scan", { body }),
              onProgress: (p) => {
                if (!alive) return;
                scannedCount = p.activitiesScanned;
                setScanStats((prev) => ({ ...prev, scanned: p.activitiesScanned }));
              },
              shouldStopSplits: () => !alive,
              isCancelled: () => !alive,
            });
            if (!alive) return;
            keptSamples = outcome.kept;
            readiness = outcome.readiness;
            dailyHealth = outcome.dailyHealth;
            sleepNights = outcome.sleepNights;
          }

          foundCount = keptSamples.length;
          scannedCount = Math.max(scannedCount, foundCount);
          personalRecords = onboardingSyncedPersonalRecords(keptSamples, state.activities, units);
          setPendingHighlightCommit(null);
          if (keptSamples.length > 0 && alive) {
            setCalibStep(2);
            await commitHistoryInBatches(keptSamples, async (batch) => {
              await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
                method: "PUT",
                body: { action: "batch", provider: activeProvider, lease: ticket!.lease, activities: batch },
              });
            });
            const lastActivityAt = keptSamples.map((a) => a.startedAt).sort().at(-1) ?? null;
            await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
              method: "PUT",
              body: {
                action: "complete",
                provider: activeProvider,
                lease: ticket.lease,
                readiness,
                dailyHealth,
                sleepNights,
                lastActivityAt,
              },
            });
            ticket = undefined;
            verified = true;
            await refresh({ skipSyncReview: true });
          } else if (alive) {
            await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
              method: "DELETE",
              body: { lease: ticket.lease },
            }).catch(() => {});
            ticket = undefined;
          }
        }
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
        if (ticket && liveApi) {
          await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
            method: "DELETE",
            body: { lease: ticket.lease },
          }).catch(() => {});
        }
      }

      if (alive) await finishSteps(foundCount, scannedCount, verified, personalRecords);
    })();

    return () => {
      alive = false;
    };
  }, [step, ready, calibrationMode, calibrationProvider, preview]);

  const eventsToJoin = useMemo(() => resolveOnboardingEventsToJoin(sport, selectedSports), [sport, selectedSports]);

  const commitPendingHighlights = async (selected: Set<string>) => {
    const pending = pendingHighlightCommit;
    if (!pending || !accessToken || offlineMode) return;
    const activities = filterHighlightSamplesForRecordReview(
      pending.highlightSamples,
      scanStats.personalRecords,
      selected,
    );
    if (activities.length > 0) {
      await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
        method: "PATCH",
        body: { provider: pending.provider, lease: pending.lease, activities },
      });
    }
    await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
      method: "DELETE",
      body: { lease: pending.lease },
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

  const renderTicket = (item: SportId) => (
    <EventRegistration
      state={state!}
      event={item}
      registered={registered}
      ticketOnly
      showCourseMap
      hideTicketAction
      busy={saving}
      error={saveError ?? undefined}
      onBack={() => {
        setRegistered(false);
        setStep(scanStats.personalRecords.length > 0 ? 3 : 2);
      }}
      onClaim={handleTicketContinue}
      onView={handleTicketContinue}
    />
  );

  useEffect(() => {
    if (step !== 4 || registered || !state || !ready || loadedKey !== key || (!preview && !user)) return;
    if (!preview && user) {
      dispatch({ type: "rename", name: name.trim() || "Athlete" });
      dispatch({ type: "set-country", countryCode });
      dispatch({ type: "set-units", units });
      dispatch({ type: "set-timezone", timezone });
      for (const item of eventsToJoin) {
        if (!state.ratings.some((r) => r.sport === item && r.optedIn)) {
          dispatch({ type: "opt-in", sport: item, accountId: user.id });
        }
      }
      dispatch({ type: "set-primary", sport });
    }
    setRegistered(true);
  }, [step, registered, state, ready, loadedKey, key, preview, user, sport, selectedSports, name, countryCode, units, timezone, dispatch, eventsToJoin]);

  if (!state || !ready) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={f.safe} edges={["top", "bottom"]}>
          <OnboardingProgress index={0} count={titles.length} />
          <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, gap: 14 }}>
            <View style={{ gap: 6 }}>
              <View style={{ width: 200, height: 28, borderRadius: 8, backgroundColor: c.soft }} />
              <View style={{ width: 140, height: 16, borderRadius: 6, backgroundColor: c.soft }} />
            </View>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <View style={{ width: 174, height: 236, borderRadius: 20, backgroundColor: c.soft }} />
            </View>
            <View style={{ gap: 12 }}>
              <View style={{ height: 48, borderRadius: 12, backgroundColor: c.soft }} />
              <View style={{ height: 48, borderRadius: 12, backgroundColor: c.soft }} />
              <View style={{ height: 44, borderRadius: 22, backgroundColor: c.soft }} />
            </View>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  const circuit = onboardingWorldCircuitForSport(sport, undefined, routePins, state);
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

  function lockInStudio() {
    setSaveError(null);
    if (!preview && user && writable) {
      dispatch({ type: "rename", name: displayName });
      dispatch({ type: "set-country", countryCode });
      dispatch({ type: "set-units", units });
      dispatch({ type: "set-timezone", timezone });
      dispatch({ type: "set-primary", sport });
    }
    setStep(1);
  }

  async function choosePhotoFromLibrary() {
    setPhotoBusy(true);
    setSaveError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
      });
      if (result.canceled) return;
      const photo = `data:image/jpeg;base64,${result.assets[0]?.base64 ?? ""}`;
      if (!isGuestPhoto(photo)) throw new Error("Choose a smaller photo.");
      setPhotoDataUrl(photo);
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

    if (provider === "apple_health" || provider === "google_health") {
      setWearableBusy(true);
      try {
        const auth = await requestDeviceHealthAuthorization(provider);
        if (owner.current !== user?.id) return;
        if (!auth.ok) {
          setWearableNote(auth.message ?? "Could not authorize tracker access.");
          return;
        }
        const deviceProvider = telemetryTrackerProvider(provider);
        if (deviceProvider) {
          trackProductEvent("tracker_connect_started", {
            provider: deviceProvider,
            surface: "onboarding",
          });
          trackProductEvent("tracker_connect_completed", {
            provider: deviceProvider,
            surface: "onboarding",
          });
        }
        calibrationStartedForRun.current = null;
        setCalibrationMode("sync");
        setCalibrationProvider(provider);
        setStep(2);
      } finally {
        setWearableBusy(false);
      }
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

    if (offlineMode || !accessToken || !user) {
      setWearableNote("Cloud trackers require a live signed-in account. Keep your baseline for now or use device health.");
      return;
    }

    setWearableBusy(true);
    try {
      await AsyncStorage.setItem(`onboarding-connect-return:${user.id}`, "1");
      const result = await connectCloudTrackerWithTelemetry(provider, "onboarding");
      await AsyncStorage.removeItem(`onboarding-connect-return:${user.id}`).catch(() => {});
      if (owner.current !== user.id) return;
      if (result.tracker === "connected") {
        void playPattern("confirm");
        const linked = result.provider ?? provider;
        dispatch({ type: "apply-sync", provider: linked, activities: [], linkStatus: "connected" });
        calibrationStartedForRun.current = null;
        setCalibrationMode("sync");
        setCalibrationProvider(linked);
        setStep(2);
        return;
      }
      if (result.stub || result.tracker === "stub") {
        setWearableNote("Credentials are not configured yet. Keep your starting baseline for now.");
      } else if (!result.cancelled) {
        setWearableNote(result.message);
      }
    } catch (err) {
      if (user) void AsyncStorage.removeItem(`onboarding-connect-return:${user.id}`).catch(() => {});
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

  async function scheduleTicketReminders(accountId: string) {
    const joinedSet = new Set<SportId>(eventsToJoin);
    const waves = state?.enrollments?.filter((e) => joinedSet.has(e.sport)) ?? [];
    await Promise.all(waves.map((wave) => scheduleWaveStartReminder(accountId, wave).catch(() => {})));
  }

  async function handleAlertsChoice(enable: boolean) {
    if (alertsBusy) return;
    setAlertsBusy(true);
    try {
      if (enable) {
        const granted = await requestNativeNotificationPermission().catch(() => false);
        if (granted && !preview && user && owner.current === user.id) {
          await scheduleTicketReminders(user.id);
          if (user.mode === "supabase" && !offlineMode && owner.current === user.id) {
            void enableNativePush({ userId: user.id, localOnly: false, accessToken }, "rival_moves").catch(() => {});
          }
        }
      } else if (!preview && user) {
        void dismissNotificationOptIn().catch(() => {});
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
    if (preview) {
      router.replace("/today");
      return;
    }
    if (!user || !state || finished.current) return;
    finished.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const guest = guestIntroForAccount(
        await readGuestIntroDraft(),
        await AsyncStorage.getItem(GUEST_SIGNUP_PENDING_KEY),
        user.email,
      );
      const photoToUpload = photoDataUrl ?? guest?.photo;
      if (photoToUpload && isGuestPhoto(photoToUpload)) {
        const avatarUrl = offlineMode
          ? photoToUpload
          : await uploadNativeProfileAvatar(decodePhoto(photoToUpload.split(",")[1]!), user.id);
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
      if (!state.ratings.some((r) => r.sport === item && r.optedIn)) {
        dispatch({ type: "opt-in", sport: item, accountId: user.id });
        trackProductEvent("battle_joined", { battle_id: item, source: "onboarding" });
      }
    }
    dispatch({ type: "set-primary", sport });
    track("onboarding_step_completed", { step: "complete", step_index: ONBOARDING_STEP_IDS.length });
    dispatch({ type: "complete-onboarding" });
    void AsyncStorage.removeItem(key).catch(() => {});
    if (guestImported) void AsyncStorage.multiRemove([GUEST_INTRO_DRAFT_KEY, GUEST_SIGNUP_PENDING_KEY]).catch(() => {});
    router.replace(completionRoute);
  }

  const activeProviderMeta = PROVIDERS.find((p) => p.id === (calibrationProvider ?? selectedProvider));

  const stepHeader = () => {
    if (step === 0) {
      return {
        title: titles[0],
        sub: "Review your details",
      };
    }
    if (step === 1) {
      return {
        title: titles[1],
        sub: "Pick one tracker to start syncing workouts automatically.",
      };
    }
    if (step === 2) {
      return {
        title: calibDone ? (scanStats.verified ? "Career verified." : "Calibration complete.") : "Calibrating...",
        sub: calibDone
          ? scanStats.verified
            ? "Your training history updated your card with verified data."
            : "You're ready to go. Connect a tracker anytime in Profile."
          : activeProviderMeta
            ? `Reading ${activeProviderMeta.name} history and matching your division...`
            : "Preparing your athlete profile and matching your division...",
      };
    }
    if (step === 3) {
      return {
        title: titles[3],
        sub: "Uncheck anything you do not want added to your athlete profile.",
      };
    }
    return {
      title: "Get ready!",
      sub: "You can join more events anytime.",
    };
  };

  const headerCopy = stepHeader();

  const calibRows = onboardingCalibrationChecklist({
    synced: scanStats.verified || (calibrationMode === "sync" && scanStats.scanned > 0),
    scannedCount: scanStats.scanned,
    foundCount: scanStats.found,
    personalRecordCount: scanStats.personalRecords.length,
    divisionLabel: liveRankName,
    cityLabel: circuit.shortLabel,
    sportLabels: resolveOnboardingEventsToJoin(sport, selectedSports).map((s) => sportById(s).name),
  });

  const scanTranslateY = scanBarAnim.interpolate({ inputRange: [0, 1], outputRange: [-118, 118] });
  const cardFlipRotate = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "18deg"] });
  const cardFlipScale = flipAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  const step0CrestH = step0SlotSize ? Math.max(176, Math.min(340, Math.floor(step0SlotSize.height - 38))) : 226;
  const step0CrestW = step0SlotSize
    ? Math.min(Math.floor(step0SlotSize.width), Math.floor(step0CrestH * 0.74))
    : Math.floor(step0CrestH * 0.74);
  const persistentCrestH = step === 2 ? 258 : step0CrestH;
  const persistentCrestW = step === 2 ? 190 : step0CrestW;

  const content = (
    <SafeAreaProvider>
      <SafeAreaView style={f.safe} edges={["top", "bottom"]}>
        {state && ready && step <= 4 ? (
          <OnboardingTicketMapPrefetch
            state={state}
            sports={eventsToJoin}
            accountKey={accountKey}
            debugActive={Boolean(debugActive)}
            blockedIds={blocks.map((block) => block.id)}
            accessToken={accessToken ?? undefined}
          />
        ) : null}
        <OnboardingProgress index={step} count={titles.length} />

        <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, gap: 14 }}>
          <View style={{ gap: 4 }}>
            <AppText role="display" accessibilityRole="header">{headerCopy.title}</AppText>
            <AppText role="body" secondary>{headerCopy.sub}</AppText>
          </View>

          {/* Persistent single AthleteCrest across Steps 0–2 so Step 2 never remounts */}
          <View
            pointerEvents={step === 1 || step === 4 ? "none" : "auto"}
            onLayout={step === 0 ? (e) => setStep0SlotSize(e.nativeEvent.layout) : undefined}
            style={
              step === 1 || step === 4
                ? { position: "absolute", opacity: 0, width: 190, height: 258, pointerEvents: "none" }
                : step === 0
                  ? { flex: 1, width: "100%", alignItems: "center", justifyContent: "center", gap: 6 }
                  : { alignItems: "center" }
            }
          >
            <Animated.View
              style={{
                width: persistentCrestW,
                height: persistentCrestH,
                alignSelf: "center",
                transform: step === 2 ? [{ perspective: 900 }, { rotateY: cardFlipRotate }, { scale: cardFlipScale }] : [],
              }}
            >
              <AthleteCrest model={studioCardModel} height={persistentCrestH} transparent bundled />
              {step === 2 && !calibDone && !reduced && (
                <View
                  pointerEvents="none"
                  style={{ position: "absolute", top: -6, bottom: 16, left: 10, right: 10, overflow: "hidden", borderRadius: 18 }}
                >
                  <Animated.View
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      top: "50%",
                      marginTop: -22,
                      height: 44,
                      alignItems: "center",
                      justifyContent: "center",
                      transform: [{ translateY: scanTranslateY }],
                    }}
                  >
                    <View style={{ position: "absolute", inset: 0, backgroundColor: c.actionPrimary, opacity: 0.08, borderRadius: 22 }} />
                    <View style={{ position: "absolute", left: 6, right: 6, height: 14, backgroundColor: c.actionPrimary, opacity: 0.22, borderRadius: 7 }} />
                    <View style={{ width: "92%", height: 2, backgroundColor: c.actionPrimary, opacity: 0.9, borderRadius: 1 }} />
                  </Animated.View>
                </View>
              )}
            </Animated.View>
            {step === 0 && (
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Upload photo"
                  disabled={photoBusy}
                  onPress={() => void choosePhotoFromLibrary()}
                  style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: SHELL_RADIUS.pill, borderWidth: 1, borderColor: c.line, backgroundColor: c.card }}
                >
                  <AppText role="nav" secondary>Upload photo</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Customize avatar"
                  disabled={photoBusy}
                  onPress={() => setPortraitPickerOpen(true)}
                  style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: SHELL_RADIUS.pill, borderWidth: 1, borderColor: c.line, backgroundColor: c.card }}
                >
                  <AppText role="nav" secondary>Customize avatar</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Customize 3D racer"
                  disabled={photoBusy}
                  onPress={() => setRacerStudioOpen(true)}
                  style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: SHELL_RADIUS.pill, borderWidth: 1, borderColor: c.line, backgroundColor: c.card }}
                >
                  <AppText role="nav" secondary>3D racer</AppText>
                </Pressable>
              </View>
            )}
          </View>

          {step === 0 && (
            <View style={{ gap: 12, width: "100%" }}>
              <TextField
                label="Name"
                placeholder="Your name"
                value={name}
                onChangeText={setName}
                maxLength={80}
                autoCapitalize="words"
                returnKeyType="done"
              />

              <View style={{ gap: 3 }}>
                <AppText role="label" accessible={false}>Country</AppText>
                <CountryPicker
                  value={countryCode}
                  onChange={(nextCode) => {
                    setCountryCode(nextCode);
                    if (nextCode) {
                      setUnits(onboardingCountryAndUnitsFromLocale({ regionCode: nextCode }).units);
                    }
                  }}
                />
              </View>

              <View style={{ gap: 3 }}>
                <AppText role="label" accessible={false}>Units</AppText>
                <FocusSegments
                  label="Units"
                  options={[
                    { value: "us", label: "Imperial (mi)" },
                    { value: "metric", label: "Metric (km)" },
                  ]}
                  value={units}
                  onChange={setUnits}
                />
              </View>

              {saveError ? (
                <AppText role="caption" accessibilityRole="alert" style={{ color: c.statusError }}>
                  {saveError}
                </AppText>
              ) : null}
            </View>
          )}

          {step === 1 && (
            <View style={{ flex: 1, justifyContent: "center", gap: 16 }}>
              <View
                accessibilityRole="radiogroup"
                style={{
                  backgroundColor: c.card,
                  borderWidth: 1,
                  borderColor: c.line,
                  borderRadius: 18,
                  overflow: "hidden",
                }}
              >
                {deviceProviders.map((provider, idx) => {
                  const selected = selectedProvider === provider.id;
                  const isPhoneDefault = provider.id === "apple_health" || provider.id === "google_health";
                  const subtitle =
                    provider.id === "apple_health"
                      ? "Apple Watch, iPhone workouts & steps"
                      : provider.id === "google_health"
                        ? "Smartwatch, Android workouts & steps"
                        : provider.blurb;
                  const start = Math.min(0.45, idx * 0.08);
                  const end = Math.min(0.95, start + 0.35);
                  const rowOpacity = trackerIntroAnim.interpolate({ inputRange: [start, end], outputRange: [0, 1], extrapolate: "clamp" });
                  const rowTranslateY = trackerIntroAnim.interpolate({ inputRange: [start, end], outputRange: [12, 0], extrapolate: "clamp" });
                  return (
                    <Animated.View key={provider.id} style={{ opacity: rowOpacity, transform: [{ translateY: rowTranslateY }] }}>
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityLabel={provider.name}
                        accessibilityState={{ checked: selected }}
                        onPress={() => {
                          void playCue("selection");
                          setWearableNote(null);
                          setSelectedProvider((cur) => (cur === provider.id ? null : provider.id));
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                          paddingHorizontal: 16,
                          paddingVertical: 13,
                          backgroundColor: selected ? c.actionSoft : "transparent",
                          borderBottomWidth: idx < deviceProviders.length - 1 ? 1 : 0,
                          borderBottomColor: c.line,
                        }}
                      >
                        <View
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 10,
                            backgroundColor: c.paper,
                            borderWidth: 1,
                            borderColor: c.line,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <IntegrationIcon provider={provider.id} />
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <AppText role="label">{provider.name}</AppText>
                            {isPhoneDefault && (
                              <View style={{ backgroundColor: c.actionTint, borderRadius: 99, paddingHorizontal: 7, paddingVertical: 1 }}>
                                <AppText role="nav" style={{ color: c.ink }}>No device needed</AppText>
                              </View>
                            )}
                          </View>
                          <AppText role="caption" secondary numberOfLines={1}>
                            {subtitle}
                          </AppText>
                        </View>
                        <View
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 11,
                            borderWidth: selected ? 6 : 1.5,
                            borderColor: selected ? c.actionPrimary : c.line,
                            backgroundColor: "transparent",
                          }}
                        />
                      </Pressable>
                    </Animated.View>
                  );
                })}
              </View>

              <View style={{ gap: 8, paddingHorizontal: 4 }}>
                {[
                  "Brings in your past workout history so your feed starts live",
                  "Completes your athlete profile with verified personal bests",
                  "Unlocks a starting effort bonus and matches your level",
                  "Read-only access — we never post without permission",
                ].map((line, idx) => {
                  const start = Math.min(0.7, 0.32 + idx * 0.09);
                  const end = Math.min(1, start + 0.25);
                  const lineOpacity = trackerIntroAnim.interpolate({ inputRange: [start, end], outputRange: [0, 1], extrapolate: "clamp" });
                  return (
                    <Animated.View key={line} style={{ opacity: lineOpacity }}>
                      <AppText role="caption" secondary>
                        <AppText role="label" style={{ color: c.actionPrimary }}>✓  </AppText>
                        {line}
                      </AppText>
                    </Animated.View>
                  );
                })}
              </View>

              {wearableNote ? (
                <AppText role="caption" accessibilityRole="alert" style={{ color: c.statusError }}>
                  {wearableNote}
                </AppText>
              ) : null}
            </View>
          )}

          {step === 2 && (
            <View style={{ gap: 16, alignItems: "center" }}>

              <View style={{ width: "100%", paddingHorizontal: 4 }}>
                {calibRows.map(([label, value], i) => {
                  const done = calibDone || calibStep >= 4 || calibStep > i;
                  return (
                    <View
                      key={label}
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        paddingVertical: 11,
                        borderBottomWidth: i < calibRows.length - 1 ? 1 : 0,
                        borderBottomColor: c.line,
                        opacity: done ? 1 : 0.4,
                      }}
                    >
                      <AppText role="caption" style={{ flex: 1 }}>
                        <AppText role="label" style={{ color: c.actionPrimary }}>
                          {done ? "✓  " : "•  "}
                        </AppText>
                        {label}
                      </AppText>
                      <AppText role="label" style={{ color: c.muted }}>
                        {done ? value : "…"}
                      </AppText>
                    </View>
                  );
                })}
              </View>

              {calibError ? (
                <AppText role="caption" accessibilityRole="alert" style={{ color: c.statusError }}>
                  {calibError}
                </AppText>
              ) : null}

              {saveError ? (
                <AppText role="caption" accessibilityRole="alert" style={{ color: c.statusError }}>
                  {saveError}
                </AppText>
              ) : null}
            </View>
          )}

          {step === 3 && (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
              {scanStats.personalRecords.map((record) => {
                const selected = selectedRecordIds.has(record.id);
                return (
                  <Pressable
                    key={record.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`${record.label}, ${record.value}, ${record.dateLabel}`}
                    onPress={() => {
                      setSelectedRecordIds((current) => {
                        const next = new Set(current);
                        if (next.has(record.id)) next.delete(record.id);
                        else next.add(record.id);
                        return next;
                      });
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      paddingHorizontal: 14,
                      paddingVertical: 12,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: selected ? c.actionHighlight : c.line,
                      backgroundColor: selected ? c.actionSoft : c.card,
                    }}
                  >
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 6,
                        borderWidth: selected ? 0 : 1.5,
                        borderColor: c.line,
                        backgroundColor: selected ? c.actionPrimary : "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {selected ? <AppText role="label" style={{ color: c.textOnAction }}>✓</AppText> : null}
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText role="label">{record.label}</AppText>
                      <AppText role="caption" secondary>{record.dateLabel}</AppText>
                    </View>
                    <AppText role="label">{record.value}</AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {step === 4 && (
            <View
              style={{ flex: 1, gap: 10 }}
              onLayout={(e) => {
                const w = Math.floor(e.nativeEvent.layout.width);
                if (w > 0 && w !== step3Width) setStep3Width(w);
              }}
            >
              {eventsToJoin.length > 1 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
                  {eventsToJoin.map((item, idx) => {
                    const activeItem = activeTicketSport === item;
                    const itemCircuit = onboardingWorldCircuitForSport(item, undefined, routePins, state);
                    return (
                      <Pressable
                        key={item}
                        accessibilityRole="button"
                        accessibilityLabel={`${itemCircuit.sportName}, ${itemCircuit.shortLabel}`}
                        accessibilityState={{ selected: activeItem }}
                        onPress={() => {
                          setTicketSport(item);
                          if (step3Width > 0) {
                            ticketCarouselRef.current?.scrollTo({ x: idx * step3Width, animated: !reduced });
                          }
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                          borderRadius: SHELL_RADIUS.pill,
                          borderWidth: 1.5,
                          borderColor: activeItem ? c.actionPrimary : c.line,
                          backgroundColor: activeItem ? c.actionSoft : c.card,
                        }}
                      >
                        <AppIcon name={item} size={15} color={c.ink} />
                        <AppText role="label">{`${itemCircuit.sportName} · ${itemCircuit.shortLabel}`}</AppText>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}

              {eventsToJoin.length > 1 && step3Width > 0 ? (
                <ScrollView
                  ref={ticketCarouselRef}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  style={{ flex: 1 }}
                  onMomentumScrollEnd={(e) => {
                    const nextIdx = Math.round(e.nativeEvent.contentOffset.x / step3Width);
                    const nextSport = eventsToJoin[Math.max(0, Math.min(eventsToJoin.length - 1, nextIdx))];
                    if (nextSport) setTicketSport(nextSport);
                  }}
                >
                  {eventsToJoin.map((item) => (
                    <View key={item} style={{ width: step3Width }}>
                      {renderTicket(item)}
                    </View>
                  ))}
                </ScrollView>
              ) : (
                renderTicket(activeTicketSport)
              )}
            </View>
          )}
        </View>

        <View style={{ paddingHorizontal: 20, paddingBottom: 12, paddingTop: 6, gap: 10 }}>
          {step === 0 && (
            <FocusButton label="Continue" onPress={lockInStudio} />
          )}

          {step === 1 && (
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <IconButton icon="back" label="Back" disabled={wearableBusy} onPress={() => setStep(0)} />
              <View style={{ flex: 1 }}>
                <FocusButton
                  label={wearableBusy ? "Connecting…" : "Continue"}
                  busy={wearableBusy}
                  onPress={() => {
                    if (!selectedProvider) {
                      setSkipWarningOpen(true);
                      return;
                    }
                    void startWearableConnect(selectedProvider);
                  }}
                />
              </View>
            </View>
          )}

          {step === 2 && (
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <IconButton icon="back" label="Back" onPress={() => setStep(1)} />
              <View style={{ flex: 1 }}>
                <FocusButton
                  label={calibDone ? "Continue" : "Calibrating…"}
                  disabled={!calibDone}
                  onPress={advanceAfterCalibration}
                />
              </View>
            </View>
          )}

          {step === 3 && (
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <IconButton icon="back" label="Back" disabled={recordsBusy} onPress={() => setStep(2)} />
              <View style={{ flex: 1 }}>
                <FocusButton label={recordsBusy ? "Saving…" : "Continue"} busy={recordsBusy} onPress={finishRecordReview} />
              </View>
            </View>
          )}

          {step === 4 && (
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <IconButton
                icon="back"
                label="Back"
                disabled={saving || alertsBusy}
                onPress={() => {
                  setRegistered(false);
                  setStep(scanStats.personalRecords.length > 0 ? 3 : 2);
                }}
              />
              <View style={{ flex: 1 }}>
                <FocusButton
                  label={saving || alertsBusy ? "Entering…" : "Continue"}
                  busy={saving || alertsBusy}
                  disabled={saving || alertsBusy}
                  onPress={handleTicketContinue}
                />
              </View>
            </View>
          )}
        </View>

        <FocusSheet
          modal={false}
          open={alertsDialogOpen}
          title="Turn on event notifications?"
          onClose={() => {
            void respondToAlertsDialog(false);
          }}
        >
          <View style={{ gap: 14 }}>
            <AppText role="body" secondary>
              Get notified when the race starts, and stay updated on results and activity updates.
            </AppText>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <FocusButton
                  secondary
                  label="Not now"
                  disabled={alertsBusy}
                  onPress={() => void respondToAlertsDialog(false)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <FocusButton
                  label="Continue"
                  busy={alertsBusy}
                  onPress={() => void respondToAlertsDialog(true)}
                />
              </View>
            </View>
          </View>
        </FocusSheet>

        <FocusSheet
          modal={false}
          open={skipWarningOpen}
          title="Continue without a tracker?"
          onClose={() => setSkipWarningOpen(false)}
        >
          <View style={{ gap: 12 }}>
            <AppText role="body" secondary>
              Not recommended — connecting Garmin, Strava, Apple Health, or another wearable verifies your workouts and starts your score live.
            </AppText>
            <FocusButton label="Choose a tracker" onPress={() => setSkipWarningOpen(false)} />
            <FocusButton
              secondary
              label="Continue anyway"
              onPress={() => {
                setSkipWarningOpen(false);
                skipWearables();
              }}
            />
          </View>
        </FocusSheet>

        {portraitPickerOpen && (
          <PortraitPicker
            sport={sport}
            onClose={() => setPortraitPickerOpen(false)}
            onChoose={(bytes, portrait) => {
              setPhotoDataUrl(`data:image/jpeg;base64,${bytes}`);
              setAvatarPortraitChoice(portrait);
            }}
          />
        )}
        <RacerStudioSheet
          visible={racerStudioOpen}
          onClose={() => setRacerStudioOpen(false)}
          onSave={({ recipe, headshotJpegBase64, glbBase64, glbFramesBase64 }) => {
            if (headshotJpegBase64) {
              setPhotoDataUrl(`data:image/jpeg;base64,${headshotJpegBase64}`);
              setAvatarPortraitChoice(undefined);
            }
            if (user && !offlineMode) {
              const glbPayload = glbFramesBase64?.length ? glbFramesBase64 : glbBase64;
              if (glbPayload) void cacheCustomRacerGlb(user.id, glbPayload);
              void supabase.rpc("set_avatar_recipe", { p_recipe: recipe });
            }
          }}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );

  if (!bootOpened) return content;
  return <Modal visible presentationStyle="fullScreen" animationType={reduced ? "none" : "fade"}>{content}</Modal>;
}
