import { PortraitPicker } from "../src/features/portrait-picker";
import { OnboardingProgress } from "../src/ui/onboarding-progress";
import { MaterialPanel } from "../src/ui/material-panel";
import { OnboardingFeatureTour } from "../src/features/onboarding-feature-tour";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ONBOARDING_SPORT_TILES as sportTiles, ONBOARDING_SPORT_EMOJI_SCALE, EMPTY_GUEST_INTRO, ONBOARDING_STEPS, ONBOARDING_TITLES, isGuestPhoto, type OnboardingFeatureId,
  onboardingAthleteCard, onboardingPortrait, guestIntroForAccount, sportById, SPORTS, type OnboardingStep,
} from "@fitness-battle/shared";
import { prefetchOnboardingCourseFromApi } from "../src/lib/onboarding-course";
import { OnboardingCanvas, ONBOARDING_CANVAS } from "../src/ui/onboarding-canvas";
import { OnboardingAthlete } from "../src/features/onboarding-athlete";
import * as ImagePicker from "expo-image-picker";
import { OnboardingOvertake } from "../src/features/onboarding-overtake";
import { LegalLinks } from "../src/features/legal-links";
import { SocialAuthButtons } from "../src/features/social-auth-buttons";
import { IconButton } from "../src/ui/icon-button";
import { GUEST_INTRO_DRAFT_KEY, GUEST_OAUTH_SIGNUP_PENDING, GUEST_SIGNUP_PENDING_KEY, readGuestIntroDraft, type GuestIntroDraft } from "../src/lib/guest-intro";
import { useAuth } from "../src/lib/auth";
import { useCompeteStore } from "../src/lib/compete-store";
import { useThemeColors } from "../src/theme";
import { FocusButton, useFocusStyles } from "../src/ui/focus";
import { useBootLoading } from "../src/ui/boot-readiness";
import { AppText } from "../src/ui/section";


