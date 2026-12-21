"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import {
  ONBOARDING_DISCOVERY_COPY,
  ONBOARDING_HORIZON_COPY,
  SPORTS,
  horizonGlobeFraming,
  onboardingDiscoveryJoinLabel,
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
  const [carouselPage, setCarouselPage] = useState(0);
  const [rulesOpen, setRulesOpen] = useState(false);
  const dragLoggedRef = useRef(false);

  const worldModel = useMemo(
    () => onboardingWorldModel(selectedSport, undefined, selectedSports),
    [selectedSport, selectedSports],
  );
  const circuit = useMemo(() => onboardingWorldCircuitForSport(selectedSport), [selectedSport]);
  const catalog = useOnboardingCatalog();
  const catalogBySport = useMemo(
    () => new Map<SportId, OnboardingCatalogEvent>(catalog.events.map((event) => [event.sport, event])),
    [catalog.events],
  );
  const visiblePhotos = useMemo(
    () =>
      SPORTS.slice(carouselPage * 2, carouselPage * 2 + 2)
        .map((sport) => catalogBySport.get(sport.id))
        .filter((event): event is OnboardingCatalogEvent & { photo: NonNullable<OnboardingCatalogEvent["photo"]> } =>
          Boolean(event?.photo),
        ),
    [catalogBySport, carouselPage],
  );
  const horizonFraming = useMemo(() => horizonGlobeFraming(stageWidth, STAGE_HEIGHT, 64), [stageWidth]);
  const totalPages = Math.max(1, Math.ceil(SPORTS.length / 2));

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
    trackWebEvent("onboarding_screen_0_cta_tapped", {
      displayed_city: circuit.shortLabel,
      sport: selectedSport,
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

  function goToCarouselPage(page: number) {
    const clamped = Math.max(0, Math.min(totalPages - 1, page));
    setCarouselPage(clamped);
    const el = rowRef.current;
    if (el) el.scrollTo({ left: clamped * el.clientWidth, behavior: reduced ? "auto" : "smooth" });
  }

  function focusPin(sport: SportId) {
    const nextCircuit = onboardingWorldCircuitForSport(sport);
    setHasDraggedGlobe(true);
    trackWebEvent("globe_pin_tapped", { city: nextCircuit.shortLabel, sport });
    setAnimationMode("flyTo");
    setCameraDurationMs(1400);
    onSelectSport(sport);
    setFocusRequest((n) => n + 1);
    const idx = SPORTS.findIndex((s) => s.id === sport);
    if (idx >= 0) goToCarouselPage(Math.floor(idx / 2));
  }

  function toggleCard(sport: SportId) {
    const nextCircuit = onboardingWorldCircuitForSport(sport);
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
          model={worldModel}
          selectedPinId={worldModel.defaultSelectedId}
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
              if (SPORTS.some((s) => s.id === pin.sport)) {
                onSelectSport(pin.sport as SportId);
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
            <AppText role="caption">{`${circuit.shortLabel} · ${circuit.sportName}`}</AppText>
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
        <div className="onboarding-stage1-topbar" style={{ pointerEvents: stage === 1 ? "auto" : "none" }}>
          <BackButton onClick={backToLanding} />
          <div className="onboarding-ticker-pill">
            <AppText role="caption">
              <strong style={{ color: "var(--app-action-primary)" }}>{circuit.shortLabel}</strong>
              {` · ${circuit.sportName}`}
            </AppText>
          </div>
        </div>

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
          <div className="onboarding-discovery-header">
            <div>
              <AppHeading level={1} role="display">{ONBOARDING_DISCOVERY_COPY.title}</AppHeading>
              <AppParagraph typographyRole="caption" style={{ color: "var(--muted)", marginTop: 2 }}>
                {ONBOARDING_DISCOVERY_COPY.subtitle}
              </AppParagraph>
            </div>
            {selectedSports.length > 0 && (
              <span className="onboarding-selected-badge">{`${selectedSports.length} selected`}</span>
            )}
          </div>

          <div
            ref={rowRef}
            className="onboarding-event-carousel"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.clientWidth > 0) {
                setCarouselPage(Math.max(0, Math.min(totalPages - 1, Math.round(el.scrollLeft / el.clientWidth))));
              }
            }}
          >
            {SPORTS.map((sport) => {
              const joined = selectedSports.includes(sport.id);
              const focused = selectedSport === sport.id;
              const tileCircuit = onboardingWorldCircuitForSport(sport.id);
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
                  aria-label={`${cityLabel}, ${sport.name}`}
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
                    <AppText role="label">{cityLabel}</AppText>
                    <AppText role="caption" secondary={!photo}>{sport.name}</AppText>
                  </div>
                </button>
              );
            })}
          </div>

          {visiblePhotos.length > 0 && (
            <div className="onboarding-photo-credit">
              {visiblePhotos.map((event) => (
                <span key={event.sport}>
                  {`${event.city}: Photo by `}
                  <a href={event.photo.photographerUrl} target="_blank" rel="noreferrer">
                    {event.photo.photographerName}
                  </a>
                  {" on "}
                  <a href={event.photo.sourceUrl} target="_blank" rel="noreferrer">
                    Unsplash
                  </a>
                </span>
              ))}
            </div>
          )}

          <div className="onboarding-carousel-pager">
            <button
              type="button"
              className="onboarding-pager-btn"
              aria-label="Previous events"
              disabled={carouselPage === 0}
              onClick={() => goToCarouselPage(carouselPage - 1)}
            >
              ←
            </button>
            <AppText role="caption" secondary>{carouselPage === 0 ? "1–2 of 4" : "3–4 of 4"}</AppText>
            <button
              type="button"
              className="onboarding-pager-btn"
              aria-label="Next events"
              disabled={carouselPage >= totalPages - 1}
              onClick={() => goToCarouselPage(carouselPage + 1)}
            >
              →
            </button>
          </div>

          <button
            type="button"
            className="fb-btn"
            disabled={selectedSports.length === 0}
            onClick={onContinue}
          >
            {onboardingDiscoveryJoinLabel(selectedSports.length)}
          </button>

          <div className="onboarding-commitment-line">
            <AppText role="nav" secondary>{ONBOARDING_DISCOVERY_COPY.commitmentNote}</AppText>
            <button type="button" className="onboarding-rules-link" onClick={() => setRulesOpen(true)}>
              {ONBOARDING_DISCOVERY_COPY.rulesLink}
            </button>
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
