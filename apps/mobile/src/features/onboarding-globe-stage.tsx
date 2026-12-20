import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import Reanimated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import {
  ONBOARDING_SPORT_TILES as sportTiles,
  ONBOARDING_TITLES,
  SPORTS,
  onboardingWorldCircuitForSport,
  onboardingWorldModel,
  type SportId,
} from "@fitness-battle/shared";
import { SPLIT_REVEAL_ARROW, SPLIT_REVEAL_CUT_RING } from "@fitness-battle/shared/boot";
import { useTrackMobileEvent } from "../lib/analytics";
import { playCue } from "../lib/haptics";
import { SHELL_RADIUS, useAppTheme } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { FocusButton } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { OnboardingProgress } from "../ui/onboarding-progress";
import { AppText } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { SportingWorld } from "./sporting-world";

export type GlobeStage = 0 | 1;

const TRANSITION_MS = 560;
const AUTO_CYCLE_MS = 3200;
const TRANSITION_EASING = Easing.bezier(0.22, 1, 0.36, 1);

export function OnboardingGlobeStage({
  stage,
  selectedSport,
  stepCount,
  showSignIn,
  onStageChange,
  onSelectSport,
  onContinue,
  onSignIn,
}: {
  stage: GlobeStage;
  selectedSport: SportId;
  stepCount: number;
  showSignIn: boolean;
  onStageChange: (next: GlobeStage) => void;
  onSelectSport: (sport: SportId) => void;
  onContinue: () => void;
  onSignIn: () => void;
}) {
  const { mode, colors } = useAppTheme();
  const isDark = mode === "dark";
  const reduced = useReducedMotion();
  const track = useTrackMobileEvent();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const [focusRequest, setFocusRequest] = useState(0);
  const [cameraDurationMs, setCameraDurationMs] = useState(560);
  const [hasDraggedGlobe, setHasDraggedGlobe] = useState(false);
  const [stageHeight, setStageHeight] = useState(windowHeight);
  const [screen0HeaderH, setScreen0HeaderH] = useState(56);
  const [screen0FooterH, setScreen0FooterH] = useState(250);
  const [screen1HeaderH, setScreen1HeaderH] = useState(96);
  const [screen1FooterH, setScreen1FooterH] = useState(272);

  const dragLoggedRef = useRef(false);
  const worldModel = useMemo(() => onboardingWorldModel(selectedSport), [selectedSport]);
  const circuit = useMemo(() => onboardingWorldCircuitForSport(selectedSport), [selectedSport]);

  const progress = useSharedValue<number>(stage);
  const hintOpacity = useSharedValue(hasDraggedGlobe ? 0 : 1);
  const dotPulse = useSharedValue(0);

  // Animate container transform smoothly without unmounting or resizing MapView.
  useEffect(() => {
    progress.value = withTiming(stage, {
      duration: reduced ? 0 : TRANSITION_MS,
      easing: TRANSITION_EASING,
    });
  }, [stage, reduced, progress]);

  useEffect(() => {
    hintOpacity.value = withTiming(hasDraggedGlobe ? 0 : 1, {
      duration: reduced ? 0 : 220,
    });
  }, [hasDraggedGlobe, reduced, hintOpacity]);

  useEffect(() => {
    cancelAnimation(dotPulse);
    if (reduced || stage !== 0) {
      dotPulse.value = 0;
      return;
    }
    dotPulse.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.out(Easing.cubic) }),
      -1,
      false,
    );
    return () => cancelAnimation(dotPulse);
  }, [stage, reduced, dotPulse]);

  // Analytics view tracking per stage.
  useEffect(() => {
    if (stage === 0) track("onboarding_screen_0_viewed", {});
    else track("onboarding_screen_1_viewed", {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  // Auto-cycle live cities on Screen 0 every 3.2s; stop immediately on Screen 1.
  useEffect(() => {
    if (stage !== 0) return;
    const timer = setInterval(() => {
      const idx = SPORTS.findIndex((s) => s.id === selectedSport);
      const next = SPORTS[(idx + 1) % SPORTS.length]!;
      setCameraDurationMs(850);
      onSelectSport(next.id);
      setFocusRequest((n) => n + 1);
    }, AUTO_CYCLE_MS);
    return () => clearInterval(timer);
  }, [stage, selectedSport, onSelectSport]);

  const heroGlobeHeight = Math.round(Math.min(windowWidth * 1.02, Math.max(300, stageHeight * 0.56)));
  const stage0CenterY = screen0HeaderH + Math.max(0, stageHeight - screen0HeaderH - screen0FooterH) * 0.5;
  const stage1WindowH = Math.max(180, stageHeight - screen1HeaderH - screen1FooterH);
  const stage1CenterY = screen1HeaderH + stage1WindowH * 0.5;
  const stage1Scale = Number(Math.max(0.64, Math.min(0.86, (stage1WindowH / heroGlobeHeight) * 0.96)).toFixed(3));
  const stage0TranslateY = stage0CenterY - heroGlobeHeight * 0.5;
  const stage1TranslateY = stage1CenterY - heroGlobeHeight * 0.5;

  const globeTransformStyle = useAnimatedStyle(() => {
    "worklet";
    const t = progress.value;
    return {
      transform: [
        { translateY: interpolate(t, [0, 1], [stage0TranslateY, stage1TranslateY]) },
        { scale: interpolate(t, [0, 1], [1, stage1Scale]) },
      ],
    };
  });

  const screen0OverlayStyle = useAnimatedStyle(() => {
    "worklet";
    const t = progress.value;
    return {
      opacity: interpolate(t, [0, 0.55], [1, 0]),
      transform: [{ translateY: interpolate(t, [0, 1], [0, -18]) }],
    };
  });

  const screen1OverlayStyle = useAnimatedStyle(() => {
    "worklet";
    const t = progress.value;
    return {
      opacity: interpolate(t, [0.3, 1], [0, 1]),
      transform: [{ translateY: interpolate(t, [0, 1], [20, 0]) }],
    };
  });

  const hintStyle = useAnimatedStyle(() => ({
    opacity: hintOpacity.value,
  }));

  const pulseDotStyle = useAnimatedStyle(() => ({
    opacity: (1 - dotPulse.value) * 0.55,
    transform: [{ scale: 1 + dotPulse.value * 1.4 }],
  }));

  function enterWave() {
    void playCue("selection");
    track("onboarding_screen_0_cta_tapped", {
      displayed_city: circuit.shortLabel,
      sport: selectedSport,
    });
    setCameraDurationMs(TRANSITION_MS);
    setFocusRequest((n) => n + 1);
    onStageChange(1);
  }

  function backToLanding() {
    void playCue("selection");
    setCameraDurationMs(TRANSITION_MS);
    setFocusRequest((n) => n + 1);
    onStageChange(0);
  }

  function chooseSport(sport: SportId, source: "card" | "pin") {
    void playCue("selection");
    const nextCircuit = onboardingWorldCircuitForSport(sport);
    if (source === "pin") {
      setHasDraggedGlobe(true);
      track("globe_pin_tapped", { city: nextCircuit.shortLabel, sport });
    } else {
      track("sport_card_selected", { city: nextCircuit.shortLabel, sport });
    }
    setCameraDurationMs(420);
    onSelectSport(sport);
    setFocusRequest((n) => n + 1);
  }

  function handleFirstDrag() {
    if (!dragLoggedRef.current) {
      dragLoggedRef.current = true;
      track("globe_manual_dragged", { screen: "onboarding_screen_1" });
    }
    if (!hasDraggedGlobe) setHasDraggedGlobe(true);
  }

  return (
    <View
      pointerEvents="box-none"
      style={{ flex: 1, overflow: "hidden" }}
      onLayout={(e) => {
        const nextH = e.nativeEvent.layout.height;
        if (nextH > 0) setStageHeight((prev) => (Math.abs(prev - nextH) > 1 ? nextH : prev));
      }}
    >
      {/* 1. Single persistent globe — NEVER unmounts between Screen 0 and Screen 1 */}
      <Reanimated.View
        pointerEvents={stage === 1 ? "box-none" : "none"}
        style={[
          {
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: heroGlobeHeight,
            zIndex: 1,
          },
          globeTransformStyle,
        ]}
      >
        <SportingWorld
          fillParent
          model={worldModel}
          selectedPinId={worldModel.defaultSelectedId}
          focusRequest={focusRequest}
          zoomScale={stage === 1 ? 1.38 : 1}
          cameraDurationMs={cameraDurationMs}
          interactive={stage === 1}
          onMapGestureBegin={handleFirstDrag}
          onSelectPin={(pin, source) => {
            if (source === "auto") {
              handleFirstDrag();
              return;
            }
            if (SPORTS.some((s) => s.id === pin.sport)) {
              chooseSport(pin.sport as SportId, "pin");
            }
          }}
        />
      </Reanimated.View>

      {/* 2. Screen 0 Overlay — Ambient Live Global Arena */}
      <Reanimated.View
        pointerEvents={stage === 0 ? "box-none" : "none"}
        accessibilityElementsHidden={stage !== 0}
        importantForAccessibility={stage === 0 ? "auto" : "no-hide-descendants"}
        style={[
          {
            position: "absolute",
            inset: 0,
            justifyContent: "space-between",
            zIndex: 2,
          },
          screen0OverlayStyle,
        ]}
      >
        <View
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            setScreen0HeaderH((prev) => (Math.abs(prev - h) > 1 ? h : prev));
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 18,
            paddingTop: 10,
            paddingBottom: 6,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 9,
                backgroundColor: colors.actionPrimary,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Svg width={20} height={20} viewBox="6 4 180 180" accessible={false}>
                <Path d={SPLIT_REVEAL_CUT_RING} fill="#111216" />
                <Path d={SPLIT_REVEAL_ARROW} fill="#FFFFFF" />
              </Svg>
            </View>
            <AppText role="label">OVERTAEK</AppText>
          </View>
        </View>

        <View
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            setScreen0FooterH((prev) => (Math.abs(prev - h) > 1 ? h : prev));
          }}
          style={{ paddingHorizontal: 18, paddingBottom: 14, gap: 14 }}
        >
          <View
            style={{
              alignSelf: "center",
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              backgroundColor: isDark ? "rgba(27, 30, 38, 0.92)" : colors.card,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: SHELL_RADIUS.pill,
              paddingHorizontal: 14,
              paddingVertical: 7,
            }}
          >
            <View style={{ width: 10, height: 10, alignItems: "center", justifyContent: "center" }}>
              <Reanimated.View
                pointerEvents="none"
                style={[
                  {
                    position: "absolute",
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: colors.statusSuccess,
                  },
                  pulseDotStyle,
                ]}
              />
              <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: colors.statusSuccess }} />
            </View>
            <AppText role="caption">
              {`${circuit.shortLabel} · ${circuit.sportName}`}
            </AppText>
          </View>

          <View style={{ gap: 6 }}>
            <AppText role="display" accessibilityRole="header">
              Compete on effort, not pace.
            </AppText>
            <AppText role="body" secondary>
              Weekly global waves. Real rivalries. Every workout counts.
            </AppText>
          </View>

          <View style={{ gap: 10 }}>
            <FocusButton fit label="Enter This Week’s Wave →" onPress={enterWave} />
            {showSignIn && (
              <FocusButton fit secondary label="I already have an account" onPress={onSignIn} />
            )}
          </View>
        </View>
      </Reanimated.View>

      {/* 3. Screen 1 Overlay — Interactive Sport Selector (touch pass-through over globe) */}
      <Reanimated.View
        pointerEvents={stage === 1 ? "box-none" : "none"}
        accessibilityElementsHidden={stage !== 1}
        importantForAccessibility={stage === 1 ? "auto" : "no-hide-descendants"}
        style={[
          {
            position: "absolute",
            inset: 0,
            justifyContent: "space-between",
            zIndex: 3,
          },
          screen1OverlayStyle,
        ]}
      >
        <View
          pointerEvents="box-none"
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            setScreen1HeaderH((prev) => (Math.abs(prev - h) > 1 ? h : prev));
          }}
          style={{ paddingBottom: 4 }}
        >
          <OnboardingProgress index={0} count={stepCount} />
          <View pointerEvents="none" style={{ paddingHorizontal: 18, paddingTop: 2, gap: 2 }}>
            <AppText role="display" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
              {ONBOARDING_TITLES.sport}
            </AppText>
            <AppText role="caption" secondary numberOfLines={1}>
              Pick your sport to lock into this week’s city wave.
            </AppText>
          </View>
        </View>

        {/* Transparent touch window over PersistentGlobe */}
        <View pointerEvents="box-none" style={{ flex: 1, justifyContent: "flex-end", alignItems: "center", paddingBottom: 8 }}>
          <Reanimated.View
            pointerEvents="none"
            style={[
              {
                backgroundColor: isDark ? "rgba(27, 30, 38, 0.88)" : "rgba(255, 255, 255, 0.9)",
                borderWidth: 1,
                borderColor: colors.line,
                borderRadius: SHELL_RADIUS.pill,
                paddingHorizontal: 12,
                paddingVertical: 5,
              },
              hintStyle,
            ]}
          >
            <AppText role="nav" secondary>
              Drag globe or tap a pin
            </AppText>
          </Reanimated.View>
        </View>

        <View
          pointerEvents="auto"
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            setScreen1FooterH((prev) => (Math.abs(prev - h) > 1 ? h : prev));
          }}
          style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 14, gap: 10 }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 8,
            }}
          >
            <AppText role="caption" numberOfLines={1}>
              <AppText role="label" style={{ color: colors.actionPrimary }}>{circuit.sportName}</AppText>
              {` · ${circuit.location}`}
            </AppText>
          </View>

          <View style={{ gap: 8 }}>
            {[SPORTS.slice(0, 2), SPORTS.slice(2, 4)].map((row, rowIndex) => (
              <View key={rowIndex} style={{ flexDirection: "row", gap: 8 }}>
                {row.map((sport) => {
                  const selected = selectedSport === sport.id;
                  const tileCircuit = onboardingWorldCircuitForSport(sport.id);
                  return (
                    <Pressable
                      key={sport.id}
                      accessibilityRole="button"
                      accessibilityLabel={sport.name}
                      accessibilityState={{ selected }}
                      onPress={() => chooseSport(sport.id, "card")}
                      style={{
                        flex: 1,
                        height: 76,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 18,
                        borderWidth: 2,
                        borderColor: selected ? colors.actionPrimary : "transparent",
                        backgroundColor: sportTiles[sport.id].background,
                        gap: 2,
                      }}
                    >
                      <AppIcon name={sport.id} size={24} color="#14161B" />
                      <AppText role="label" numberOfLines={1} style={{ color: "#14161B" }}>
                        {sport.name}
                      </AppText>
                      <AppText role="nav" numberOfLines={1} style={{ color: "#4B5563" }}>
                        {tileCircuit.shortLabel}
                      </AppText>
                      {selected && (
                        <View
                          pointerEvents="none"
                          style={{
                            position: "absolute",
                            top: 6,
                            right: 6,
                            width: 20,
                            height: 20,
                            borderRadius: 10,
                            backgroundColor: "#14161B",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <AppText accessible={false} allowFontScaling={false} role="nav" style={{ color: "#ffffff" }}>
                            ✓
                          </AppText>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <IconButton icon="back" label="Back" onPress={backToLanding} />
            <View style={{ flex: 1 }}>
              <FocusButton fit label={`Join ${circuit.shortLabel} ${circuit.sportName} Wave`} onPress={onContinue} />
            </View>
          </View>
        </View>
      </Reanimated.View>
    </View>
  );
}
