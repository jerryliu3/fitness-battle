import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Image, Linking, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Reanimated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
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
import { useTrackMobileEvent } from "../lib/analytics";
import { markLaunch } from "../lib/launch-timing";
import { playCue } from "../lib/haptics";
import { useOnboardingCatalog } from "../lib/onboarding-catalog";
import { SHELL_RADIUS, useAppTheme } from "../theme";
import { AppIcon } from "../ui/app-icon";
import { FocusButton, FocusSheet } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { AppText } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { SportingWorld } from "./sporting-world";

export type GlobeStage = 0 | 1;

const TRANSITION_MS = 560;
const CITY_ZOOM = 6.8;
const TRANSITION_EASING = Easing.bezier(0.22, 1, 0.36, 1);

function BottomGradientScrim({ id, color, midOffset = "0.34", midOpacity = "0.88", solidOffset = "0.6" }: {
  id: string;
  color: string;
  midOffset?: string;
  midOpacity?: string;
  solidOffset?: string;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View
      pointerEvents="none"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setSize((prev) =>
            Math.abs(prev.width - width) > 1 || Math.abs(prev.height - height) > 1 ? { width, height } : prev,
          );
        }
      }}
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
    >
      {size.width > 0 && size.height > 0 && (
        <Svg width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity="0" />
              <Stop offset={midOffset} stopColor={color} stopOpacity={midOpacity} />
              <Stop offset={solidOffset} stopColor={color} stopOpacity="1" />
              <Stop offset="1" stopColor={color} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={size.width} height={size.height} fill={`url(#${id})`} />
        </Svg>
      )}
    </View>
  );
}

