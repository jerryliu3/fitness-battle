"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import {
  ONBOARDING_DISCOVERY_COPY,
  ONBOARDING_HORIZON_COPY,
  SPORTS,
  formatWeeklyCompetitionCompactRange,
  horizonGlobeFraming,
  onboardingHorizonWorldModel,
  onboardingWorldCircuitForSport,
  onboardingWorldModel,
  type OnboardingCatalogEvent,
  type SportId,
} from "@fitness-battle/shared";
import { SPLIT_REVEAL_ARROW, SPLIT_REVEAL_CUT_RING } from "@fitness-battle/shared/boot";
import { SportingWorld } from "@/features/arena/sporting-world";
import { trackWebEvent } from "@/lib/analytics";
import { useOnboardingCatalog } from "@/lib/use-onboarding-catalog";
import { BackButton } from "@/ui/back-button";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import { Sheet } from "@/ui/sheet";
import { SportActivityIcon } from "@/ui/sport-activity-icon";

export type GlobeStage = 0 | 1;

const TRANSITION = { duration: 0.56, ease: [0.22, 1, 0.36, 1] as const };
const CITY_ZOOM = 6.8;
const STAGE_HEIGHT = 680;

export function OnboardingGlobeStage({
  stage,
  selectedSport,
  selectedSports,
  loginHref,
  showSignIn,
  onStageChange,
  onSelectSport,
  onToggleSport,
  onContinue,
}: {
  stage: GlobeStage;
  selectedSport: SportId;
  selectedSports: readonly SportId[];
  loginHref: string;
  showSignIn: boolean;
  onStageChange: (next: GlobeStage) => void;
  onSelectSport: (sport: SportId) => void;
  onToggleSport: (sport: SportId) => void;
  onContinue: () => void;
}) {
  const reduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(520);
  const [focusRequest, setFocusRequest] = useState(0);
  const [cameraDurationMs, setCameraDurationMs] = useState(560);
  const [animationMode, setAnimationMode] = useState<"easeTo" | "flyTo">("easeTo");
  const [hasDraggedGlobe, setHasDraggedGlobe] = useState(false);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [rulesOpen, setRulesOpen] = useState(false);
  const dragLoggedRef = useRef(false);
  const carouselStepRef = useRef(0);

  const catalog = useOnboardingCatalog();
  const routePins = catalog.routePins;
  const realWorldModel = useMemo(
    () => onboardingWorldModel(selectedSport, undefined, selectedSports, routePins),
    [selectedSport, selectedSports, routePins],
  );
  const weekDateRange = useMemo(() => formatWeeklyCompetitionCompactRange(), []);
  const horizonWorldModel = useMemo(
    () => onboardingHorizonWorldModel(realWorldModel, routePins),
    [realWorldModel, routePins],
  );
  const [horizonPinId, setHorizonPinId] = useState(realWorldModel.defaultSelectedId);
  const activeHorizonPin = useMemo(
    () => horizonWorldModel.pins.find((pin) => pin.id === horizonPinId) ?? horizonWorldModel.pins[0],
    [horizonWorldModel, horizonPinId],
  );
  const circuit = useMemo(
    () => onboardingWorldCircuitForSport(selectedSport, undefined, routePins),
    [selectedSport, routePins],
  );
  const [creditSport, setCreditSport] = useState<SportId | null>(null);
  const catalogBySport = useMemo(
    () => new Map<SportId, OnboardingCatalogEvent>(catalog.events.map((event) => [event.sport, event])),
    [catalog.events],
  );
  const horizonFraming = useMemo(() => horizonGlobeFraming(stageWidth, STAGE_HEIGHT, 96), [stageWidth]);

  useEffect(() => {
    if (stage === 0) setCreditSport(null);
  }, [stage]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setStageWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (stage === 0) trackWebEvent("onboarding_screen_0_viewed", {});
    else trackWebEvent("onboarding_screen_1_viewed", {});
  }, [stage]);

  function enterWave() {
    const firstSport = SPORTS[0]!.id;
    onSelectSport(firstSport);
    scrollToSportIndex(0, false);
    trackWebEvent("onboarding_screen_0_cta_tapped", {
      displayed_city: circuit.shortLabel,
      sport: firstSport,
    });
    setAnimationMode("flyTo");
    setCameraDurationMs(1100);
    setFocusRequest((n) => n + 1);
    onStageChange(1);
  }

  function backToLanding() {
    setAnimationMode("flyTo");
    setCameraDurationMs(900);
    setFocusRequest((n) => n + 1);
    onStageChange(0);
  }

  function webCardSpan(el: HTMLDivElement): number {
    return el.clientWidth > 0 ? (el.clientWidth + 10) / 2 : 0;
  }

  function scrollToSportIndex(index: number, animated = true) {
    const clamped = Math.max(0, Math.min(SPORTS.length - 1, index));
    carouselStepRef.current = clamped;
    setCarouselIndex(clamped);
    const el = rowRef.current;
    const span = el ? webCardSpan(el) : 0;
    if (el && span > 0) {
      el.scrollTo({ left: clamped * span, behavior: animated && !reduced ? "smooth" : "auto" });
    }
  }

  function stepCarousel(delta: -1 | 1) {
    dismissPhotoCredit();
    const next = (carouselStepRef.current + delta + SPORTS.length) % SPORTS.length;
    scrollToSportIndex(next, true);
  }

  function dismissPhotoCredit() {
    setCreditSport(null);
  }

  function focusPin(sport: SportId) {
    dismissPhotoCredit();
    const nextCircuit = onboardingWorldCircuitForSport(sport, undefined, routePins);
    setHasDraggedGlobe(true);
    trackWebEvent("globe_pin_tapped", { city: nextCircuit.shortLabel, sport });
    setAnimationMode("flyTo");
    setCameraDurationMs(1400);
    onSelectSport(sport);
    setFocusRequest((n) => n + 1);
    const idx = SPORTS.findIndex((s) => s.id === sport);
    if (idx >= 0) scrollToSportIndex(idx, true);
  }

  function toggleCard(sport: SportId) {
    dismissPhotoCredit();
    const nextCircuit = onboardingWorldCircuitForSport(sport, undefined, routePins);
    const willSelect = !selectedSports.includes(sport);
    trackWebEvent("sport_card_selected", {
      city: nextCircuit.shortLabel,
      sport,
      selected: willSelect,
      selected_count: willSelect ? selectedSports.length + 1 : Math.max(0, selectedSports.length - 1),
    });
    setAnimationMode("flyTo");
    setCameraDurationMs(1400);
    onToggleSport(sport);
    setFocusRequest((n) => n + 1);
  }

  function handleFirstDrag() {
    dismissPhotoCredit();
    if (!dragLoggedRef.current) {
      dragLoggedRef.current = true;
      trackWebEvent("globe_manual_dragged", { screen: "onboarding_screen_1" });
    }
    if (!hasDraggedGlobe) setHasDraggedGlobe(true);
  }

  const transition = reduced ? { duration: 0 } : TRANSITION;

  return (
    <div ref={stageRef} className="onboarding-globe-stage">
      {/* 1. Single persistent full-container globe — NEVER unmounts or clips between Screen 0 and Screen 1 */}
      <div
        className="onboarding-globe-persistent"
        style={{
          pointerEvents: stage === 1 ? "auto" : "none",
        }}
      >
        <SportingWorld
          lightPins
          dark={false}
          model={stage === 0 ? horizonWorldModel : realWorldModel}
          selectedPinId={stage === 0 ? (activeHorizonPin?.id ?? realWorldModel.defaultSelectedId) : realWorldModel.defaultSelectedId}
          focusRequest={focusRequest}
          embeddedHeight={STAGE_HEIGHT}
          zoomOverride={stage === 1 ? CITY_ZOOM : horizonFraming.zoom}
          paddingTop={stage === 1 ? 64 : horizonFraming.paddingTop}
          paddingBottom={stage === 1 ? 288 : 0}
          cameraDurationMs={cameraDurationMs}
          animationMode={animationMode}
          interactive={stage === 1}
          autoSpin={stage === 0 && !reduced}
          onMapGestureBegin={handleFirstDrag}
          onSelectPin={(pin, source) => {
            if (source === "auto") {
              if (stage === 0) {
                setHorizonPinId(pin.id);
                return;
              }
              if (stage === 1) handleFirstDrag();
              return;
            }
            if (SPORTS.some((s) => s.id === pin.sport)) {
              focusPin(pin.sport as SportId);
            }
          }}
        />
      </div>

      {/* 2. Screen 0 Overlay — Ambient Live Global Arena */}
      <motion.div
        className="onboarding-stage-overlay"
        aria-hidden={stage !== 0}
        inert={stage !== 0}
        animate={{ opacity: stage === 0 ? 1 : 0, y: stage === 0 ? 0 : -16 }}
        transition={transition}
        style={{ pointerEvents: stage === 0 ? "auto" : "none" }}
      >
        <div className="onboarding-brand-bar">
          <span className="onboarding-brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="6 4 180 180">
              <path d={SPLIT_REVEAL_CUT_RING} fill="#111216" />
              <path d={SPLIT_REVEAL_ARROW} fill="#FFFFFF" />
            </svg>
          </span>
          <AppText role="label">OVERTAEK</AppText>
        </div>

        <div className="onboarding-landing-footer">
          <div className="onboarding-globe-veil" aria-hidden="true" />
          <div className="onboarding-ticker-pill">
            <span className="onboarding-live-dot" aria-hidden="true" />
            <AppText role="caption">
              {activeHorizonPin ? `${activeHorizonPin.shortLabel} · ${activeHorizonPin.sportName}` : `${circuit.shortLabel} · ${circuit.sportName}`}
            </AppText>
          </div>
          <div className="onboarding-landing-copy">
            <AppHeading level={1} role="display" style={{ whiteSpace: "pre-line" }}>{ONBOARDING_HORIZON_COPY.title}</AppHeading>
            <AppParagraph typographyRole="body">
              {ONBOARDING_HORIZON_COPY.subtitle}
            </AppParagraph>
          </div>
          <button type="button" className="fb-btn" onClick={enterWave}>
            {ONBOARDING_HORIZON_COPY.cta}
          </button>
          {showSignIn && (
            <Link className="fb-btn-ghost" prefetch href={loginHref}>
              {ONBOARDING_HORIZON_COPY.signIn}
            </Link>
          )}
        </div>
      </motion.div>

      {/* 3. Screen 1 Overlay — Interactive Sport Selector */}
      <motion.div
        className="onboarding-stage-overlay"
        aria-hidden={stage !== 1}
        inert={stage !== 1}
        animate={{ opacity: stage === 1 ? 1 : 0, y: stage === 1 ? 0 : 18 }}
        transition={transition}
        style={{ pointerEvents: "none" }}
      >
        <div className="onboarding-stage1-window">
          <motion.span
            className="onboarding-drag-hint"
            animate={{ opacity: hasDraggedGlobe ? 0 : 1 }}
            transition={{ duration: reduced ? 0 : 0.22 }}
          >
            <AppText role="nav" secondary>Drag globe or tap a pin</AppText>
          </motion.span>
        </div>

        <div className="onboarding-stage1-footer" style={{ pointerEvents: stage === 1 ? "auto" : "none" }}>
          <div className="onboarding-globe-veil" aria-hidden="true" />
          <div>
            <AppHeading level={1} role="display">{ONBOARDING_DISCOVERY_COPY.title}</AppHeading>
            <AppParagraph typographyRole="caption" style={{ color: "var(--muted)", marginTop: 2 }}>
              {ONBOARDING_DISCOVERY_COPY.subtitle}
            </AppParagraph>
          </div>

          <div
            ref={rowRef}
            className="onboarding-event-carousel"
            onScroll={(e) => {
              dismissPhotoCredit();
              const el = e.currentTarget;
              const span = webCardSpan(el);
              if (span <= 0) return;
              const nextIdx = Math.max(0, Math.min(SPORTS.length - 1, Math.round(el.scrollLeft / span)));
              carouselStepRef.current = nextIdx;
              setCarouselIndex((prev) => (prev === nextIdx ? prev : nextIdx));
            }}
          >
            {SPORTS.map((sport) => {
              const joined = selectedSports.includes(sport.id);
              const focused = selectedSport === sport.id;
              const tileCircuit = onboardingWorldCircuitForSport(sport.id, undefined, routePins);
              const tileEvent = catalogBySport.get(sport.id);
              const cityLabel = tileEvent?.city ?? tileCircuit.shortLabel;
              const photo = tileEvent?.photo ?? null;
              return (
                <button
                  type="button"
                  key={sport.id}
                  className="onboarding-event-card"
                  data-focused={focused}
                  data-photo={photo ? "true" : "false"}
                  style={photo?.color ? { backgroundColor: photo.color } : undefined}
                  aria-label={`${sport.name}, ${cityLabel}, ${weekDateRange}`}
                  aria-pressed={joined}
                  onClick={() => toggleCard(sport.id)}
                >
                  {photo && (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo.imageUrl} alt="" className="onboarding-event-card-photo" />
                      <span className="onboarding-event-card-scrim" aria-hidden="true" />
                    </>
                  )}
                  <div className="onboarding-event-card-top">
                    <SportActivityIcon sport={sport.id} size={22} />
                    <span className="onboarding-event-toggle" aria-hidden="true">
                      {joined ? "✓" : "+"}
                    </span>
                  </div>
                  <div className="onboarding-event-card-copy">
                    <AppText role="label">{sport.name}</AppText>
                    <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      <AppText role="caption" secondary={!photo}>{cityLabel}</AppText>
                      {photo && (
                        <span className="onboarding-photo-credit-trigger">
                          {stage === 1 && creditSport === sport.id && (
                            <span className="onboarding-photo-credit-popover">
                              <span>
                                {`${cityLabel}: Photo by `}
                                <a href={photo.photographerUrl} target="_blank" rel="noreferrer">
                                  {photo.photographerName}
                                </a>
                                {" on "}
                                <a href={photo.sourceUrl} target="_blank" rel="noreferrer">
                                  Unsplash
                                </a>
                              </span>
                              <button
                                type="button"
                                aria-label="Close photo credit"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  dismissPhotoCredit();
                                }}
                                style={{ border: 0, background: "transparent", color: "inherit", cursor: "pointer", padding: "0 2px" }}
                              >
                                ✕
                              </button>
                            </span>
                          )}
                          <span
                            role="button"
                            tabIndex={0}
                            aria-label={`Photo credit for ${cityLabel}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setCreditSport((cur) => (cur === sport.id ? null : sport.id));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                setCreditSport((cur) => (cur === sport.id ? null : sport.id));
                              }
                            }}
                            style={{
                              width: 17,
                              height: 17,
                              borderRadius: 9,
                              background: creditSport === sport.id ? "rgba(255,255,255,0.94)" : "rgba(255,255,255,0.22)",
                              color: creditSport === sport.id ? "#0F1115" : "#FFFFFF",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              cursor: "pointer",
                            }}
                          >
                            <AppText role="nav">i</AppText>
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="onboarding-carousel-pager">
            <button
              type="button"
              className="onboarding-pager-btn"
              aria-label="Previous sport"
              onClick={() => stepCarousel(-1)}
            >
              ←
            </button>
            <AppText role="caption" secondary>{`${selectedSports.length} of ${SPORTS.length}`}</AppText>
            <button
              type="button"
              className="onboarding-pager-btn"
              aria-label="Next sport"
              onClick={() => stepCarousel(1)}
            >
              →
            </button>
          </div>

          <div className="onboarding-actions">
            <BackButton onClick={backToLanding} />
            <button
              type="button"
              className="fb-btn"
              disabled={selectedSports.length === 0}
              onClick={onContinue}
            >
              Continue
            </button>
          </div>

          <div className="onboarding-commitment-line" style={{ gap: 0 }}>
            <AppText role="nav" secondary>{ONBOARDING_DISCOVERY_COPY.rulesPrefix}</AppText>
            <button
              type="button"
              className="onboarding-rules-link"
              style={{ textDecoration: "underline", paddingInline: 3 }}
              onClick={() => setRulesOpen(true)}
            >
              {ONBOARDING_DISCOVERY_COPY.rulesLink}
            </button>
            <AppText role="nav" secondary>{ONBOARDING_DISCOVERY_COPY.rulesSuffix}</AppText>
          </div>
        </div>
      </motion.div>

      <Sheet open={rulesOpen} title={ONBOARDING_DISCOVERY_COPY.rulesTitle} body="" onClose={() => setRulesOpen(false)}>
        <div className="fb-stack" style={{ gap: 12, marginTop: 10 }}>
          {ONBOARDING_DISCOVERY_COPY.rulesItems.map((item) => (
            <div key={item.title}>
              <AppText role="label">{item.title}</AppText>
              <AppParagraph typographyRole="caption" style={{ color: "var(--muted)", marginTop: 2 }}>
                {item.body}
              </AppParagraph>
            </div>
          ))}
          <button type="button" className="fb-btn" onClick={() => setRulesOpen(false)}>
            Got it
          </button>
        </div>
      </Sheet>
    </div>
  );
}