export default function Welcome() {
  const { user, loading, offlineMode, signIn: authSignIn, signUp, signInWithGoogle, signInWithApple } = useAuth();
  const { state } = useCompeteStore();
  const router = useRouter();
  const { preview: previewParam, invite } = useLocalSearchParams<{ preview?: string; invite?: string }>();
  const preview = previewParam === "1";
  const socialEnabled = offlineMode === false && !preview;
  const setupRoute = invite ? { pathname: "/onboarding" as const, params: { invite } } : "/onboarding";
  const colors = useThemeColors(), f = useFocusStyles();
  const accountId = preview ? undefined : user?.id;
  const waitingForProfile = !preview && (loading || Boolean(user && !state));
  const [ready, setReady] = useState(false), [step, setStep] = useState<OnboardingStep>("sport");
  useBootLoading(!preview && (loading || !ready));
  const [draft, setDraft] = useState<GuestIntroDraft>(EMPTY_GUEST_INTRO);
  const [feature, setFeature] = useState<OnboardingFeatureId>("growth");
  const [previewScore, setPreviewScore] = useState<number | null>(null);
  const [previewPasses, setPreviewPasses] = useState(0);
  const [overtakeVisit, setOvertakeVisit] = useState(0);
  const showScore = useCallback((score: number) => setPreviewScore(Math.round(score / 50) * 50), []);
  const [picking, setPicking] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cardDraft, setCardDraft] = useState<GuestIntroDraft>(EMPTY_GUEST_INTRO);
  const [email, setEmail] = useState(""), [password, setPassword] = useState("");
  const [emailExpanded, setEmailExpanded] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState(false), [cardHeld, setCardHeld] = useState(false);
  const steps: readonly OnboardingStep[] = user && !preview ? ONBOARDING_STEPS.filter(s => s !== "account") : ONBOARDING_STEPS;
  const existingPhoto = !preview && user ? state?.avatarUrl : undefined;
  const baseCard = useMemo(() => onboardingAthleteCard({
    ...cardDraft,
    photo: cardDraft.photo ?? existingPhoto ?? undefined,
  }), [cardDraft, existingPhoto]);
  const card = useMemo(() => ({ ...baseCard, score: previewScore, overtakes: previewPasses }), [baseCard, previewScore, previewPasses]);
  useEffect(() => {
    if (cardHeld) return;
    const timer = setTimeout(() => setCardDraft(draft), 120);
    return () => clearTimeout(timer);
  }, [draft, cardHeld]);
  useEffect(() => {
    if (!ready || loading || preview || state?.onboardingCompleted) return;
    const timer = setTimeout(() => { void AsyncStorage.setItem(GUEST_INTRO_DRAFT_KEY, JSON.stringify(draft)).catch(() => {}); }, 600);
    return () => clearTimeout(timer);
  }, [ready, loading, draft, preview, state?.onboardingCompleted]);
  useEffect(() => {
    if (!ready || (!preview && state?.onboardingCompleted)) return;
    void prefetchOnboardingCourseFromApi();
  }, [ready, preview, state?.onboardingCompleted]);
  useEffect(() => {
    if (waitingForProfile) return;
    let alive = true;
    void Promise.all([readGuestIntroDraft(), AsyncStorage.getItem(GUEST_SIGNUP_PENDING_KEY)]).then(([saved, pending]) => {
      if (!alive) return;
      const initial = preview ? EMPTY_GUEST_INTRO : user && state ? guestIntroForAccount(saved, pending, user.email) ?? {
        sport: state.primary, name: user.displayName || state.name, city: state.city || "", countryCode: state.countryCode || "",
      } : saved ?? EMPTY_GUEST_INTRO;
      setDraft(initial); setCardDraft(initial); setReady(true);
    }).catch(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [preview, accountId, waitingForProfile]);
  if (!preview && user && state?.onboardingCompleted) return <Redirect href={invite ? { pathname: "/field", params: { invite } } : "/today"} />;
  if (loading || !ready) return <View style={{ flex: 1, backgroundColor: colors.paper }} />;
  const index = steps.indexOf(step);
  async function saveCompletedIntro(pendingEmail: string) {
    const completed = { ...draft, photo: draft.photo ?? (existingPhoto ? undefined : onboardingPortrait(draft)), introCompleted: true };
    setDraft(completed);
    await AsyncStorage.setItem(GUEST_INTRO_DRAFT_KEY, JSON.stringify(completed));
    await AsyncStorage.setItem(GUEST_SIGNUP_PENDING_KEY, pendingEmail.trim().toLowerCase());
  }
  async function next() {
    setError(null);
    setCardDraft(draft);
    if (step === "growth") {
      if (user && !preview) {
        try { await saveCompletedIntro(user.email); router.replace(setupRoute); }
        catch { setError("Could not save setup on this device. Please try again."); }
        return;
      }
    }
    setStep(steps[index + 1]!);
  }
  async function createAccount() {
    if (busy) return;
    if (preview) { router.replace(`/onboarding?preview=1&sport=${draft.sport}`); return; }
    setBusy(true); setError(null);
    try {
      const normalized = email.trim().toLowerCase();
      await saveCompletedIntro(normalized);
      const result = await signUp({ email: normalized, password, displayName: draft.name.trim() });
      if (result.error) {
        await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
        if (/already\s*(?:registered|exists)/i.test(result.error)) {
          const existing = await authSignIn(normalized, password);
          if (existing.error) { setError(existing.error); return; }
          setPassword("");
          router.replace(setupRoute);
          return;
        }
        setError(result.error);
        return;
      }
      setPassword("");
      if (result.needsEmailConfirm) { setConfirmation(true); return; }
      router.replace(setupRoute);
    } catch (err) {
      void AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY).catch(() => {});
      setError(err instanceof Error ? err.message : "Could not create your account.");
    } finally { setBusy(false); }
  }
  async function createSocialAccount(provider: "google" | "apple") {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const completed = { ...draft, photo: draft.photo ?? (existingPhoto ? undefined : onboardingPortrait(draft)), introCompleted: true };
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
    } finally { setBusy(false); }
  }
  async function choosePhoto() {
    setPhotoBusy(true); setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: .5, base64: true });
      if (result.canceled) return;
      const photo = `data:image/jpeg;base64,${result.assets[0]?.base64 ?? ""}`;
      if (!isGuestPhoto(photo)) throw new Error("Choose a smaller photo.");
      setDraft(d => ({ ...d, photo })); setCardDraft(d => ({ ...d, photo }));
    } catch (err) { setError(err instanceof Error ? err.message : "Could not read that photo."); }
    finally { setPhotoBusy(false); }
  }
  async function signIn() {
    if (!preview) await AsyncStorage.removeItem(GUEST_SIGNUP_PENDING_KEY).catch(() => {});
    router.push({ pathname: "/athlete", params: { from: "onboarding", invite } });
  }
  const back = index > 0 ? <IconButton icon="back" label="Back" disabled={busy || photoBusy} onPress={() => {
    if (step === "account" && socialEnabled && emailExpanded) {
      setError(null);
      setEmailExpanded(false);
      return;
    }
    setStep(steps[index - 1]!);
  }} /> : null;
  const actions = (label: string, onPress: () => void, disabled = false) => <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
    {back}<View style={{ flex: 1 }}><FocusButton fit label={label} disabled={disabled} onPress={onPress} /></View>
  </View>;
  const warmingBeforeSelection = step === "sport" && !user;
  const replaySport = warmingBeforeSelection ? "running" : draft.sport;
  const geographicReplay = replaySport && sportById(replaySport).gps;
  return <View style={{ flex: 1, backgroundColor: colors.paper, overflow: "hidden" }}>
    {(step === "overtake" || (geographicReplay && (warmingBeforeSelection || step === "athlete"))) && <View
      pointerEvents={step === "overtake" ? "auto" : "none"}
      accessibilityElementsHidden={step !== "overtake"}
      importantForAccessibility={step === "overtake" ? "auto" : "no-hide-descendants"}
      style={{ position: "absolute", inset: 0, opacity: step === "overtake" ? 1 : 0 }}
    >
      <OnboardingOvertake key={`${geographicReplay ? "gps" : replaySport}:${overtakeVisit}`} active={step === "overtake"} sport={replaySport} name={draft.name} photo={draft.photo ?? existingPhoto ?? onboardingPortrait(draft)} onOvertakeCountChange={setPreviewPasses}
        onBack={() => { setOvertakeVisit(value => value + 1); setStep("athlete"); }} onComplete={() => void next()} />
    </View>}
    <SafeAreaView pointerEvents="box-none" style={{ flex: 1 }} edges={["top", "bottom"]}>
        <OnboardingProgress index={index} count={steps.length} />
        <OnboardingCanvas height={ONBOARDING_CANVAS.height} pointerEvents={step === "overtake" ? "none" : "box-none"}>{scale => {
          const field = { ...f.input, minHeight: 0, height: 46 * scale, paddingVertical: 8 * scale };
          const box = (top: number, height: number) => ({ position: "absolute" as const, left: 16 * scale, right: 16 * scale, top: top * scale, height: height * scale });
          return <>
          <OnboardingAthlete layoutScale={scale} model={card} step={step} onInteractionChange={setCardHeld} />
          {step !== "growth" && step !== "overtake" && <View pointerEvents="none" style={{ ...box(8, 48) }}>
            <AppText role="display" accessibilityRole="header" style={{ flex: 1 }} maxFontSizeMultiplier={1.2} numberOfLines={2} adjustsFontSizeToFit>{step === "athlete" ? `Welcome ${draft.name.trim() || "athlete"}!` : ONBOARDING_TITLES[step]}</AppText>
          </View>}
          {step === "overtake" && <View pointerEvents="none" style={{ position: "absolute", top: 8 * scale, left: 16 * scale, right: 122 * scale, borderRadius: 18, overflow: "hidden" }}>
            <MaterialPanel style={{ position: "absolute", inset: 0 }} />
            <View style={{ padding: 10, gap: 4 }}>
              <AppText role="heading" maxFontSizeMultiplier={1.2}>Make training fun.</AppText>
              <AppText role="caption" maxFontSizeMultiplier={1.2}>Race your level. Chase a friendly rival and make the next overtake yours.</AppText>
            </View>
          </View>}
          {step === "sport" && <>
            <View style={box(64, 48)}><AppText secondary style={{ flex: 1 }} numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>Choose your sport. You can add more later.</AppText></View>
            <View style={box(126, 380)}>
              {SPORTS.map((sport, index) => <Pressable key={sport.id} accessibilityRole="button" accessibilityLabel={sport.name}
                accessibilityState={{ selected: draft.sport === sport.id }} onPress={() => { setDraft(d => ({ ...d, sport: sport.id })); setStep("athlete"); }}
                style={{ width: 158 * scale, height: 182 * scale, alignItems: "center", justifyContent: "center", borderRadius: 26,
                  borderWidth: 2, borderColor: draft.sport === sport.id ? "#082637" : "transparent",
                  backgroundColor: sportTiles[sport.id].background,
                  position: "absolute", start: (index % 2) * 170 * scale, top: Math.floor(index / 2) * 194 * scale }}>
                {/* Reserve glyph overhang before mirroring; display tracking narrows the measured text box. */}
                <AppText
                  accessible={false}
                  allowFontScaling={false}
                  role="display"
                  style={{ textAlign: "center", includeFontPadding: false, paddingHorizontal: 4,
                    transform: sportTiles[sport.id].mirror
                      ? [{ scale: ONBOARDING_SPORT_EMOJI_SCALE * scale }, { scaleX: -1 }]
                      : [{ scale: ONBOARDING_SPORT_EMOJI_SCALE * scale }] }}
                >
                  {sportTiles[sport.id].emoji}
                </AppText>
                <AppText role="label" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={{ color: "#082637", position: "absolute", bottom: 8 * scale, left: 0, right: 0, textAlign: "center", paddingHorizontal: 16 * scale }}>{sport.name}</AppText>
                {draft.sport === sport.id && <View pointerEvents="none" style={{ position: "absolute", top: 10, right: 10, width: 25, height: 25, borderRadius: 13, backgroundColor: "#082637", alignItems: "center", justifyContent: "center" }}>
                  <AppText accessible={false} allowFontScaling={false} role="label" style={{ color: "#ffffff" }}>✓</AppText>
                </View>}
              </Pressable>)}
            </View>
            {(!user || preview) && <View style={box(520, 48)}><FocusButton fit secondary label="I already have an account" onPress={() => void signIn()} /></View>}
          </>}
          {step === "athlete" && <>
            <View style={box(438, 46)}><TextInput maxFontSizeMultiplier={1.2} accessibilityLabel="Athlete name" placeholder="Athlete name" value={draft.name} maxLength={80} style={field}
              onChangeText={name => setDraft(d => ({ ...d, name }))} onEndEditing={() => setCardDraft(draft)} /></View>
            <View style={{ ...box(492, 52), flexDirection: "row", gap: 8, alignItems: "center" }}>
              <View style={{ flex: 1 }}><FocusButton fit secondary label={photoBusy ? "Reading photo…" : "Upload photo"} disabled={photoBusy} onPress={() => void choosePhoto()} /></View>
              <View style={{ flex: 1 }}><FocusButton fit secondary label="Customize avatar" disabled={photoBusy} onPress={() => setPicking(true)} /></View>
              {picking && <PortraitPicker sport={draft.sport} onClose={() => setPicking(false)} onChoose={bytes => {
                const photo = `data:image/jpeg;base64,${bytes}`;
                setError(null);
                setDraft(d => ({ ...d, photo }));
                setCardDraft(d => ({ ...d, photo }));
              }} />}
              {draft.photo && <Pressable accessibilityRole="button" onPress={() => { setDraft(d => ({ ...d, photo: undefined })); setCardDraft(d => ({ ...d, photo: undefined })); }} style={{ minHeight: 44, justifyContent: "center" }}><AppText numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>Remove</AppText></Pressable>}
            </View>
          </>}
          {step === "growth" && <View style={{ ...box(12, 548) }}>
            <OnboardingFeatureTour layoutScale={scale} draft={draft} selected={feature} onSelect={setFeature} onScoreChange={showScore} />
          </View>}
          {step === "account" && (socialEnabled && !emailExpanded ? <>
            <View style={box(424, 156)}>
              <SocialAuthButtons
                scale={scale}
                busy={busy}
                onApple={() => void createSocialAccount("apple")}
                onGoogle={() => void createSocialAccount("google")}
                onEmail={() => { setError(null); setEmailExpanded(true); }}
              />
            </View>
            <View style={{ ...box(584, 52), flexDirection: "row", gap: 12, alignItems: "center" }}>
              {back}
              <View style={{ flex: 1, justifyContent: "center" }}>
                {error ? (
                  <AppText role="caption" accessibilityRole="alert" numberOfLines={2} adjustsFontSizeToFit>{error}</AppText>
                ) : (
                  <LegalLinks consent />
                )}
              </View>
            </View>
          </> : <>
            <View style={box(430, 46)}><TextInput maxFontSizeMultiplier={1.2} accessibilityLabel="Email" placeholder="Email" style={field} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" editable={!confirmation} /></View>
            <View style={box(488, 46)}><TextInput maxFontSizeMultiplier={1.2} accessibilityLabel="Password" placeholder="Password" style={field} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" editable={!confirmation} /></View>
            {!error && !confirmation && <View style={box(542, 32)}><LegalLinks consent /></View>}
          </>)}
          {(error || confirmation) && !(step === "account" && socialEnabled && !emailExpanded) && <View style={box(548, 36)}><AppText role="caption" accessibilityRole="alert" numberOfLines={2} adjustsFontSizeToFit>{error ?? "Check your email to confirm your account and continue setup."}</AppText></View>}
          {step !== "sport" && step !== "overtake" && !(step === "account" && socialEnabled && !emailExpanded) && <View style={box(584, 52)}>
            {step === "account" ? actions(busy ? "Creating…" : "Continue", () => void createAccount(), busy || confirmation || !email.trim() || password.length < 6)
              : actions("Continue", () => void next(), photoBusy || (step === "athlete" && !draft.name.trim()))}
          </View>}
          </>;
        }}</OnboardingCanvas>
    </SafeAreaView>
  </View>;
}