export function OnboardingGlobeStage({
  stage,
  selectedSport,
  selectedSports,
  showSignIn,
  onStageChange,
  onSelectSport,
  onToggleSport,
  onContinue,
  onSignIn,
}: {
  stage: GlobeStage;
  selectedSport: SportId;
  selectedSports: readonly SportId[];
  showSignIn: boolean;
  onStageChange: (next: GlobeStage) => void;
  onSelectSport: (sport: SportId) => void;
  onToggleSport: (sport: SportId) => void;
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
  const [animationMode, setAnimationMode] = useState<"easeTo" | "flyTo">("easeTo");
  const [hasDraggedGlobe, setHasDraggedGlobe] = useState(false);
  const [stageSize, setStageSize] = useState({ width: windowWidth, height: windowHeight });
  const [screen0HeaderH, setScreen0HeaderH] = useState(56);
  const [screen1HeaderH, setScreen1HeaderH] = useState(64);
  const [screen1FooterH, setScreen1FooterH] = useState(296);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [rulesOpen, setRulesOpen] = useState(false);
  const carouselRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const carouselStepRef = useRef(0);

  const dragLoggedRef = useRef(false);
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
  useEffect(() => {
    if (stage === 0) setCreditSport(null);
  }, [stage]);

  const welcomeSettledRef = useRef(false);
  const reportWelcomeSettled = useCallback(() => {
    if (stage !== 0 || welcomeSettledRef.current) return;
    welcomeSettledRef.current = true;
    markLaunch("welcome-settled");
  }, [stage]);
  const horizonFraming = useMemo(
    () => horizonGlobeFraming(stageSize.width, stageSize.height, screen0HeaderH + 46),
    [stageSize.width, stageSize.height, screen0HeaderH],
  );
  const carouselGap = 10;
  const cardWidth = Math.max(132, Math.floor((Math.max(280, stageSize.width - 32) - carouselGap) / 2));
  const cardSpan = cardWidth + carouselGap;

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
    const firstSport = SPORTS[0]!.id;
    onSelectSport(firstSport);
    scrollToSportIndex(0, false);
    track("onboarding_screen_0_cta_tapped", {
      displayed_city: circuit.shortLabel,
      sport: firstSport,
    });
    setAnimationMode("flyTo");
    setCameraDurationMs(1100);
    setFocusRequest((n) => n + 1);
    onStageChange(1);
  }

  function backToLanding() {
    void playCue("selection");
    setAnimationMode("easeTo");
    setCameraDurationMs(360);
    onStageChange(0);
  }

  function scrollToSportIndex(index: number, animated = true) {
    const clamped = Math.max(0, Math.min(SPORTS.length - 1, index));
    carouselStepRef.current = clamped;
    setCarouselIndex(clamped);
    carouselRef.current?.scrollTo({ x: clamped * cardSpan, animated: animated && !reduced });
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
    void playCue("selection");
    const nextCircuit = onboardingWorldCircuitForSport(sport, undefined, routePins);
    setHasDraggedGlobe(true);
    track("globe_pin_tapped", { city: nextCircuit.shortLabel, sport });
    setAnimationMode("flyTo");
    setCameraDurationMs(1400);
    onSelectSport(sport);
    setFocusRequest((n) => n + 1);
    const sportIdx = SPORTS.findIndex((s) => s.id === sport);
    if (sportIdx >= 0) scrollToSportIndex(sportIdx, true);
  }

  function toggleCard(sport: SportId) {
    dismissPhotoCredit();
    void playCue("selection");
    const nextCircuit = onboardingWorldCircuitForSport(sport, undefined, routePins);
    const willSelect = !selectedSports.includes(sport);
    track("sport_card_selected", {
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
    setCreditSport(null);
    if (!dragLoggedRef.current) {
      dragLoggedRef.current = true;
      track("globe_manual_dragged", { screen: "onboarding_screen_1" });
    }
    if (!hasDraggedGlobe) setHasDraggedGlobe(true);
  }

  return (
    <View
      pointerEvents="box-none"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setStageSize((prev) =>
            Math.abs(prev.width - width) > 1 || Math.abs(prev.height - height) > 1 ? { width, height } : prev,
          );
        }
      }}
      style={{ flex: 1, overflow: "hidden" }}
    >
      {/* 1. Single persistent full-screen globe — NEVER unmounts or clips between Screen 0 and Screen 1 */}
      <View
        pointerEvents={stage === 1 ? "box-none" : "none"}
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 1,
        }}
      >
        <SportingWorld
          fillParent
          lightPins
          lightPreset="day"
          onMapReady={stage === 0 ? reportWelcomeSettled : undefined}
          pulsePinId={stage === 0 ? realWorldModel.defaultSelectedId : undefined}
          model={stage === 0 ? horizonWorldModel : realWorldModel}
          selectedPinId={stage === 0 ? (activeHorizonPin?.id ?? realWorldModel.defaultSelectedId) : realWorldModel.defaultSelectedId}
          focusRequest={focusRequest}
          zoomOverride={stage === 1 ? CITY_ZOOM : horizonFraming.zoom}
          cameraDurationMs={cameraDurationMs}
          animationMode={animationMode}
          paddingTop={stage === 1 ? screen1HeaderH : horizonFraming.paddingTop}
          paddingBottom={stage === 1 ? screen1FooterH : 0}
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
      </View>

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
        <SafeAreaView
          pointerEvents="box-none"
          edges={["top"]}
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

        </SafeAreaView>

        <View style={{ position: "relative" }}>
          <BottomGradientScrim id="horizonVeil" color={colors.paper} midOffset="0.3" midOpacity="0.92" solidOffset="0.54" />
          <View style={{ paddingTop: 48, paddingHorizontal: 18, paddingBottom: 38, gap: 14 }}>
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
                {activeHorizonPin ? `${activeHorizonPin.shortLabel} · ${activeHorizonPin.sportName}` : `${circuit.shortLabel} · ${circuit.sportName}`}
              </AppText>
            </View>

            <View style={{ gap: 6 }}>
              <AppText role="display" accessibilityRole="header">
                {ONBOARDING_HORIZON_COPY.title}
              </AppText>
              <AppText role="body" secondary>
                {ONBOARDING_HORIZON_COPY.subtitle}
              </AppText>
            </View>

            <View style={{ gap: 6 }}>
              <FocusButton fit label={ONBOARDING_HORIZON_COPY.cta} onPress={enterWave} />
              {showSignIn && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={ONBOARDING_HORIZON_COPY.signIn}
                  onPress={onSignIn}
                  style={({ pressed }) => ({
                    alignSelf: "center",
                    minHeight: 44,
                    justifyContent: "center",
                    opacity: pressed ? 0.65 : 1,
                  })}
                >
                  <AppText role="label" style={{ textAlign: "center" }}>
                    {ONBOARDING_HORIZON_COPY.signIn}
                  </AppText>
                </Pressable>
              )}

            </View>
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
        <SafeAreaView
          pointerEvents="none"
          edges={["top"]}
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            setScreen1HeaderH((prev) => (Math.abs(prev - h) > 1 ? h : prev));
          }}
        />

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
          style={{ position: "relative" }}
        >
          <BottomGradientScrim id="discoveryVeil" color={colors.paper} midOffset="0.14" midOpacity="0.92" solidOffset="0.28" />
          <View style={{ paddingHorizontal: 16, paddingTop: 22, paddingBottom: 28, gap: 10 }}>

          <View style={{ gap: 2 }}>
            <AppText role="display" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
              {ONBOARDING_DISCOVERY_COPY.title}
            </AppText>
            <AppText role="caption" secondary numberOfLines={2}>
              {ONBOARDING_DISCOVERY_COPY.subtitle}
            </AppText>
          </View>

          <ScrollView
            ref={carouselRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="normal"
            scrollEventThrottle={16}
            onScrollBeginDrag={dismissPhotoCredit}
            onScroll={(e) => {
              const x = e.nativeEvent.contentOffset.x;
              if (cardSpan <= 0) return;
              const nextIdx = Math.max(0, Math.min(SPORTS.length - 1, Math.round(x / cardSpan)));
              carouselStepRef.current = nextIdx;
              setCarouselIndex((prev) => (prev === nextIdx ? prev : nextIdx));
            }}
            contentContainerStyle={{ gap: carouselGap }}
          >
            {SPORTS.map((sport) => {
              const joined = selectedSports.includes(sport.id);
              const focused = selectedSport === sport.id;
              const tileCircuit = onboardingWorldCircuitForSport(sport.id, undefined, routePins);
              const tileEvent = catalogBySport.get(sport.id);
              const cityLabel = tileEvent?.city ?? tileCircuit.shortLabel;
              const photo = tileEvent?.photo ?? null;
              return (
                <Pressable
                  key={sport.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${sport.name}, ${cityLabel}, ${weekDateRange}`}
                  accessibilityState={{ selected: joined }}
                  onPress={() => toggleCard(sport.id)}
                  style={{
                    width: cardWidth,
                    minHeight: 112,
                    borderRadius: 18,
                    overflow: "hidden",
                    borderWidth: photo ? (joined ? 2 : 1.5) : 1.5,
                    borderColor: joined
                      ? colors.actionPrimary
                      : focused
                        ? photo
                          ? "#FFFFFF"
                          : colors.ink
                        : photo
                          ? "rgba(255, 255, 255, 0.24)"
                          : colors.line,
                    backgroundColor: photo?.color ?? (joined ? colors.actionSoft : colors.card),
                    padding: 14,
                    justifyContent: "space-between",
                  }}
                >
                  {photo && (
                    <View
                      pointerEvents="none"
                      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
                    >
                      <Image
                        source={{ uri: photo.imageUrl }}
                        resizeMode="cover"
                        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
                      />
                      <Svg
                        pointerEvents="none"
                        width="100%"
                        height="100%"
                        preserveAspectRatio="none"
                        viewBox="0 0 100 100"
                        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
                      >
                        <Defs>
                          <LinearGradient id={`cardScrim-${sport.id}`} x1="0" y1="0" x2="0" y2="1">
                            <Stop offset="0" stopColor="#0F1115" stopOpacity="0.18" />
                            <Stop offset="1" stopColor="#0F1115" stopOpacity="0.82" />
                          </LinearGradient>
                        </Defs>
                        <Rect width="100" height="100" fill={`url(#cardScrim-${sport.id})`} />
                      </Svg>
                    </View>
                  )}
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", zIndex: 1 }}>
                    <AppIcon name={sport.id} size={22} color={photo ? "#FFFFFF" : colors.ink} />
                    <View
                      pointerEvents="none"
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 12,
                        borderWidth: joined ? 0 : 1.5,
                        borderColor: photo ? "rgba(255, 255, 255, 0.72)" : colors.muted,
                        backgroundColor: joined
                          ? colors.actionPrimary
                          : photo
                            ? "rgba(15, 17, 21, 0.36)"
                            : "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <AppText
                        accessible={false}
                        allowFontScaling={false}
                        role="nav"
                        style={{ color: joined ? colors.textOnAction : photo ? "#FFFFFF" : colors.muted }}
                      >
                        {joined ? "✓" : "+"}
                      </AppText>
                    </View>
                  </View>
                  <View style={{ gap: 2, zIndex: 1 }}>
                    <AppText role="label" numberOfLines={1} style={photo ? { color: "#FFFFFF" } : undefined}>
                      {sport.name}
                    </AppText>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <AppText
                        role="caption"
                        secondary={!photo}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.84}
                        style={photo ? { color: "rgba(255, 255, 255, 0.84)", flexShrink: 1 } : { flexShrink: 1 }}
                      >
                        {cityLabel}
                      </AppText>
                      {photo && (
                        <View style={{ position: "relative", flexShrink: 0 }}>
                          {stage === 1 && creditSport === sport.id && (
                            <View
                              pointerEvents="box-none"
                              style={{
                                position: "absolute",
                                bottom: 22,
                                right: -6,
                                zIndex: 40,
                                maxWidth: Math.min(248, cardWidth - 24),
                                flexDirection: "row",
                                alignItems: "flex-start",
                                gap: 6,
                                paddingHorizontal: 10,
                                paddingVertical: 6,
                                borderRadius: SHELL_RADIUS.pill,
                                backgroundColor: "rgba(255, 255, 255, 0.98)",
                                borderWidth: 1,
                                borderColor: "rgba(15, 17, 21, 0.1)",
                                shadowColor: "#000000",
                                shadowOffset: { width: 0, height: 2 },
                                shadowOpacity: 0.1,
                                shadowRadius: 8,
                                elevation: 4,
                              }}
                            >
                              <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
                                <AppText role="nav" secondary>{`${cityLabel}: Photo by `}</AppText>
                                <Pressable
                                  accessibilityRole="link"
                                  onPress={() => void Linking.openURL(photo.photographerUrl).catch(() => {})}
                                >
                                  <AppText role="nav" style={{ textDecorationLine: "underline" }}>
                                    {photo.photographerName}
                                  </AppText>
                                </Pressable>
                                <AppText role="nav" secondary>{" on "}</AppText>
                                <Pressable
                                  accessibilityRole="link"
                                  onPress={() => void Linking.openURL(photo.sourceUrl).catch(() => {})}
                                >
                                  <AppText role="nav" style={{ textDecorationLine: "underline" }}>
                                    Unsplash
                                  </AppText>
                                </Pressable>
                              </View>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Close photo credit"
                                hitSlop={6}
                                onPress={dismissPhotoCredit}
                              >
                                <AppText role="nav" secondary>✕</AppText>
                              </Pressable>
                            </View>
                          )}
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Photo credit for ${cityLabel}`}
                            hitSlop={8}
                            onPress={(e) => {
                              e.stopPropagation();
                              setCreditSport((cur) => (cur === sport.id ? null : sport.id));
                            }}
                            style={{
                              width: 17,
                              height: 17,
                              borderRadius: 9,
                              backgroundColor: creditSport === sport.id ? "rgba(255, 255, 255, 0.94)" : "rgba(255, 255, 255, 0.22)",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <AppText
                              accessible={false}
                              allowFontScaling={false}
                              role="nav"
                              style={{ color: creditSport === sport.id ? "#0F1115" : "#FFFFFF" }}
                            >
                              i
                            </AppText>
                          </Pressable>
                        </View>
                      )}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous sport"
              onPress={() => stepCarousel(-1)}
              style={{ minWidth: 44, minHeight: 34, alignItems: "center", justifyContent: "center" }}
            >
              <AppText role="label">←</AppText>
            </Pressable>
            <AppText role="caption" secondary>
              {`${selectedSports.length} of ${SPORTS.length}`}
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next sport"
              onPress={() => stepCarousel(1)}
              style={{ minWidth: 44, minHeight: 34, alignItems: "center", justifyContent: "center" }}
            >
              <AppText role="label">→</AppText>
            </Pressable>
          </View>

          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <IconButton icon="back" label="Back" onPress={backToLanding} />
            <View style={{ flex: 1 }}>
              <FocusButton
                fit
                disabled={selectedSports.length === 0}
                label="Continue"
                onPress={onContinue}
              />
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap" }}>
            <AppText role="nav" secondary>
              {ONBOARDING_DISCOVERY_COPY.rulesPrefix}
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${ONBOARDING_DISCOVERY_COPY.rulesPrefix}${ONBOARDING_DISCOVERY_COPY.rulesLink}${ONBOARDING_DISCOVERY_COPY.rulesSuffix}`}
              onPress={() => setRulesOpen(true)}
              style={{ minHeight: 24, justifyContent: "center" }}
            >
              <AppText role="nav" style={{ color: colors.actionPrimary, textDecorationLine: "underline" }}>
                {ONBOARDING_DISCOVERY_COPY.rulesLink}
              </AppText>
            </Pressable>
            <AppText role="nav" secondary>
              {ONBOARDING_DISCOVERY_COPY.rulesSuffix}
            </AppText>
          </View>
          </View>
        </View>
      </Reanimated.View>

      <FocusSheet modal={false} open={rulesOpen} title={ONBOARDING_DISCOVERY_COPY.rulesTitle} onClose={() => setRulesOpen(false)}>
        <View style={{ gap: 12 }}>
          {ONBOARDING_DISCOVERY_COPY.rulesItems.map((item) => (
            <View key={item.title} style={{ gap: 2 }}>
              <AppText role="label">{item.title}</AppText>
              <AppText role="caption" secondary>{item.body}</AppText>
            </View>
          ))}
          <FocusButton label="Got it" onPress={() => setRulesOpen(false)} />
        </View>
      </FocusSheet>
    </View>
  );
}
