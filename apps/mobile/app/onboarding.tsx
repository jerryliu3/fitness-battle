import { OnboardingProgress } from "../src/ui/onboarding-progress";
import { useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { getLocales } from "expo-localization";
import {
  ONBOARDING_SETUP_TITLES as titles,
  PROVIDERS,
  SPORTS,
  activityFromSample,
  athleteCardModel,
  competeNow,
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
  type ActivitySample,
  type FitnessHistoryTicket,
  type HistoryImportProgress,
  type ProviderId,
  type SportId,
  type UnitSystem,
} from "@fitness-battle/shared";
import { GUEST_INTRO_DRAFT_KEY, GUEST_SIGNUP_PENDING_KEY, readGuestIntroDraft, type GuestIntroDraft } from "../src/lib/guest-intro";
import { CountryPicker } from "../src/ui/country-picker";
import { IconButton } from "../src/ui/icon-button";
import { AppText } from "../src/ui/section";
import { FocusButton, FocusSegments, FocusSheet, useFocusStyles } from "../src/ui/focus";
import { EventRegistration } from "../src/features/event-registration";
import { AthleteCrest } from "../src/features/athlete-crest";
import { PortraitPicker } from "../src/features/portrait-picker";
import { IntegrationIcon } from "../src/ui/integration-icon";
import { requestNativeNotificationPermission } from "../src/lib/expo-push-register";
import { dismissNotificationOptIn, enableNativePush } from "../src/lib/push-notifications";
import { scheduleWaveStartReminder } from "../src/lib/wave-start-reminder";
import { AppIcon } from "../src/ui/app-icon";
import { MedalGoldFill } from "../src/ui/medal-gold-fill";
import { SHELL_RADIUS, useThemeColors } from "../src/theme";
import { decodePhoto } from "../src/lib/profile-photo";
import { uploadNativeProfileAvatar } from "../src/lib/avatar-upload";
import { useReducedMotion } from "../src/ui/use-reduced-motion";
import { useBootLoading, useBootOpened } from "../src/ui/boot-readiness";
import { useAuth } from "../src/lib/auth";
import { useCompeteStore } from "../src/lib/compete-store";
import { requestApi } from "../src/lib/api";
import { mobileEnv } from "../src/lib/env";
import { providersForDevice } from "../src/lib/platform-providers";
import { createAppleHealthDeps, createHealthConnectDeps, syncAppleHealth, syncHealthConnect } from "../src/lib/device-health";
import { isCloudOAuthProvider, startCloudTrackerConnect } from "../src/lib/tracker-connect";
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
  const { state, canWrite, dispatch, refresh, debugActive } = useCompeteStore();
  const { user, accessToken, offlineMode } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ preview?: string; sport?: string; invite?: string; calibratedProvider?: string }>();
  const preview = params.preview === "1";
  const previewSport = preview ? SPORTS.find((item) => item.id === params.sport)?.id : undefined;
  const key = `onboarding-draft:v8:${user?.id ?? "guest"}`;
  const bootOpened = useBootOpened();
  const [ready, setReady] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");
  useBootLoading(!preview && (!state || !ready), "onboarding");

  const [step, setStep] = useState(0);
  const [registered, setRegistered] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const owner = useRef(user?.id);
  owner.current = user?.id;
  useEffect(() => () => { owner.current = undefined; }, []);

  const localeDefaults = useMemo(() => detectLocaleDefaults(), []);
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

  // Wearables & Calibration state
  const deviceProviders = useMemo(() => providersForDevice(), []);
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>(
    () => (deviceProviders.find((p) => p.id === "apple_health" || p.id === "google_health")?.id ?? "strava"),
  );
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

  // Alerts state
  const [alertsBusy, setAlertsBusy] = useState(false);

  const finished = useRef(false);
  const scanBarAnim = useRef(new Animated.Value(0)).current;
  const flipAnim = useRef(new Animated.Value(0)).current;
  const calibrationStartedForRun = useRef<string | null>(null);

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
      JSON.stringify({ step, name, countryCode, units, timezone, calibrationMode }),
    ).catch(() => {});
  }, [ready, loadedKey, preview, key, step, name, countryCode, units, timezone, calibrationMode]);

  // Register primary sport automatically when arriving at Screen 10 (Confirmed Wave Pass)
  useEffect(() => {
    if (step !== 4 || registered || !state || !ready || loadedKey !== key || (!preview && (!user || !canWrite))) return;
    if (!preview && user) {
      dispatch({ type: "rename", name: name.trim() || "Athlete" });
      dispatch({ type: "set-country", countryCode });
      dispatch({ type: "set-units", units });
      dispatch({ type: "set-timezone", timezone });
      const eventsToJoin = selectedSports.includes(sport) ? selectedSports : [sport, ...selectedSports];
      for (const item of eventsToJoin) {
        if (!state.ratings.some((r) => r.sport === item && r.optedIn)) {
          dispatch({ type: "opt-in", sport: item, accountId: user.id });
        }
      }
      dispatch({ type: "set-primary", sport });
    }
    setRegistered(true);
  }, [step, registered, state, ready, loadedKey, key, preview, user, canWrite, sport, name, countryCode, units, timezone, dispatch]);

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
        if (s < 4) await new Promise((resolve) => setTimeout(resolve, reduced ? 0 : 380));
      }
      if (!alive) return;
      setScanStats({ scanned: scannedCount, found: foundCount, verified });
      setCalibDone(true);
      void playPattern("confirm");
    };

    if (preview || calibrationMode === "provisional" || !user || !state) {
      void finishSteps(0, 0, false);
      return () => { alive = false; };
    }

    const activeProvider = calibrationProvider ?? selectedProvider;
    const liveApi = Boolean(accessToken && !offlineMode);

    void (async () => {
      let scannedCount = 0;
      let foundCount = 0;
      let verified = false;
      let ticket: FitnessHistoryTicket | undefined;

      try {
        setCalibStep(1);
        if (activeProvider === "garmin") {
          // Garmin sends new activities automatically via push webhooks.
          await finishSteps(0, 0, false);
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
          if (res.ok || res.authorized) {
            const activities = (res.activities ?? []).flatMap((sample) => {
              const a = activityFromSample(sample, "recorded");
              return a ? [a] : [];
            });
            foundCount = activities.length;
            scannedCount = Math.max(scannedCount, res.scannedCount ?? foundCount);
            verified = foundCount > 0;
            dispatch({
              type: "apply-sync",
              provider: activeProvider,
              accountId: user.id,
              activities,
              linkStatus: "connected",
            });
          }
          await finishSteps(foundCount, scannedCount, verified);
          return;
        }

        if (liveApi && (activeProvider === "apple_health" || activeProvider === "google_health" || isCloudOAuthProvider(activeProvider))) {
          ticket = await requestApi<FitnessHistoryTicket>(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
            body: { provider: activeProvider, days: 90, lookback: "all" },
          });
          if (!alive) return;

          let baselineSamples: ActivitySample[] = [];
          let highlightSamples: ActivitySample[] = [];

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
            if (res.ok || res.authorized) {
              dispatch({ type: "apply-sync", provider: activeProvider, accountId: user.id, activities: [], linkStatus: "connected" });
            }
            if (res.extracted) {
              baselineSamples = res.extracted.baseline;
              highlightSamples = res.extracted.highlights;
            } else {
              baselineSamples = res.activities ?? [];
            }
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
            baselineSamples = outcome.extracted.baseline;
            highlightSamples = outcome.extracted.highlights;
            if (outcome.extracted.kept.length > 0) {
              await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history/scan", {
                body: {
                  action: "stage",
                  provider: activeProvider,
                  historyLease: ticket.lease,
                  activities: outcome.extracted.kept,
                  readiness: outcome.readiness,
                  dailyHealth: outcome.dailyHealth,
                  sleepNights: outcome.sleepNights,
                },
              });
            }
          }

          if (!alive) return;
          const baselineActivities = baselineSamples.flatMap((sample) => {
            const a = activityFromSample(sample, "recorded");
            return a ? [a] : [];
          });
          foundCount = baselineActivities.length + highlightSamples.length;
          scannedCount = Math.max(scannedCount, foundCount);

          if (baselineActivities.length > 0) {
            setCalibStep(2);
            await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/sync", {
              method: "PATCH",
              body: { historyLease: ticket.lease, selected: baselineActivities.map((a) => a.id) },
            });
            ticket = undefined;
            verified = true;
            await refresh({ skipSyncReview: true });
          } else if (highlightSamples.length > 0) {
            setCalibStep(2);
            await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
              method: "PATCH",
              body: { provider: activeProvider, lease: ticket.lease, activities: highlightSamples },
            });
            ticket = undefined;
            verified = true;
            await refresh({ skipSyncReview: true });
          } else {
            // Honest empty state — release lease without creating fake history.
            await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
              method: "DELETE",
              body: { lease: ticket.lease },
            }).catch(() => {});
            ticket = undefined;
          }
        }
      } catch (err) {
        if (alive) {
          setCalibError(err instanceof Error ? err.message : "Could not finish history calibration.");
        }
      } finally {
        if (ticket && liveApi) {
          await requestApi(mobileEnv.apiUrl, accessToken, "/api/fitness/history", {
            method: "DELETE",
            body: { lease: ticket.lease },
          }).catch(() => {});
        }
      }

      if (alive) await finishSteps(foundCount, scannedCount, verified);
    })();

    return () => {
      alive = false;
    };
  }, [step, ready, calibrationMode, calibrationProvider, preview]);

  const invite = params.invite;
  const completionRoute = invite ? { pathname: "/field" as const, params: { invite } } : "/today";
  if (!preview && state?.onboardingCompleted) return <Redirect href={completionRoute} />;
  if (!state || !ready) return <AppText>Loading setup…</AppText>;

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

  async function choosePhotoFromLibrary() {
    setPhotoBusy(true);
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

    if (selectedProvider === "apple_health" || selectedProvider === "google_health") {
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

    if (offlineMode || !accessToken || !user) {
      setWearableNote("Cloud trackers require a live signed-in account. Keep your baseline for now or use device health.");
      return;
    }

    setWearableBusy(true);
    try {
      await AsyncStorage.setItem(`onboarding-connect-return:${user.id}`, "1");
      const result = await startCloudTrackerConnect(selectedProvider);
      await AsyncStorage.removeItem(`onboarding-connect-return:${user.id}`).catch(() => {});
      if (owner.current !== user.id) return;
      if (result.tracker === "connected") {
        void playPattern("confirm");
        const linked = result.provider ?? selectedProvider;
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

  async function handleAlertsChoice(enable: boolean) {
    if (alertsBusy) return;
    setAlertsBusy(true);
    try {
      if (!preview && user) {
        if (enable && !debugActive && user.dataOrigin !== "synthetic") {
          const granted = await requestNativeNotificationPermission().catch(() => false);
          if (granted && owner.current === user.id) {
            const wave = state?.enrollments?.find((e) => e.sport === sport);
            if (wave) await scheduleWaveStartReminder(user.id, wave).catch(() => {});
            if (user.mode === "supabase" && !offlineMode && owner.current === user.id) {
              void enableNativePush({ userId: user.id, localOnly: false, accessToken }, "rival_moves").catch(() => {});
            }
          }
        } else if (!enable) {
          void dismissNotificationOptIn().catch(() => {});
        }
      }
    } finally {
      setAlertsBusy(false);
      setStep(4);
    }
  }

  async function finish() {
    if (preview) {
      router.replace("/today");
      return;
    }
    if (!user || !state || !canWrite || finished.current) return;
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
    dispatch({ type: "complete-onboarding" });
    void AsyncStorage.removeItem(key).catch(() => {});
    if (guestImported) void AsyncStorage.multiRemove([GUEST_INTRO_DRAFT_KEY, GUEST_SIGNUP_PENDING_KEY]).catch(() => {});
    router.replace(completionRoute);
  }

  const selectedProviderMeta = PROVIDERS.find((p) => p.id === selectedProvider) ?? PROVIDERS[0]!;
  const isDeviceOs = Platform.OS === "ios" || Platform.OS === "android";

  const stepHeader = () => {
    if (step === 0) {
      return {
        title: displayName !== "Athlete" ? `Looking sharp, ${firstName}.` : titles[0],
        sub: "Pulled from your account. Tap anything to tweak.",
      };
    }
    if (step === 1) {
      return {
        title: titles[1],
        sub: "Sync your workouts to start with your real Effort Score and division.",
      };
    }
    if (step === 2) {
      return {
        title: calibDone ? (scanStats.verified ? "Career verified." : "Wave seeded.") : "Calibrating...",
        sub: calibDone
          ? scanStats.verified
            ? "Your training history updated your card with verified data."
            : "You're seeded and ready. Connect a tracker anytime in Profile."
          : `Reading ${selectedProviderMeta.name} history and matching your division...`,
      };
    }
    if (step === 3) {
      return {
        title: titles[3],
        sub: `Get a heads-up when a rival passes you or your ${circuit.shortLabel} wave is about to close.`,
      };
    }
    return {
      title: titles[4],
      sub: "Your entry is locked for this week's wave. You can join more events anytime.",
    };
  };

  const headerCopy = stepHeader();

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

  const scanTranslateY = scanBarAnim.interpolate({ inputRange: [0, 1], outputRange: [-90, 140] });
  const cardFlipRotate = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "18deg"] });
  const cardFlipScale = flipAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });

  const content = (
    <SafeAreaProvider>
      <SafeAreaView style={f.safe} edges={["top", "bottom"]}>
        <OnboardingProgress index={step} count={titles.length} />

        <ScrollView
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, gap: 14 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <AppText role="display" accessibilityRole="header">{headerCopy.title}</AppText>
              <AppText role="body" secondary>{headerCopy.sub}</AppText>
            </View>
            {step === 2 && calibDone && (
              <View style={{ backgroundColor: c.actionTint, borderWidth: 1, borderColor: c.actionPrimary, borderRadius: SHELL_RADIUS.pill, paddingHorizontal: 10, paddingVertical: 5, marginTop: 4 }}>
                <AppText role="label" style={{ color: c.ink }}>{liveRankName.toUpperCase()}</AppText>
              </View>
            )}
          </View>

          {step === 0 && (
            <View style={{ gap: 14, alignItems: "center", paddingTop: 4 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Edit profile photo" onPress={() => setPhotoSheetOpen(true)} style={{ width: "100%" }}>
                <AthleteCrest model={studioCardModel} height={248} transparent bundled={Platform.OS === "android"} />
              </Pressable>

              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit Photo"
                  onPress={() => setPhotoSheetOpen(true)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    backgroundColor: c.card,
                    borderWidth: 1,
                    borderColor: c.line,
                    borderRadius: SHELL_RADIUS.pill,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                  }}
                >
                  <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: c.actionPrimary }} />
                  <AppText role="label">Edit Photo</AppText>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit Name: ${displayName}`}
                  onPress={() => {
                    setDraftNameInput(displayName === "Athlete" ? "" : displayName);
                    setNameSheetOpen(true);
                  }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    backgroundColor: c.card,
                    borderWidth: 1,
                    borderColor: c.line,
                    borderRadius: SHELL_RADIUS.pill,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                  }}
                >
                  <AppText role="caption">Name: <AppText role="label">{displayName}</AppText> ✎</AppText>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Country and units: ${countryName(countryCode) ?? countryCode}, ${units === "us" ? "mi" : "km"}`}
                  onPress={() => setCountrySheetOpen(true)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    backgroundColor: c.card,
                    borderWidth: 1,
                    borderColor: c.line,
                    borderRadius: SHELL_RADIUS.pill,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                  }}
                >
                  <AppText role="label">
                    {`${countryFlagEmoji(countryCode) ? `${countryFlagEmoji(countryCode)} ` : ""}${countryCode || "US"} · ${units === "us" ? "mi" : "km"}`}
                  </AppText>
                </Pressable>
              </View>

              <View style={{ width: "100%" }}>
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

              <AppText role="caption" secondary style={{ textAlign: "center" }}>
                Units and region auto-detected from your phone. Change anytime in Settings.
              </AppText>
            </View>
          )}

          {step === 1 && (
            <View style={{ gap: 14 }}>
              <View
                style={{
                  backgroundColor: c.card,
                  borderWidth: 1,
                  borderColor: c.line,
                  borderRadius: 22,
                  padding: 16,
                  gap: 14,
                }}
              >
                <AthleteCrest model={studioCardModel} height={152} transparent bundled={Platform.OS === "android"} />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {deviceProviders.map((provider) => {
                    const selected = selectedProvider === provider.id;
                    return (
                      <Pressable
                        key={provider.id}
                        accessibilityRole="button"
                        accessibilityLabel={provider.name}
                        accessibilityState={{ selected }}
                        onPress={() => {
                          void playCue("selection");
                          setSelectedProvider(provider.id);
                        }}
                        style={{
                          width: "48%",
                          flexGrow: 1,
                          minHeight: 44,
                          borderRadius: 12,
                          borderWidth: 1.5,
                          borderColor: selected ? c.actionPrimary : c.line,
                          backgroundColor: selected ? c.actionSoft : c.paper,
                          paddingHorizontal: 10,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <IntegrationIcon provider={provider.id} />
                        <AppText role="label" style={{ flex: 1 }} numberOfLines={1}>
                          {provider.name}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>

                {isDeviceOs && (
                  <View
                    style={{
                      backgroundColor: c.actionTint,
                      borderWidth: 1,
                      borderColor: c.actionHighlight,
                      borderRadius: 12,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                    }}
                  >
                    <AppText role="caption">
                      <AppText role="label">No watch? </AppText>
                      {Platform.OS === "ios"
                        ? "iPhone steps & runs count automatically via Apple Health."
                        : "Android steps & runs count automatically via Health Connect."}
                    </AppText>
                  </View>
                )}
              </View>

              <View style={{ gap: 8, paddingHorizontal: 4 }}>
                <AppText role="caption" secondary>
                  <AppText role="label" style={{ color: c.actionPrimary }}>✓  </AppText>
                  Pulls recent workout history so your home tab starts live
                </AppText>
                <AppText role="caption" secondary>
                  <AppText role="label" style={{ color: c.actionPrimary }}>✓  </AppText>
                  Read-only access — we never post without permission
                </AppText>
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
              <Animated.View
                style={{
                  width: "100%",
                  overflow: "hidden",
                  borderRadius: 20,
                  transform: [{ perspective: 900 }, { rotateY: cardFlipRotate }, { scale: cardFlipScale }],
                }}
              >
                <AthleteCrest model={studioCardModel} height={224} transparent bundled={Platform.OS === "android"} />
                {!calibDone && !reduced && (
                  <Animated.View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      left: 24,
                      right: 24,
                      top: "40%",
                      height: 36,
                      backgroundColor: c.actionTint,
                      borderBottomWidth: 2,
                      borderBottomColor: c.actionPrimary,
                      transform: [{ translateY: scanTranslateY }],
                    }}
                  />
                )}
              </Animated.View>

              <View
                style={{
                  width: "100%",
                  backgroundColor: c.card,
                  borderWidth: 1,
                  borderColor: c.line,
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 6,
                }}
              >
                {calibRows.map(([label, value], i) => {
                  const done = calibStep > i;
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
                      <AppText role="label" style={{ color: i === 2 && done ? c.actionPrimary : c.muted }}>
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
            </View>
          )}

          {step === 3 && (
            <View style={{ gap: 20, paddingTop: 12 }}>
              <View style={{ alignItems: "center", gap: 2 }}>
                <AppText role="label" secondary>
                  {new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
                </AppText>
                <AppText role="hero">
                  9:41
                </AppText>
              </View>

              <View style={{ gap: 12 }}>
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
                  <View
                    key={notif.title}
                    style={{
                      backgroundColor: c.card,
                      borderWidth: 1,
                      borderColor: c.line,
                      borderRadius: 18,
                      padding: 14,
                      flexDirection: "row",
                      gap: 12,
                      alignItems: "flex-start",
                    }}
                  >
                    <View style={{ width: 38, height: 38, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
                      <MedalGoldFill radius={10} />
                      <AppIcon name="notifications" size={20} color={c.textOnAction} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                        <AppText role="nav" secondary>OVERTAEK</AppText>
                        <AppText role="nav" secondary>{notif.time}</AppText>
                      </View>
                      <AppText role="label">{notif.title}</AppText>
                      <AppText role="caption" secondary>{notif.body}</AppText>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}

          {step === 4 && (
            <EventRegistration
              state={state}
              event={sport}
              registered={registered}
              ticketOnly
              showCourseMap
              hideTicketAction
              busy={saving || (!preview && !canWrite)}
              error={saveError ?? undefined}
              onBack={() => {
                setRegistered(false);
                setStep(3);
              }}
              onClaim={() => void finish()}
              onView={() => void finish()}
            />
          )}
        </ScrollView>

        <View style={{ paddingHorizontal: 20, paddingBottom: 12, paddingTop: 6, gap: 10 }}>
          {step === 0 && (
            <FocusButton label="Lock In Card" onPress={lockInStudio} />
          )}

          {step === 1 && (
            <>
              <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                <IconButton icon="back" label="Back" disabled={wearableBusy} onPress={() => setStep(0)} />
                <View style={{ flex: 1 }}>
                  <FocusButton
                    label={wearableBusy ? "Connecting…" : `Connect ${selectedProviderMeta.name}`}
                    busy={wearableBusy}
                    onPress={() => void startWearableConnect()}
                  />
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Keep Provisional Score for now" disabled={wearableBusy} onPress={skipWearables} style={{ alignItems: "center", paddingVertical: 6 }}>
                <AppText role="label" secondary>Keep Provisional Score for now</AppText>
              </Pressable>
            </>
          )}

          {step === 2 && (
            <FocusButton
              label={calibDone ? (scanStats.verified ? "Claim Verified License" : "Continue") : "Calibrating…"}
              disabled={!calibDone}
              onPress={() => setStep(3)}
            />
          )}

          {step === 3 && (
            <>
              <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                <IconButton icon="back" label="Back" disabled={alertsBusy} onPress={() => setStep(2)} />
                <View style={{ flex: 1 }}>
                  <FocusButton label="Turn On Race Alerts" busy={alertsBusy} onPress={() => void handleAlertsChoice(true)} />
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Not now" disabled={alertsBusy} onPress={() => void handleAlertsChoice(false)} style={{ alignItems: "center", paddingVertical: 6 }}>
                <AppText role="label" secondary>Not now</AppText>
              </Pressable>
            </>
          )}

          {step === 4 && (
            <FocusButton
              label={saving ? "Entering…" : "Enter the Start Line"}
              busy={saving}
              disabled={saving || (!preview && !canWrite)}
              onPress={() => void finish()}
            />
          )}
        </View>

        <FocusSheet modal={false} open={nameSheetOpen} title="Edit Athlete Name" onClose={() => setNameSheetOpen(false)}>
          <View style={{ gap: 12 }}>
            <AppText role="caption" secondary>Shown on your 3D Athlete Card and weekly wave standings.</AppText>
            <TextInput
              style={f.input}
              accessibilityLabel="Athlete name"
              placeholder="Athlete name"
              value={draftNameInput}
              onChangeText={setDraftNameInput}
              maxLength={80}
              autoFocus
            />
            <FocusButton
              label="Save Name"
              onPress={() => {
                if (draftNameInput.trim()) setName(draftNameInput.trim());
                setNameSheetOpen(false);
              }}
            />
          </View>
        </FocusSheet>

        <FocusSheet modal={false} open={photoSheetOpen} title="Update Race Look" onClose={() => setPhotoSheetOpen(false)}>
          <View style={{ gap: 10 }}>
            <FocusButton
              label={photoBusy ? "Reading photo…" : "Upload profile photo"}
              busy={photoBusy}
              onPress={() => void choosePhotoFromLibrary()}
            />
            <FocusButton
              secondary
              label="Customize athlete look"
              disabled={photoBusy}
              onPress={() => {
                setPhotoSheetOpen(false);
                setPortraitPickerOpen(true);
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

        <FocusSheet modal={false} open={countrySheetOpen} title="Region & Country" onClose={() => setCountrySheetOpen(false)}>
          <View style={{ gap: 10 }}>
            <CountryPicker
              value={countryCode}
              onChange={(nextCode) => {
                setCountryCode(nextCode);
                if (nextCode) {
                  setUnits(onboardingCountryAndUnitsFromLocale({ regionCode: nextCode }).units);
                }
                setCountrySheetOpen(false);
              }}
            />
          </View>
        </FocusSheet>
      </SafeAreaView>
    </SafeAreaProvider>
  );

  if (!bootOpened) return content;
  return <Modal visible presentationStyle="fullScreen" animationType={reduced ? "none" : "fade"}>{content}</Modal>;
}
