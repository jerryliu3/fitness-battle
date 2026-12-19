import { OnboardingProgress } from "../src/ui/onboarding-progress";
import { MaterialPanel } from "../src/ui/material-panel";
import { SportingWorld } from "../src/features/sporting-world";
import { PortraitExport } from "../src/features/portrait-export";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Pressable, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient as SvgLinearGradient, Rect, Stop } from "react-native-svg";
import {
  EMPTY_GUEST_INTRO,
  GUEST_OAUTH_SIGNUP_PENDING,
  GUEST_SIGNUP_PENDING_KEY,
  ONBOARDING_LOOK_PRESETS,
  ONBOARDING_RHYTHMS,
  ONBOARDING_SPORT_EMOJI_SCALE,
  ONBOARDING_SPORT_TILES as sportTiles,
  ONBOARDING_STEPS,
  ONBOARDING_TITLES,
  SPORTS,
  currentWeekNumber,
  guestIntroForAccount,
  isGuestPhoto,
  onboardingAthleteCard,
  onboardingPortrait,
  onboardingPreviewScore,
  onboardingWorldCircuitForSport,
  onboardingWorldModel,
  portraitImage,
  portraitSvg,
  portraitSwatch,
  sportById,
  type OnboardingLookPreset,
  type OnboardingRhythmId,
  type OnboardingStep,
  type SportId,
} from "@fitness-battle/shared";
import { prefetchOnboardingCourseFromApi } from "../src/lib/onboarding-course";
import { OnboardingCanvas, ONBOARDING_CANVAS } from "../src/ui/onboarding-canvas";
import { OnboardingAthlete } from "../src/features/onboarding-athlete";
import * as ImagePicker from "expo-image-picker";
import { OnboardingOvertake } from "../src/features/onboarding-overtake";
import { LegalLinks } from "../src/features/legal-links";
import { SocialAuthButtons } from "../src/features/social-auth-buttons";
import { IconButton } from "../src/ui/icon-button";
import { AppIcon } from "../src/ui/app-icon";
import { GUEST_INTRO_DRAFT_KEY, readGuestIntroDraft, type GuestIntroDraft } from "../src/lib/guest-intro";
import { useAuth } from "../src/lib/auth";
import { useCompeteStore } from "../src/lib/compete-store";
import { playCue } from "../src/lib/haptics";
import { SHELL_RADIUS, useThemeColors } from "../src/theme";
import { FocusButton, useFocusStyles } from "../src/ui/focus";
import { useBootLoading } from "../src/ui/boot-readiness";
import { AppText } from "../src/ui/section";

function LookPresetThumb({ preset, size }: { preset: OnboardingLookPreset; size: number }) {
  const [light, dark] = portraitSwatch("color", preset.portrait.color)!;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden" }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Defs>
          <SvgLinearGradient id={`look_${preset.id}`} x1="75%" y1="0%" x2="22%" y2="100%">
            <Stop offset="0" stopColor={light} />
            <Stop offset="1" stopColor={dark} />
          </SvgLinearGradient>
        </Defs>
        <Rect width={size} height={size} fill={`url(#look_${preset.id})`} />
      </Svg>
      <Image source={{ uri: portraitImage(preset.portrait) }} style={{ width: size, height: size }} />
    </View>
  );
}

