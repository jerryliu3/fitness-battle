import { OnboardingProgress } from "../src/ui/onboarding-progress";
import { OnboardingGlobeStage, type GlobeStage } from "../src/features/onboarding-globe-stage";
import { PortraitExport } from "../src/features/portrait-export";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Defs, LinearGradient as SvgLinearGradient, Rect, Stop } from "react-native-svg";
import {
  EMPTY_GUEST_INTRO,
  GUEST_OAUTH_SIGNUP_PENDING,
  GUEST_SIGNUP_PENDING_KEY,
  ONBOARDING_RHYTHMS,
  ONBOARDING_RHYTHM_SUBTITLE,
  ONBOARDING_STEPS,
  ONBOARDING_TITLES,
  guestIntroForAccount,
  initialPortrait,
  isGuestPhoto,
  onboardingAccountRecap,
  onboardingAccountSubtitle,
  onboardingAthleteCard,
  onboardingPortrait,
  onboardingPreviewScore,
  onboardingRhythmDesign,
  onboardingSampleWorkoutCopy,
  onboardingWorldCircuitForSport,
  portraitGroups,
  portraitImage,
  portraitSvg,
  portraitSwatch,
  toggleOnboardingEventSelection,
  type OnboardingRhythmId,
  type OnboardingStep,
  type Portrait,
  type SportId,
} from "@fitness-battle/shared";
import { prefetchOnboardingCourseFromApi } from "../src/lib/onboarding-course";
import { OnboardingCanvas, ONBOARDING_CANVAS } from "../src/ui/onboarding-canvas";
import { OnboardingAthlete } from "../src/features/onboarding-athlete";
import * as ImagePicker from "expo-image-picker";
import { OnboardingOvertake } from "../src/features/onboarding-overtake";
import { AuthEntryForm } from "../src/features/auth-entry-form";
import { SignInTrackBackdrop } from "../src/ui/sign-in-track-hero";
import { IconButton } from "../src/ui/icon-button";
import { AppIcon } from "../src/ui/app-icon";
import { GUEST_INTRO_DRAFT_KEY, readGuestIntroDraft, type GuestIntroDraft } from "../src/lib/guest-intro";
import { useAuth } from "../src/lib/auth";
import { useCompeteStore } from "../src/lib/compete-store";
import { playCue } from "../src/lib/haptics";
import { SHELL_RADIUS, useThemeColors } from "../src/theme";
import { FocusButton } from "../src/ui/focus";
import { useBootLoading } from "../src/ui/boot-readiness";
import { AppText } from "../src/ui/section";

