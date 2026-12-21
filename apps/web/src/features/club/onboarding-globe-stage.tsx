"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import {
  ONBOARDING_HORIZON_COPY,
  ONBOARDING_SPORT_TILES as sportTiles,
  ONBOARDING_TITLES,
  SPORTS,
  horizonGlobeFraming,
  onboardingHorizonWorldModel,
  onboardingWorldCircuitForSport,
  onboardingWorldModel,
  type SportId,
} from "@fitness-battle/shared";
import { SPLIT_REVEAL_ARROW, SPLIT_REVEAL_CUT_RING } from "@fitness-battle/shared/boot";
import { SportingWorld } from "@/features/arena/sporting-world";
import { trackWebEvent } from "@/lib/analytics";
import { BackButton } from "@/ui/back-button";
import { AppHeading, AppParagraph, AppText } from "@/ui/section";
import { SportActivityIcon } from "@/ui/sport-activity-icon";

export type GlobeStage = 0 | 1;

const TRANSITION = { duration: 0.56, ease: [0.22, 1, 0.36, 1] as const };
const CITY_ZOOM = 6.8;
const STAGE_HEIGHT = 680;

export function OnboardingGlobeStage({
  stage,
  selectedSport,
  loginHref,
  showSignIn,
  onStageChange,
  onSelectSport,
  onContinue,
}: {
  stage: GlobeStage;
  selectedSport: SportId;
  loginHref: string;
  showSignIn: boolean;
  onStageChange: (next: GlobeStage) => void;
  onSelectSport: (sport: SportId) => void;
  onContinue: () => void;
}) {
  const reduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(520);
  const [focusRequest, setFocusRequest] = useState(0);
  const [cameraDurationMs, setCameraDurationMs] = useState(560);
  const [animationMode, setAnimationMode] = useState<"easeTo" | "flyTo">("easeTo");
  const [hasDraggedGlobe, setHasDraggedGlobe] = useState(false);
  const dragLoggedRef = useRef(false);

  const realWorldModel = useMemo(() => onboardingWorldModel(selectedSport), [selectedSport]);
  const horizonWorldModel = useMemo(() => onboardingHorizonWorldModel(realWorldModel), [realWorldModel]);
  const [horizonPinId, setHorizonPinId] = useState(realWorldModel.defaultSelectedId);
  const activeHorizonPin = useMemo(
    () => horizonWorldModel.pins.find((pin) => pin.id === horizonPinId) ?? horizonWorldModel.pins[0],
    [horizonWorldModel, horizonPinId],
  );
  const circuit = useMemo(() => onboardingWorldCircuitForSport(selectedSport), [selectedSport]);
  const horizonFraming = useMemo(() => horizonGlobeFraming(stageWidth, STAGE_HEIGHT, 96), [stageWidth]);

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

  function chooseSport(sport: SportId, source: "card" | "pin") {
    const nextCircuit = onboardingWorldCircuitForSport(sport);
    if (source === "pin") {
      setHasDraggedGlobe(true);
      trackWebEvent("globe_pin_tapped", { city: nextCircuit.shortLabel, sport });
    } else {
      trackWebEvent("sport_card_selected", { city: nextCircuit.shortLabel, sport });
    }
    setAnimationMode("flyTo");
    setCameraDurationMs(1400);
    onSelectSport(sport);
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
          dark={false}
          model={stage === 0 ? horizonWorldModel : realWorldModel}
          selectedPinId={stage === 0 ? (activeHorizonPin?.id ?? realWorldModel.defaultSelectedId) : realWorldModel.defaultSelectedId}
          focusRequest={focusRequest}
          embeddedHeight={STAGE_HEIGHT}
          zoomOverride={stage === 1 ? CITY_ZOOM : horizonFraming.zoom}
          paddingTop={stage === 1 ? 88 : horizonFraming.paddingTop}
          paddingBottom={stage === 1 ? 260 : 0}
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
              handleFirstDrag();
              return;
            }
            if (SPORTS.some((s) => s.id === pin.sport)) {
              chooseSport(pin.sport as SportId, "pin");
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
        <div className="onboarding-stage1-header">
          <AppHeading level={1} role="display">{ONBOARDING_TITLES.sport}</AppHeading>
          <AppParagraph typographyRole="caption">
            Pick your sport to lock into this week’s city wave.
          </AppParagraph>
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
          <div className="onboarding-globe-meta">
            <span>
              <AppText role="label" style={{ color: "var(--app-action-primary)" }}>{circuit.sportName}</AppText>
              <AppText role="caption">{` · ${circuit.location}`}</AppText>
            </span>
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
                  onClick={() => chooseSport(sport.id, "card")}
                >
                  {selected && <span className="onboarding-sport-check" aria-hidden="true">✓</span>}
                  <SportActivityIcon sport={sport.id} size={24} />
                  <span className="onboarding-sport-label">{sport.name}</span>
                  <span className="onboarding-sport-loc">{tileCircuit.shortLabel}</span>
                </button>
              );
            })}
          </div>
          <div className="onboarding-actions">
            <BackButton onClick={backToLanding} />
            <button type="button" className="fb-btn" onClick={onContinue}>
              {`Join ${circuit.shortLabel} ${circuit.sportName} Wave`}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