export default function Welcome() {
  const { user, loading, offlineMode, signIn: authSignIn, signUp, signInWithGoogle, signInWithApple } = useAuth();
  const { state } = useCompeteStore();
  const router = useRouter();
  const { preview: previewParam, invite } = useLocalSearchParams<{ preview?: string; invite?: string }>();
  const preview = previewParam === "1";
  const socialEnabled = offlineMode === false && !preview;
  const setupRoute = invite ? { pathname: "/onboarding" as const, params: { invite } } : "/onboarding";
  const colors = useThemeColors();
  const f = useFocusStyles();
  const accountId = preview ? undefined : user?.id;
  const waitingForProfile = !preview && (loading || Boolean(user && !state));
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<OnboardingStep>("sport");
  useBootLoading(!preview && (loading || !ready));
  const [draft, setDraft] = useState<GuestIntroDraft>(EMPTY_GUEST_INTRO);
  const [cardDraft, setCardDraft] = useState<GuestIntroDraft>(EMPTY_GUEST_INTRO);
  const [globeFocusRequest, setGlobeFocusRequest] = useState(0);
  const [pendingLookExport, setPendingLookExport] = useState<OnboardingLookPreset | null>(null);
  const [overtakeVisit, setOvertakeVisit] = useState(0);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailExpanded, setEmailExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [cardHeld, setCardHeld] = useState(false);

  const steps: readonly OnboardingStep[] = user && !preview ? ONBOARDING_STEPS.filter((s) => s !== "account") : ONBOARDING_STEPS;
  const selectedSport: SportId = draft.sport ?? "running";
  const selectedRhythm: OnboardingRhythmId = draft.rhythm ?? "regular";
  const overtookAlex = Boolean(draft.overtookAlex);
  const existingPhoto = !preview && user ? state?.avatarUrl : undefined;

  const worldModel = useMemo(() => onboardingWorldModel(selectedSport), [selectedSport]);
  const circuit = useMemo(() => onboardingWorldCircuitForSport(selectedSport), [selectedSport]);
  const weekNumber = useMemo(() => currentWeekNumber(new Date()), []);
  const previewScore = useMemo(
    () => onboardingPreviewScore(selectedRhythm, overtookAlex),
    [selectedRhythm, overtookAlex],
  );

  const card = useMemo(
    () =>
      onboardingAthleteCard(
        {
          ...cardDraft,
          photo: cardDraft.photo ?? existingPhoto ?? undefined,
        },
        {
          previewScore,
          overtakes: overtookAlex ? 1 : 0,
        },
      ),
    [cardDraft, existingPhoto, previewScore, overtookAlex],
  );

  useEffect(() => {
    if (cardHeld) return;
    const timer = setTimeout(() => setCardDraft(draft), 100);
    return () => clearTimeout(timer);
  }, [draft, cardHeld]);

  useEffect(() => {
    if (!ready || loading || preview || state?.onboardingCompleted) return;
    const timer = setTimeout(() => {
      void AsyncStorage.setItem(GUEST_INTRO_DRAFT_KEY, JSON.stringify(draft)).catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [ready, loading, draft, preview, state?.onboardingCompleted]);

  useEffect(() => {
    if (!ready || (!preview && state?.onboardingCompleted)) return;
    void prefetchOnboardingCourseFromApi();
  }, [ready, preview, state?.onboardingCompleted]);

  useEffect(() => {
    if (waitingForProfile) return;
    let alive = true;
    void Promise.all([readGuestIntroDraft(), AsyncStorage.getItem(GUEST_SIGNUP_PENDING_KEY)])
      .then(([saved, pending]) => {
        if (!alive) return;
        const initial = preview
          ? EMPTY_GUEST_INTRO
          : user && state
            ? guestIntroForAccount(saved, pending, user.email) ?? {
                ...EMPTY_GUEST_INTRO,
                sport: state.primary,
                name: user.displayName || state.name,
                city: state.city || "",
                countryCode: state.countryCode || "",
              }
            : saved ?? EMPTY_GUEST_INTRO;
        setDraft(initial);
        setCardDraft(initial);
        setReady(true);
      })
      .catch(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [preview, accountId, waitingForProfile]);

  const handleOvertakeCountChange = useCallback((count: number) => {
    if (count > 0) {
      setDraft((prev) => (prev.overtookAlex ? prev : { ...prev, overtookAlex: true }));
    }
  }, []);

  if (!preview && user && state?.onboardingCompleted) {
    return <Redirect href={invite ? { pathname: "/field", params: { invite } } : "/today"} />;
  }
  if (loading || !ready) return <View style={{ flex: 1, backgroundColor: colors.paper }} />;

  const index = steps.indexOf(step);

  async function saveCompletedIntro(pendingEmail: string) {
    const completed = {
      ...draft,
      photo: draft.photo ?? (existingPhoto ? undefined : onboardingPortrait(draft)),
      introCompleted: true,
    };
    setDraft(completed);
    await AsyncStorage.setItem(GUEST_INTRO_DRAFT_KEY, JSON.stringify(completed));
    await AsyncStorage.setItem(GUEST_SIGNUP_PENDING_KEY, pendingEmail.trim().toLowerCase());
  }

  async function next() {
    setError(null);
    setCardDraft(draft);
    if (step === "overtake" && user && !preview) {
      try {
        await saveCompletedIntro(user.email);
        router.replace(setupRoute);
      } catch {
        setError("Could not save setup on this device. Please try again.");
      }
      return;
    }
    const nextStep = steps[index + 1];
    if (nextStep) setStep(nextStep);
  }

  function selectSport(sport: SportId) {
    void playCue("selection");
    setDraft((d) => ({ ...d, sport }));
    setGlobeFocusRequest((n) => n + 1);
  }

  function selectRhythm(rhythm: OnboardingRhythmId) {
    void playCue("selection");
    setDraft((d) => ({ ...d, rhythm }));
  }

  function selectLookPreset(preset: OnboardingLookPreset) {
    void playCue("selection");
    setError(null);
    setDraft((d) => ({ ...d, lookId: preset.id }));
    setPendingLookExport(preset);
  }

  async function choosePhoto() {
    setPhotoBusy(true);
    setError(null);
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
      setPendingLookExport(null);
      setDraft((d) => ({ ...d, photo, lookId: undefined }));
      setCardDraft((d) => ({ ...d, photo, lookId: undefined }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function createAccount() {
    if (busy) return;
    if (preview) {
      router.replace(`/onboarding?preview=1&sport=${selectedSport}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const normalized = email.trim().toLowerCase();
      await saveCompletedIntro(normalized);
      const displayName = draft.name.trim() || normalized.split("@")[0] || "Athlete";
      const result = await signUp({ email: normalized, password, displayName });
      if (result.error) {
        await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
        if (/already\s*(?:registered|exists)/i.test(result.error)) {
          const existing = await authSignIn(normalized, password);
          if (existing.error) {
            setError(existing.error);
            return;
          }
          setPassword("");
          router.replace(setupRoute);
          return;
        }
        setError(result.error);
        return;
      }
      setPassword("");
      if (result.needsEmailConfirm) {
        setConfirmation(true);
        return;
      }
      router.replace(setupRoute);
    } catch (err) {
      void AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY).catch(() => {});
      setError(err instanceof Error ? err.message : "Could not create your account.");
    } finally {
      setBusy(false);
    }
  }

  async function createSocialAccount(provider: "google" | "apple") {
    if (busy) return;
    if (preview) {
      router.replace(`/onboarding?preview=1&sport=${selectedSport}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const completed = {
        ...draft,
        photo: draft.photo ?? (existingPhoto ? undefined : onboardingPortrait(draft)),
        introCompleted: true,
      };
      setDraft(completed);
      await AsyncStorage.setItem(GUEST_INTRO_DRAFT_KEY, JSON.stringify(completed));
      await AsyncStorage.setItem(GUEST_SIGNUP_PENDING_KEY, GUEST_OAUTH_SIGNUP_PENDING);
      const action = provider === "google" ? signInWithGoogle : signInWithApple;
      const result = await action();
      if (result.cancelled) {
        await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
        return;
      }
      if (result.error) {
        await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
        setError(result.error);
        return;
      }
      router.replace(setupRoute);
    } catch (err) {
      void AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY).catch(() => {});
      setError(err instanceof Error ? err.message : "Could not create your account.");
    } finally {
      setBusy(false);
    }
  }

  async function signInExisting() {
    if (!preview) await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY).catch(() => {});
    router.push({ pathname: "/athlete", params: { from: "onboarding", invite } });
  }

  const back = index > 0 ? (
    <IconButton
      icon="back"
      label="Back"
      disabled={busy || photoBusy}
      onPress={() => {
        if (step === "account" && socialEnabled && emailExpanded) {
          setError(null);
          setEmailExpanded(false);
          return;
        }
        setStep(steps[index - 1]!);
      }}
    />
  ) : null;

  const actions = (label: string, onPress: () => void, disabled = false) => (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      {back}
      <View style={{ flex: 1 }}>
        <FocusButton fit label={label} disabled={disabled} onPress={onPress} />
      </View>
    </View>
  );

  const warmingBeforeSelection = step === "sport" && !user;
  const replaySport = warmingBeforeSelection ? "running" : selectedSport;
  const geographicReplay = replaySport && sportById(replaySport).gps;

  return (
    <View style={{ flex: 1, backgroundColor: colors.paper, overflow: "hidden" }}>
      {pendingLookExport && (
        <PortraitExport
          key={pendingLookExport.id}
          svg={portraitSvg(pendingLookExport.portrait)}
          onResult={(url) => {
            if (isGuestPhoto(url)) {
              setDraft((d) => ({ ...d, photo: url }));
              setCardDraft((d) => ({ ...d, photo: url }));
            }
            setPendingLookExport(null);
          }}
        />
      )}

      {(step === "overtake" || (geographicReplay && (warmingBeforeSelection || step === "rhythm" || step === "look"))) && (
        <View
          pointerEvents={step === "overtake" ? "auto" : "none"}
          accessibilityElementsHidden={step !== "overtake"}
          importantForAccessibility={step === "overtake" ? "auto" : "no-hide-descendants"}
          style={{ position: "absolute", inset: 0, opacity: step === "overtake" ? 1 : 0 }}
        >
          <OnboardingOvertake
            key={`${geographicReplay ? "gps" : replaySport}:${overtakeVisit}`}
            active={step === "overtake"}
            interactiveHold
            initialCompleted={overtookAlex}
            sport={replaySport}
            name={draft.name.trim() || "You"}
            photo={draft.photo ?? existingPhoto ?? onboardingPortrait(draft)}
            onOvertakeCountChange={handleOvertakeCountChange}
            onBack={() => {
              setOvertakeVisit((value) => value + 1);
              setStep("look");
            }}
            onComplete={() => void next()}
          />
        </View>
      )}

      <SafeAreaView pointerEvents="box-none" style={{ flex: 1 }} edges={["top", "bottom"]}>
        <OnboardingProgress index={index} count={steps.length} />
        <OnboardingCanvas height={ONBOARDING_CANVAS.height} pointerEvents={step === "overtake" ? "none" : "box-none"}>
          {(scale) => {
            const field = { ...f.input, minHeight: 0, height: 46 * scale, paddingVertical: 8 * scale };
            const box = (top: number, height: number) => ({
              position: "absolute" as const,
              left: 16 * scale,
              right: 16 * scale,
              top: top * scale,
              height: height * scale,
            });

            return (
              <>
                <OnboardingAthlete layoutScale={scale} model={card} step={step} onInteractionChange={setCardHeld} />

                {step !== "overtake" && (
                  <View pointerEvents="none" style={{ ...box(8, 58), flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <AppText role="display" accessibilityRole="header" maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>
                        {ONBOARDING_TITLES[step]}
                      </AppText>
                      <AppText role="caption" secondary numberOfLines={2} maxFontSizeMultiplier={1.2}>
                        {step === "sport"
                          ? "Pick your sport to join this week's live city wave."
                          : step === "rhythm"
                            ? "Sets your starting Effort Score before syncing a watch."
                            : step === "look"
                              ? "You'll see yourself on your card and live overtakes."
                              : `Save your card and lock your spot in ${circuit.shortLabel}'s wave.`}
                      </AppText>
                    </View>
                    {step === "sport" && (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          backgroundColor: colors.card,
                          borderWidth: 1,
                          borderColor: colors.line,
                          borderRadius: SHELL_RADIUS.pill,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          marginTop: 2,
                        }}
                      >
                        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.statusSuccess }} />
                        <AppText role="caption" style={{ fontWeight: "700" }}>{`WK ${weekNumber}`}</AppText>
                      </View>
                    )}
                  </View>
                )}

                {step === "overtake" && (
                  <View pointerEvents="none" style={{ position: "absolute", top: 8 * scale, left: 16 * scale, right: 122 * scale, borderRadius: 18, overflow: "hidden" }}>
                    <MaterialPanel style={{ position: "absolute", inset: 0 }} />
                    <View style={{ padding: 12 * scale, gap: 4 }}>
                      <AppText role="heading" maxFontSizeMultiplier={1.2}>
                        {overtookAlex ? "Overtake complete!" : "Make training fun."}
                      </AppText>
                      <AppText role="caption" maxFontSizeMultiplier={1.2}>
                        {overtookAlex
                          ? "You surged past Alex into #1 and earned +45 Effort."
                          : "Race your level. Hold below to surge past Alex and make the next overtake yours."}
                      </AppText>
                    </View>
                  </View>
                )}

                {step === "sport" && (
                  <>
                    <View style={box(68, 174)}>
                      <SportingWorld
                        model={worldModel}
                        selectedPinId={worldModel.defaultSelectedId}
                        focusRequest={globeFocusRequest}
                        embeddedHeight={172 * scale}
                        onSelectPin={(pin) => {
                          if (SPORTS.some((s) => s.id === pin.sport)) {
                            selectSport(pin.sport as SportId);
                          }
                        }}
                      />
                    </View>
                    <View
                      style={{
                        ...box(246, 36),
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        backgroundColor: colors.card,
                        borderWidth: 1,
                        borderColor: colors.line,
                        borderRadius: 12,
                        paddingHorizontal: 12 * scale,
                      }}
                    >
                      <AppText role="caption" numberOfLines={1} style={{ flex: 1 }}>
                        <AppText role="caption" style={{ color: colors.actionPrimary, fontWeight: "700" }}>{circuit.sportName}</AppText>
                        {` · ${circuit.location}`}
                      </AppText>
                      <AppText role="caption" secondary>{circuit.timeLeftLabel}</AppText>
                    </View>

                    <View style={box(290, 224)}>
                      {SPORTS.map((sport, idx) => {
                        const selected = selectedSport === sport.id;
                        const tileCircuit = onboardingWorldCircuitForSport(sport.id);
                        return (
                          <Pressable
                            key={sport.id}
                            accessibilityRole="button"
                            accessibilityLabel={sport.name}
                            accessibilityState={{ selected }}
                            onPress={() => selectSport(sport.id)}
                            style={{
                              width: 158 * scale,
                              height: 106 * scale,
                              alignItems: "center",
                              justifyContent: "center",
                              borderRadius: 20,
                              borderWidth: 2,
                              borderColor: selected ? colors.actionPrimary : "transparent",
                              backgroundColor: sportTiles[sport.id].background,
                              position: "absolute",
                              start: (idx % 2) * 170 * scale,
                              top: Math.floor(idx / 2) * 114 * scale,
                              paddingBottom: 14 * scale,
                            }}
                          >
                            <AppText
                              accessible={false}
                              allowFontScaling={false}
                              role="display"
                              style={{
                                textAlign: "center",
                                includeFontPadding: false,
                                transform: sportTiles[sport.id].mirror
                                  ? [{ scale: ONBOARDING_SPORT_EMOJI_SCALE * 0.68 * scale }, { scaleX: -1 }]
                                  : [{ scale: ONBOARDING_SPORT_EMOJI_SCALE * 0.68 * scale }],
                              }}
                            >
                              {sportTiles[sport.id].emoji}
                            </AppText>
                            <AppText role="label" numberOfLines={1} style={{ color: "#14161B", position: "absolute", bottom: 20 * scale, textAlign: "center" }}>
                              {sport.name}
                            </AppText>
                            <AppText role="caption" numberOfLines={1} style={{ color: "#4B5563", position: "absolute", bottom: 6 * scale, fontSize: 11 * scale }}>
                              {tileCircuit.shortLabel}
                            </AppText>
                            {selected && (
                              <View pointerEvents="none" style={{ position: "absolute", top: 8, right: 8, width: 22, height: 22, borderRadius: 11, backgroundColor: "#14161B", alignItems: "center", justifyContent: "center" }}>
                                <AppText accessible={false} allowFontScaling={false} role="caption" style={{ color: "#ffffff", fontWeight: "700" }}>✓</AppText>
                              </View>
                            )}
                          </Pressable>
                        );
                      })}
                    </View>

                    <View style={{ ...box(526, 108), gap: 8 * scale }}>
                      <FocusButton fit label={`Join ${circuit.shortLabel} ${circuit.sportName} Wave`} onPress={() => void next()} />
                      {(!user || preview) && (
                        <FocusButton fit secondary label="I already have an account" onPress={() => void signInExisting()} />
                      )}
                    </View>
                  </>
                )}

                {step === "rhythm" && (
                  <View style={{ ...box(328, 248), gap: 8 * scale }}>
                    {ONBOARDING_RHYTHMS.map((item) => {
                      const selected = selectedRhythm === item.id;
                      return (
                        <Pressable
                          key={item.id}
                          accessibilityRole="button"
                          accessibilityLabel={`${item.label}, ${item.score} effort`}
                          accessibilityState={{ selected }}
                          onPress={() => selectRhythm(item.id)}
                          style={{
                            backgroundColor: selected ? colors.actionSoft : colors.card,
                            borderWidth: 1.5,
                            borderColor: selected ? colors.actionPrimary : colors.line,
                            borderRadius: 14,
                            paddingHorizontal: 14 * scale,
                            paddingVertical: 9 * scale,
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <AppText role="label">{item.label}</AppText>
                              {item.recommended && (
                                <View style={{ backgroundColor: colors.actionTint, borderRadius: 99, paddingHorizontal: 7, paddingVertical: 2 }}>
                                  <AppText role="caption" style={{ color: colors.ink, fontSize: 10, fontWeight: "700" }}>Recommended</AppText>
                                </View>
                              )}
                            </View>
                            <AppText role="caption" secondary numberOfLines={1}>{item.sub}</AppText>
                          </View>
                          <AppText role="heading" style={{ color: selected ? colors.ink : colors.muted }}>
                            {item.score.toLocaleString("en-US")}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                {step === "look" && (
                  <View style={{ ...box(392, 180), gap: 12 * scale }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={draft.photo ? "Change uploaded photo" : "Upload profile photo (optional)"}
                      disabled={photoBusy}
                      onPress={() => void choosePhoto()}
                      style={{
                        height: 48 * scale,
                        borderRadius: 14,
                        backgroundColor: colors.card,
                        borderWidth: 1,
                        borderColor: colors.line,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                      }}
                    >
                      <AppIcon name="edit" size={18} color={colors.ink} />
                      <AppText role="label">
                        {photoBusy ? "Reading photo…" : draft.photo && !draft.lookId ? "Change uploaded photo" : "Upload profile photo (optional)"}
                      </AppText>
                    </Pressable>
                    <AppText role="caption" secondary style={{ textAlign: "center", letterSpacing: 1, fontWeight: "700" }}>
                      OR PICK AN ATHLETE LOOK
                    </AppText>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      {ONBOARDING_LOOK_PRESETS.map((preset) => {
                        const selected = draft.lookId === preset.id;
                        return (
                          <Pressable
                            key={preset.id}
                            accessibilityRole="button"
                            accessibilityLabel={`${preset.label} look`}
                            accessibilityState={{ selected }}
                            onPress={() => selectLookPreset(preset)}
                            style={{
                              width: 58 * scale,
                              height: 58 * scale,
                              borderRadius: 29 * scale,
                              padding: 2,
                              borderWidth: 2,
                              borderColor: selected ? colors.actionPrimary : colors.line,
                              backgroundColor: colors.card,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <LookPresetThumb preset={preset} size={50 * scale} />
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}

                {step === "account" && (socialEnabled && !emailExpanded ? (
                  <>
                    <View style={box(406, 160)}>
                      <SocialAuthButtons
                        scale={scale}
                        busy={busy}
                        onApple={() => void createSocialAccount("apple")}
                        onGoogle={() => void createSocialAccount("google")}
                        onEmail={() => {
                          setError(null);
                          setEmailExpanded(true);
                        }}
                      />
                    </View>
                    <View style={{ ...box(576, 52), flexDirection: "row", gap: 12, alignItems: "center" }}>
                      {back}
                      <View style={{ flex: 1, justifyContent: "center" }}>
                        {error ? (
                          <AppText role="caption" accessibilityRole="alert" numberOfLines={2} adjustsFontSizeToFit>{error}</AppText>
                        ) : (
                          <LegalLinks consent />
                        )}
                      </View>
                    </View>
                  </>
                ) : step === "account" ? (
                  <>
                    <View style={box(408, 46)}>
                      <TextInput
                        maxFontSizeMultiplier={1.2}
                        accessibilityLabel="Email"
                        placeholder="Email"
                        style={field}
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoComplete="email"
                        editable={!confirmation}
                      />
                    </View>
                    <View style={box(464, 46)}>
                      <TextInput
                        maxFontSizeMultiplier={1.2}
                        accessibilityLabel="Password"
                        placeholder="Password"
                        style={field}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry
                        autoCapitalize="none"
                        autoComplete="new-password"
                        editable={!confirmation}
                      />
                    </View>
                    {!error && !confirmation && <View style={box(520, 32)}><LegalLinks consent /></View>}
                  </>
                ) : null)}

                {(error || confirmation) && !(step === "account" && socialEnabled && !emailExpanded) && (
                  <View style={box(544, 36)}>
                    <AppText role="caption" accessibilityRole="alert" numberOfLines={2} adjustsFontSizeToFit>
                      {error ?? "Check your email to confirm your account and continue setup."}
                    </AppText>
                  </View>
                )}

                {step !== "sport" && step !== "overtake" && !(step === "account" && socialEnabled && !emailExpanded) && (
                  <View style={box(584, 52)}>
                    {step === "account"
                      ? actions(
                          busy ? "Creating…" : "Continue",
                          () => void createAccount(),
                          busy || confirmation || !email.trim() || password.length < 6,
                        )
                      : actions("Continue", () => void next(), photoBusy)}
                  </View>
                )}
              </>
            );
          }}
        </OnboardingCanvas>
      </SafeAreaView>
    </View>
  );
}