function PortraitThumb({ portrait, size, gradientId }: { portrait: Portrait; size: number; gradientId: string }) {
  const [light, dark] = portraitSwatch("color", portrait.color)!;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden" }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Defs>
          <SvgLinearGradient id={gradientId} x1="75%" y1="0%" x2="22%" y2="100%">
            <Stop offset="0" stopColor={light} />
            <Stop offset="1" stopColor={dark} />
          </SvgLinearGradient>
        </Defs>
        <Rect width={size} height={size} fill={`url(#${gradientId})`} />
      </Svg>
      <Image source={{ uri: portraitImage(portrait) }} style={{ width: size, height: size }} />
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
  const accountId = preview ? undefined : user?.id;
  const waitingForProfile = !preview && (loading || Boolean(user && !state));
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<OnboardingStep>("sport");
  useBootLoading(!preview && (loading || !ready), "welcome");
  const [draft, setDraft] = useState<GuestIntroDraft>(EMPTY_GUEST_INTRO);
  const [cardDraft, setCardDraft] = useState<GuestIntroDraft>(EMPTY_GUEST_INTRO);
  const [globeStage, setGlobeStage] = useState<GlobeStage>(0);
  const [pendingPortraitExport, setPendingPortraitExport] = useState<{ key: number; portrait: Portrait } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailExpanded, setEmailExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [cardHeld, setCardHeld] = useState(false);

  const steps: readonly OnboardingStep[] = user && !preview ? ONBOARDING_STEPS.filter((s) => s !== "account") : ONBOARDING_STEPS;
  const selectedSports: readonly SportId[] = draft.selectedSports ?? [];
  const selectedSport: SportId = draft.sport ?? selectedSports[0] ?? "running";
  const selectedRhythm: OnboardingRhythmId = draft.rhythm ?? "regular";
  const overtookAlex = Boolean(draft.overtookAlex);
  const existingPhoto = !preview && user ? state?.avatarUrl : undefined;

  const circuit = useMemo(() => onboardingWorldCircuitForSport(selectedSport), [selectedSport]);
  const accountRecap = useMemo(
    () => onboardingAccountRecap(selectedSports, selectedSport),
    [selectedSports, selectedSport],
  );
  const activePortrait = useMemo(() => draft.portrait ?? initialPortrait(selectedSport), [draft.portrait, selectedSport]);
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
        step === "rhythm"
          ? { blank: true, design: onboardingRhythmDesign(selectedRhythm) }
          : {
              previewScore,
              overtakes: overtookAlex ? 1 : 0,
            },
      ),
    [cardDraft, existingPhoto, previewScore, overtookAlex, step, selectedRhythm],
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

  const selectSport = useCallback((sport: SportId) => {
    setDraft((d) => ({ ...d, sport }));
  }, []);

  const toggleSport = useCallback((sport: SportId) => {
    setDraft((d) => {
      const nextSelected = toggleOnboardingEventSelection(d.selectedSports ?? [], sport);
      return {
        ...d,
        selectedSports: nextSelected,
        sport: nextSelected.includes(sport) ? sport : (nextSelected[0] ?? sport),
      };
    });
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

  function selectRhythm(rhythm: OnboardingRhythmId) {
    void playCue("selection");
    setDraft((d) => ({ ...d, rhythm }));
  }

  function updatePortrait(field: keyof Portrait, value: number) {
    void playCue("selection");
    setError(null);
    const nextPortrait: Portrait = { ...activePortrait, [field]: value };
    setDraft((d) => ({ ...d, portrait: nextPortrait, lookId: undefined }));
    setPendingPortraitExport((prev) => ({ key: (prev?.key ?? 0) + 1, portrait: nextPortrait }));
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
      setPendingPortraitExport(null);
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

  return (
    <View style={{ flex: 1, backgroundColor: colors.paper, overflow: "hidden" }}>
      {pendingPortraitExport && (
        <PortraitExport
          key={pendingPortraitExport.key}
          svg={portraitSvg(pendingPortraitExport.portrait)}
          onResult={(url) => {
            if (isGuestPhoto(url)) {
              setDraft((d) => ({ ...d, photo: url }));
              setCardDraft((d) => ({ ...d, photo: url }));
            }
            setPendingPortraitExport(null);
          }}
        />
      )}

      {step === "account" && <SignInTrackBackdrop active />}

      <View
        pointerEvents={step === "overtake" ? "auto" : "none"}
        accessibilityElementsHidden={step !== "overtake"}
        importantForAccessibility={step === "overtake" ? "auto" : "no-hide-descendants"}
        style={{ position: "absolute", inset: 0, opacity: step === "overtake" ? 1 : 0 }}
      >
        <OnboardingOvertake
          key="onboarding-overtake-3d"
          active={step === "overtake"}
          interactiveHold
          initialCompleted={overtookAlex}
          sport={replaySport}
          name={draft.name.trim() || "You"}
          photo={draft.photo ?? existingPhoto ?? onboardingPortrait(draft)}
          onOvertakeCountChange={handleOvertakeCountChange}
          onBack={() => setStep("look")}
          onComplete={() => void next()}
        />
      </View>

      <SafeAreaView pointerEvents="box-none" style={{ flex: 1 }} edges={step === "sport" ? [] : ["top", "bottom"]}>
        {step !== "sport" && <OnboardingProgress index={index} count={steps.length} />}
        {step === "sport" ? (
          <OnboardingGlobeStage
            stage={globeStage}
            selectedSport={selectedSport}
            selectedSports={selectedSports}
            showSignIn={!user || preview}
            onStageChange={setGlobeStage}
            onSelectSport={selectSport}
            onToggleSport={toggleSport}
            onContinue={() => void next()}
            onSignIn={() => void signInExisting()}
          />
        ) : (
        <OnboardingCanvas height={ONBOARDING_CANVAS.height} pointerEvents={step === "overtake" ? "none" : "box-none"} scrollable={false}>
          {(scale) => {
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

                {step !== "overtake" && step !== "look" && (
                  <View pointerEvents="none" style={{ ...box(8, 56), flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <AppText role="display" accessibilityRole="header" maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit>
                        {ONBOARDING_TITLES[step]}
                      </AppText>
                      <AppText role="caption" secondary numberOfLines={2} maxFontSizeMultiplier={1.2}>
                        {step === "rhythm"
                          ? ONBOARDING_RHYTHM_SUBTITLE
                          : onboardingAccountSubtitle(accountRecap.count)}
                      </AppText>
                    </View>
                  </View>
                )}

                {step === "overtake" && (
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      top: 10 * scale,
                      left: 16 * scale,
                      backgroundColor: colors.card,
                      borderWidth: 1,
                      borderColor: colors.line,
                      borderRadius: 999,
                      paddingHorizontal: 12 * scale,
                      paddingVertical: 6 * scale,
                    }}
                  >
                    <AppText role="nav" secondary>
                      {`SAMPLE RACE · ${onboardingSampleWorkoutCopy(selectedSport).activity.toUpperCase()}`}
                    </AppText>
                  </View>
                )}

                {step === "rhythm" && (
                  <View style={{ ...box(298, 276), gap: 7 * scale }}>
                    {ONBOARDING_RHYTHMS.map((item) => {
                      const selected = selectedRhythm === item.id;
                      return (
                        <Pressable
                          key={item.id}
                          accessibilityRole="button"
                          accessibilityLabel={`${item.label}, ${item.sub}`}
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
                                  <AppText role="nav" style={{ color: colors.ink }}>Recommended</AppText>
                                </View>
                              )}
                            </View>
                            <AppText role="caption" secondary numberOfLines={1}>{item.sub}</AppText>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                {step === "look" && (
                  <View style={{ ...box(222, 350), gap: 8 * scale }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={draft.photo ? "Change uploaded photo" : "Upload profile photo (optional)"}
                      disabled={photoBusy}
                      onPress={() => void choosePhoto()}
                      style={{
                        height: 36 * scale,
                        borderRadius: SHELL_RADIUS.pill,
                        backgroundColor: colors.card,
                        borderWidth: 1,
                        borderColor: colors.line,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                      }}
                    >
                      <AppIcon name="edit" size={15} color={colors.ink} />
                      <AppText role="caption">
                        {photoBusy ? "Reading photo…" : draft.photo && !draft.portrait ? "Change uploaded photo" : "Upload profile photo (optional)"}
                      </AppText>
                    </Pressable>

                    {portraitGroups.map(({ field, label, options }) => (
                      <View key={field} style={{ gap: 4 * scale }}>
                        <AppText role="nav" secondary>{label}</AppText>
                        <View style={{ flexDirection: "row", gap: 6 * scale, alignItems: "center", justifyContent: "space-between" }}>
                          {options.map((name, i) => {
                            const swatch = portraitSwatch(field, i);
                            const selected = activePortrait[field] === i;
                            if (field === "activity") {
                              return (
                                <Pressable
                                  key={name}
                                  accessibilityRole="button"
                                  accessibilityLabel={name}
                                  accessibilityState={{ selected }}
                                  onPress={() => updatePortrait("activity", i)}
                                  style={{
                                    borderWidth: 2,
                                    borderRadius: 999,
                                    padding: 2,
                                    borderColor: selected ? colors.actionPrimary : "transparent",
                                  }}
                                >
                                  <PortraitThumb portrait={{ ...activePortrait, activity: i }} gradientId={`look-style-${i}`} size={40 * scale} />
                                </Pressable>
                              );
                            }
                            if (swatch) {
                              const swatchPx = Math.round(28 * scale);
                              return (
                                <Pressable
                                  key={name}
                                  accessibilityRole="button"
                                  accessibilityLabel={name}
                                  accessibilityState={{ selected }}
                                  onPress={() => updatePortrait(field, i)}
                                  style={{
                                    borderWidth: 2,
                                    borderRadius: 999,
                                    padding: 2,
                                    borderColor: selected ? colors.ink : "transparent",
                                  }}
                                >
                                  <Svg width={swatchPx} height={swatchPx} viewBox="0 0 32 32">
                                    <Defs>
                                      <SvgLinearGradient id={`sw-${field}-${i}`} x1="75%" y1="0%" x2="22%" y2="100%">
                                        <Stop offset="0" stopColor={swatch[0]} />
                                        <Stop offset="1" stopColor={swatch[1] ?? swatch[0]} />
                                      </SvgLinearGradient>
                                    </Defs>
                                    <Circle cx={16} cy={16} r={16} fill={`url(#sw-${field}-${i})`} />
                                  </Svg>
                                </Pressable>
                              );
                            }
                            return (
                              <Pressable
                                key={name}
                                accessibilityRole="button"
                                accessibilityLabel={name}
                                accessibilityState={{ selected }}
                                onPress={() => updatePortrait(field, i)}
                                style={{
                                  flex: 1,
                                  height: 36 * scale,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  borderRadius: 999,
                                  backgroundColor: selected ? colors.ink : colors.card,
                                  borderColor: selected ? colors.ink : colors.line,
                                  borderWidth: 1,
                                }}
                              >
                                <AppText role="label" style={{ color: selected ? colors.paper : colors.ink }}>
                                  {i === 0 ? "♂" : "♀"} {name}
                                </AppText>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {step === "account" && (
                  <>
                    <View
                      style={{
                        position: "absolute",
                        left: 16 * scale,
                        right: 16 * scale,
                        top: 74 * scale,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10 * scale,
                      }}
                    >
                      <View pointerEvents="none" style={{ width: 142 * scale, height: 191 * scale }} />
                      <View
                        accessibilityLabel="Selected events"
                        style={{
                          flex: 1,
                          borderRadius: 18,
                          borderWidth: 1,
                          borderColor: colors.actionHighlight,
                          backgroundColor: colors.card,
                          overflow: "hidden",
                        }}
                      >
                        <View
                          style={{
                            backgroundColor: colors.actionPrimary,
                            paddingHorizontal: 11 * scale,
                            paddingVertical: 7 * scale,
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 6,
                          }}
                        >
                          <AppText role="nav" style={{ color: colors.textOnAction }} numberOfLines={1}>
                            {accountRecap.count === 1 ? "1 EVENT" : `${accountRecap.count} EVENTS`}
                          </AppText>
                          <AppText role="nav" style={{ color: colors.textOnAction }} numberOfLines={1}>
                            {accountRecap.windowLabel}
                          </AppText>
                        </View>
                        <View
                          style={{
                            flexDirection: "row",
                            flexWrap: "wrap",
                            alignItems: "flex-start",
                            justifyContent: "space-around",
                            gap: 8 * scale,
                            paddingHorizontal: 10 * scale,
                            paddingVertical: 12 * scale,
                          }}
                        >
                          {accountRecap.events.map((item) => (
                            <View key={item.sport} style={{ alignItems: "center", gap: 4 * scale, minWidth: 54 * scale }}>
                              <View
                                style={{
                                  width: 34 * scale,
                                  height: 34 * scale,
                                  borderRadius: 999,
                                  backgroundColor: colors.actionTint,
                                  borderWidth: 1,
                                  borderColor: colors.actionHighlight,
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                <AppIcon name={item.sport} size={18} color={colors.ink} />
                              </View>
                              <AppText role="label" numberOfLines={1} style={{ textAlign: "center" }}>
                                {item.city}
                              </AppText>
                              <AppText role="nav" secondary numberOfLines={1} style={{ textAlign: "center" }}>
                                {item.sportName}
                              </AppText>
                            </View>
                          ))}
                        </View>
                      </View>
                    </View>
                    <View style={box(296, 336)}>
                    <AuthEntryForm
                      scale={scale}
                      socialEnabled={socialEnabled}
                      emailExpanded={emailExpanded}
                      email={email}
                      password={password}
                      busy={busy}
                      fieldsEditable={!confirmation}
                      submitLabel={busy ? "Creating…" : "Continue"}
                      submitDisabled={confirmation || !email.trim() || password.length < 6}
                      error={error}
                      notice={confirmation ? "Check your email to confirm your account and continue setup." : null}
                      passwordAutoComplete="new-password"
                      emailBackControl={back}
                      socialFooter={
                        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                          {back}
                          <View style={{ flex: 1 }}>
                            {error ? (
                              <AppText role="caption" accessibilityRole="alert" numberOfLines={2} adjustsFontSizeToFit style={{ color: colors.statusError }}>
                                {error}
                              </AppText>
                            ) : null}
                          </View>
                        </View>
                      }
                      onChangeEmail={setEmail}
                      onChangePassword={setPassword}
                      onApple={() => void createSocialAccount("apple")}
                      onGoogle={() => void createSocialAccount("google")}
                      onExpandEmail={() => {
                        setError(null);
                        setEmailExpanded(true);
                      }}
                      onSubmitEmail={() => void createAccount()}
                    />
                    </View>
                  </>
                )}

                {step !== "overtake" && step !== "account" && (
                  <View style={box(584, 52)}>
                    {actions("Continue", () => void next(), photoBusy)}
                  </View>
                )}
              </>
            );
          }}
        </OnboardingCanvas>
        )}
      </SafeAreaView>
    </View>
  );
}
