"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  EMPTY_GUEST_INTRO,
  GUEST_INTRO_DRAFT_KEY,
  GUEST_OAUTH_SIGNUP_PENDING,
  GUEST_SIGNUP_PENDING_KEY,
  ONBOARDING_LOOK_PRESETS,
  ONBOARDING_RHYTHMS,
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
  portraitSvg,
  sportById,
  type GuestIntroDraft,
  type OnboardingLookPreset,
  type OnboardingRhythmId,
  type OnboardingStep,
  type SportId,
} from "@fitness-battle/shared";
import { useAuth } from "@/components/auth-context";
import { SocialAuthButtons } from "@/components/social-auth-buttons";
import { useCompete } from "@/components/compete-context";
import { OnboardingAthlete } from "@/features/club/onboarding-athlete";
import { uploadWebProfileAvatar } from "@/lib/profile/avatar-upload";
import { OnboardingOvertake } from "@/features/club/onboarding-overtake";
import { SportingWorld } from "@/features/arena/sporting-world";
import { resolveSafePostLoginPath } from "@/lib/auth/login-redirect";
import { readGuestIntroDraft } from "@/lib/guest-intro";
import { BackButton } from "@/ui/back-button";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import "@/features/club/onboarding.css";

function Welcome({ preview }: { preview: boolean }) {
  const { user, loading, offlineMode, signIn, signUp, signInWithGoogle, signInWithApple } = useAuth();
  const { state } = useCompete();
  const router = useRouter();
  const nextPath = useSearchParams().get("next");
  const nextQuery = nextPath ? `next=${encodeURIComponent(resolveSafePostLoginPath(nextPath))}` : "";
  const setupHref = `/app/onboarding${nextQuery ? `?${nextQuery}` : ""}`;
  const socialEnabled = offlineMode === false && !preview;
  const top = useRef<HTMLElement>(null);
  const accountId = preview ? undefined : user?.id;
  const waitingForProfile = !preview && (loading || Boolean(user && !state));
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<OnboardingStep>("sport");
  const [draft, setDraft] = useState<GuestIntroDraft>(EMPTY_GUEST_INTRO);
  const [cardDraft, setCardDraft] = useState<GuestIntroDraft>(EMPTY_GUEST_INTRO);
  const [globeFocusRequest, setGlobeFocusRequest] = useState(0);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailExpanded, setEmailExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [onboardingCourseRevision, setOnboardingCourseRevision] = useState(0);

  const authenticatedIntro = Boolean(user) && !preview;
  const steps: readonly OnboardingStep[] = authenticatedIntro ? ONBOARDING_STEPS.filter((s) => s !== "account") : ONBOARDING_STEPS;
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
    const timer = setTimeout(() => setCardDraft(draft), 100);
    return () => clearTimeout(timer);
  }, [draft]);

  useEffect(() => {
    if (waitingForProfile) return;
    let saved = preview ? null : readGuestIntroDraft();
    if (user && !preview && state) {
      let pending: string | null = null;
      try { pending = localStorage.getItem(GUEST_SIGNUP_PENDING_KEY); } catch {}
      saved = guestIntroForAccount(saved, pending, user.email) ?? {
        ...EMPTY_GUEST_INTRO,
        sport: state.primary,
        name: user.displayName || state.name,
        city: state.city || "",
        countryCode: state.countryCode || "",
      };
    }
    setDraft(saved ?? EMPTY_GUEST_INTRO);
    setCardDraft(saved ?? EMPTY_GUEST_INTRO);
    setReady(true);
  }, [preview, accountId, waitingForProfile]);

  useEffect(() => {
    if (!ready || preview || loading || state?.onboardingCompleted) return;
    const timer = setTimeout(() => {
      try { localStorage.setItem(GUEST_INTRO_DRAFT_KEY, JSON.stringify(draft)); } catch {}
    }, 500);
    return () => clearTimeout(timer);
  }, [ready, draft, preview, loading, state?.onboardingCompleted]);

  useEffect(() => { top.current?.scrollIntoView({ block: "start" }); }, [step]);

  useEffect(() => {
    if (!ready || !selectedSport || !sportById(selectedSport).gps) return;
    void fetch("/api/routes/onboarding-course", { cache: "force-cache" })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((body) => import("@fitness-battle/shared").then(({ prefetchOnboardingCourse }) => prefetchOnboardingCourse(async () => body)))
      .then((course) => { if (course) setOnboardingCourseRevision((value) => value + 1); })
      .catch(() => undefined);
  }, [ready, selectedSport]);

  const handleOvertakeCountChange = useCallback((count: number) => {
    if (count > 0) {
      setDraft((prev) => (prev.overtookAlex ? prev : { ...prev, overtookAlex: true }));
    }
  }, []);

  if (!ready || (!preview && (loading || (user && !state)))) return <AppParagraph>Loading…</AppParagraph>;

  const index = steps.indexOf(step);

  function saveCompletedIntro(pendingEmail: string) {
    const completed = {
      ...draft,
      photo: draft.photo ?? (existingPhoto ? undefined : onboardingPortrait(draft)),
      introCompleted: true,
    };
    setDraft(completed);
    localStorage.setItem(GUEST_INTRO_DRAFT_KEY, JSON.stringify(completed));
    localStorage.setItem(GUEST_SIGNUP_PENDING_KEY, pendingEmail.trim().toLowerCase());
  }

  async function next() {
    setError(null);
    setCardDraft(draft);
    if (step === "overtake" && authenticatedIntro && user) {
      try {
        saveCompletedIntro(user.email);
        router.replace(setupHref);
      } catch {
        setError("Could not save setup on this device. Please try again.");
      }
      return;
    }
    const nextStep = steps[index + 1];
    if (nextStep) setStep(nextStep);
  }

  function selectSport(sport: SportId) {
    setDraft((d) => ({ ...d, sport }));
    setGlobeFocusRequest((n) => n + 1);
  }

  async function selectLookPreset(preset: OnboardingLookPreset) {
    setPhotoBusy(true);
    setError(null);
    setDraft((d) => ({ ...d, lookId: preset.id }));
    try {
      const file = new File([portraitSvg(preset.portrait)], "portrait.svg", { type: "image/svg+xml" });
      const photo = await uploadWebProfileAvatar({ file });
      if (isGuestPhoto(photo)) {
        setDraft((d) => ({ ...d, lookId: preset.id, photo }));
        setCardDraft((d) => ({ ...d, lookId: preset.id, photo }));
      }
    } catch {
      // Keep default portrait fallback if rasterization fails in tests or headless mode.
    } finally {
      setPhotoBusy(false);
    }
  }

  async function choosePhoto(file: File) {
    setPhotoBusy(true);
    setError(null);
    try {
      const photo = await uploadWebProfileAvatar({ file });
      if (!isGuestPhoto(photo)) throw new Error("Choose a smaller photo.");
      setDraft((d) => ({ ...d, photo, lookId: undefined }));
      setCardDraft((d) => ({ ...d, photo, lookId: undefined }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function createAccount(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (preview) {
      router.push(`/app/onboarding?preview=1&sport=${selectedSport}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const normalized = email.trim().toLowerCase();
      saveCompletedIntro(normalized);
      const displayName = draft.name.trim() || normalized.split("@")[0] || "Athlete";
      const result = await signUp({ email: normalized, password, displayName });
      if (result.error) {
        localStorage.removeItem(GUEST_SIGNUP_PENDING_KEY);
        if (/already\s*(?:registered|exists)/i.test(result.error)) {
          const existing = await signIn(normalized, password);
          if (existing.error) {
            setError(existing.error);
            return;
          }
          setPassword("");
          router.replace(setupHref);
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
      router.replace(setupHref);
    } catch (err) {
      try { localStorage.removeItem(GUEST_SIGNUP_PENDING_KEY); } catch {}
      setError(err instanceof Error ? err.message : "Could not create your account.");
    } finally {
      setBusy(false);
    }
  }

  async function createSocialAccount(provider: "google" | "apple") {
    if (busy) return;
    if (preview) {
      router.push(`/app/onboarding?preview=1&sport=${selectedSport}`);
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
      localStorage.setItem(GUEST_INTRO_DRAFT_KEY, JSON.stringify(completed));
      localStorage.setItem(GUEST_SIGNUP_PENDING_KEY, GUEST_OAUTH_SIGNUP_PENDING);
      const action = provider === "google" ? signInWithGoogle : signInWithApple;
      const result = await action({ next: nextPath, from: "signup" });
      if (result.error) {
        try { localStorage.removeItem(GUEST_SIGNUP_PENDING_KEY); } catch {}
        setError(result.error);
        setBusy(false);
      }
    } catch (err) {
      try { localStorage.removeItem(GUEST_SIGNUP_PENDING_KEY); } catch {}
      setError(err instanceof Error ? err.message : "Could not create your account.");
      setBusy(false);
    }
  }

  const back = index > 0 ? (
    <BackButton
      disabled={busy || photoBusy}
      onClick={() => {
        if (step === "account" && socialEnabled && emailExpanded) {
          setError(null);
          setEmailExpanded(false);
          return;
        }
        setStep(steps[index - 1]!);
      }}
    />
  ) : null;

  return (
    <section ref={top} className="onboarding fb-stack">
      <div className="onboarding-progress" role="img" aria-label={`Step ${index + 1} of ${steps.length}`}>
        {steps.map((s, i) => <span key={s} data-complete={i <= index} />)}
      </div>

      <OnboardingAthlete model={card} step={step} root={top} />

      <div className="onboarding-heading" data-compact={step === "overtake"}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <AppHeading level={1} role="display">
            {step === "overtake" && overtookAlex ? "Overtake complete!" : ONBOARDING_TITLES[step]}
          </AppHeading>
          <AppParagraph typographyRole="caption" style={{ color: "var(--muted)", marginTop: 4 }}>
            {step === "sport"
              ? "Pick your sport to join this week's live city wave."
              : step === "rhythm"
                ? "Sets your starting Effort Score before syncing a watch."
                : step === "look"
                  ? "You'll see yourself on your card and live overtakes."
                  : step === "overtake"
                    ? overtookAlex
                      ? "You surged past Alex into #1 and earned +45 Effort."
                      : "Race your level. Hold below to surge past Alex and make the next overtake yours."
                    : `Save your card and lock your spot in ${circuit.shortLabel}'s wave.`}
          </AppParagraph>
        </div>
        {step === "sport" && (
          <span className="onboarding-live-pill">
            <span className="onboarding-live-dot" aria-hidden="true" />
            WK {weekNumber}
          </span>
        )}
        {step === "overtake" && <div data-card-slot className="onboarding-card-slot-small" />}
      </div>

      {step === "sport" && (
        <>
          <SportingWorld
            model={worldModel}
            selectedPinId={worldModel.defaultSelectedId}
            focusRequest={globeFocusRequest}
            embeddedHeight={220}
            onSelectPin={(pin) => {
              if (SPORTS.some((s) => s.id === pin.sport)) selectSport(pin.sport as SportId);
            }}
          />
          <div className="onboarding-globe-meta">
            <span>
              <strong style={{ color: "var(--app-action-primary)" }}>{circuit.sportName}</strong> · <strong>{circuit.location}</strong>
            </span>
            <AppText role="caption" secondary>{circuit.timeLeftLabel}</AppText>
          </div>
          <div className="onboarding-sports">
            {SPORTS.map((sport) => {
              const selected = selectedSport === sport.id;
              const tileCircuit = onboardingWorldCircuitForSport(sport.id);
              return (
                <button
                  type="button"
                  key={sport.id}
                  className="onboarding-sport"
                  style={{ background: sportTiles[sport.id].background }}
                  aria-pressed={selected}
                  onClick={() => selectSport(sport.id)}
                >
                  {selected && <span className="onboarding-sport-check" aria-hidden="true">✓</span>}
                  <span aria-hidden className="onboarding-sport-emoji" data-mirror={sportTiles[sport.id].mirror ? "true" : undefined}>
                    {sportTiles[sport.id].emoji}
                  </span>
                  <span className="onboarding-sport-label">{sport.name}</span>
                  <span className="onboarding-sport-loc">{tileCircuit.shortLabel}</span>
                </button>
              );
            })}
          </div>
          <button type="button" className="fb-btn" onClick={() => void next()}>
            {`Join ${circuit.shortLabel} ${circuit.sportName} Wave`}
          </button>
        </>
      )}

      {step === "rhythm" && (
        <>
          <div data-card-slot className="onboarding-card-slot-rhythm" />
          <div className="onboarding-rhythm-list">
            {ONBOARDING_RHYTHMS.map((item) => {
              const selected = selectedRhythm === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="onboarding-rhythm-card"
                  aria-pressed={selected}
                  onClick={() => setDraft((d) => ({ ...d, rhythm: item.id }))}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {item.label}
                      {item.recommended && <span className="onboarding-rhythm-rec">Recommended</span>}
                    </div>
                    <AppText role="caption" secondary>{item.sub}</AppText>
                  </div>
                  <span className="onboarding-rhythm-score">{item.score.toLocaleString("en-US")}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {step === "look" && (
        <>
          <div data-card-slot className="onboarding-card-slot-large" />
          <label className="onboarding-photo fb-btn fb-btn-secondary">
            {photoBusy ? "Reading photo…" : draft.photo && !draft.lookId ? "Change uploaded photo" : "Upload profile photo (optional)"}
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
          <div className="onboarding-look-label">OR PICK AN ATHLETE LOOK</div>
          <div className="onboarding-look-presets">
            {ONBOARDING_LOOK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="onboarding-look-btn"
                aria-label={`${preset.label} look`}
                aria-pressed={draft.lookId === preset.id}
                disabled={photoBusy}
                onClick={() => void selectLookPreset(preset)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" src={`data:image/svg+xml,${encodeURIComponent(portraitSvg(preset.portrait))}`} />
              </button>
            ))}
          </div>
        </>
      )}

      {step === "overtake" && (
        <OnboardingOvertake
          key={onboardingCourseRevision}
          sport={selectedSport}
          name={draft.name.trim() || "You"}
          photo={draft.photo ?? existingPhoto ?? onboardingPortrait(draft)}
          interactiveHold
          initialCompleted={overtookAlex}
          onOvertakeCountChange={handleOvertakeCountChange}
          onComplete={() => void next()}
          onBack={() => setStep("look")}
        />
      )}

      {step === "account" && (
        <>
          <div data-card-slot className="onboarding-card-slot-save" />
          {socialEnabled && !emailExpanded ? (
            <>
              <SocialAuthButtons
                busy={busy}
                onApple={() => void createSocialAccount("apple")}
                onGoogle={() => void createSocialAccount("google")}
                onEmail={() => { setError(null); setEmailExpanded(true); }}
              />
              <div className="onboarding-actions">{back}</div>
            </>
          ) : (
            <form className="onboarding-account" onSubmit={createAccount}>
              <label className="fb-field">
                Email
                <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={confirmation} />
              </label>
              <label className="fb-field">
                Password
                <input type="password" autoComplete="new-password" minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} disabled={confirmation} />
              </label>
              {confirmation && <AppParagraph role="status">Check your email to confirm your account and continue setup.</AppParagraph>}
              <div className="onboarding-actions">
                {back}
                <button className="fb-btn" type="submit" disabled={busy || confirmation || !email.trim() || password.length < 6}>
                  {busy ? "Creating…" : "Continue"}
                </button>
              </div>
            </form>
          )}
          <AppParagraph typographyRole="caption">
            By continuing, you agree to our <Link href="/terms">Terms of Service</Link> and <Link href="/privacy">Privacy Policy</Link>.
          </AppParagraph>
        </>
      )}

      {error && <AppParagraph role="alert">{error}</AppParagraph>}

      {step !== "sport" && step !== "account" && step !== "overtake" && (
        <div className="onboarding-actions">
          {back}
          <button className="fb-btn" type="button" disabled={photoBusy} onClick={() => void next()}>
            Continue
          </button>
        </div>
      )}

      {step === "sport" && !authenticatedIntro && (
        <Link className="fb-btn-ghost" prefetch href={`/login?from=onboarding${preview ? "&preview=1" : ""}${nextQuery ? `&${nextQuery}` : ""}`}>
          I already have an account
        </Link>
      )}
    </section>
  );
}

function Entry() { return <Welcome preview={useSearchParams().get("preview") === "1"} />; }
export default function WelcomePage() { return <Suspense fallback={<AppParagraph>Loading…</AppParagraph>}><Entry /></Suspense>; }
