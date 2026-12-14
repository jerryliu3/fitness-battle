import { type ComponentRef, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSharedValue, type SharedValue } from "react-native-reanimated";
import {
  buildSportingWorldModel,
  competeNow,
  competitionCourseWindow,
  SHELL_SPACING,
  SPORTING_WORLD_ZOOM,
  sportingWorldCtaLabel,
  sportingWorldEarthZoom,
  weeklyPeriodBounds,
  weeklyEventOptedIn,
  type CompeteEvent,
  type CompeteState,
} from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { mobileEnv } from "../lib/env";
import { playCue } from "../lib/haptics";
import { cardElevationStyle, useThemeColors } from "../theme";
import { MedalGoldFill } from "../ui/medal-gold-fill";
import { AppText } from "../ui/section";
import { useReducedMotion } from "../ui/use-reduced-motion";
import { nativeCourseMapAvailable } from "./deferred-course-map";
import { useCompetitionCourse } from "./use-competition-course";

const NativeGlobeModule = nativeCourseMapAvailable
  ? (require("./sporting-world-globe").default as typeof import("./sporting-world-globe").default)
  : null;

export function SportingWorld({
  state,
  scrollY,
  gestureBlocked,
  blockedBounds,
  onOpenEvent,
}: {
  state: CompeteState;
  scrollY?: SharedValue<number>;
  gestureBlocked?: SharedValue<boolean>;
  blockedBounds?: SharedValue<{ baseTop: number; height: number }>;
  onOpenEvent: (event: CompeteEvent, registered: boolean) => void;
}) {
  const c = useThemeColors();
  const { width: windowWidth } = useWindowDimensions();
  const reduced = useReducedMotion();
  const stageRef = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => () => {
    if (gestureBlocked) gestureBlocked.value = false;
  }, [gestureBlocked]);
  const globeTouchGuard = useMemo(
    () =>
      Gesture.Manual()
        .cancelsTouchesInView(false)
        .shouldCancelWhenOutside(false)
        .onTouchesDown(() => {
          "worklet";
          if (gestureBlocked) gestureBlocked.value = true;
        })
        .onTouchesUp((event) => {
          "worklet";
          if (gestureBlocked && event.numberOfTouches === 0) {
            gestureBlocked.value = false;
          }
        })
        .onTouchesCancelled(() => {
          "worklet";
          if (gestureBlocked) gestureBlocked.value = false;
        })
        .onFinalize(() => {
          "worklet";
          if (gestureBlocked) gestureBlocked.value = false;
        }),
    [gestureBlocked],
  );
  const { offlineMode } = useAuth();
  const { debugActive } = useCompeteStore();
  const now = useMemo(() => competeNow(state), [state]);

  const runWindow = competitionCourseWindow(state, now, "running");
  const cycleWindow = competitionCourseWindow(state, now, "cycling");
  const walkWindow = competitionCourseWindow(state, now, "walking");
  const strengthWindow = competitionCourseWindow(state, now, "strength");
  const sleepWindow = weeklyPeriodBounds(now);
  const sleepStart = sleepWindow.startsAt.toISOString();
  const sleepEnd = sleepWindow.endsAt.toISOString();
  const { course: runCourse } = useCompetitionCourse("running", runWindow.startsAt.toISOString(), runWindow.endsAt.toISOString(), Boolean(debugActive), weeklyEventOptedIn(state, "running"));
  const { course: cycleCourse } = useCompetitionCourse("cycling", cycleWindow.startsAt.toISOString(), cycleWindow.endsAt.toISOString(), Boolean(debugActive), weeklyEventOptedIn(state, "cycling"));
  const { course: walkCourse } = useCompetitionCourse("walking", walkWindow.startsAt.toISOString(), walkWindow.endsAt.toISOString(), Boolean(debugActive), weeklyEventOptedIn(state, "walking"));
  const { course: strengthCourse } = useCompetitionCourse("strength", strengthWindow.startsAt.toISOString(), strengthWindow.endsAt.toISOString(), Boolean(debugActive), weeklyEventOptedIn(state, "strength"));
  const { course: sleepCourse } = useCompetitionCourse("sleep", sleepStart, sleepEnd, Boolean(debugActive), weeklyEventOptedIn(state, "sleep"));

  const model = useMemo(
    () => buildSportingWorldModel(state, now, {
      running: runCourse,
      cycling: cycleCourse,
      walking: walkCourse,
      strength: strengthCourse,
      sleep: sleepCourse,
    }),
    [state, now, runCourse, cycleCourse, walkCourse, strengthCourse, sleepCourse],
  );
  const [selectedId, setSelectedId] = useState(model.defaultSelectedId);
  const [focusRequest, setFocusRequest] = useState(0);
  const prevDefaultIdRef = useRef(model.defaultSelectedId);
  useEffect(() => {
    if (model.defaultSelectedId !== prevDefaultIdRef.current) {
      if (selectedId === prevDefaultIdRef.current) {
        setSelectedId(model.defaultSelectedId);
      }
      prevDefaultIdRef.current = model.defaultSelectedId;
    }
  }, [model.defaultSelectedId, selectedId]);

  const earthZoom = sportingWorldEarthZoom(Math.round(windowWidth * 0.92));
  const [zoom, setZoom] = useState<number>(earthZoom);
  const userInteractedZoomRef = useRef(false);
  useEffect(() => {
    if (!userInteractedZoomRef.current) setZoom(earthZoom);
  }, [earthZoom]);

  const selected =
    model.pins.find((p) => p.id === selectedId) ??
    model.pins.find((p) => p.id === model.defaultSelectedId) ??
    model.pins[0]!;

  const canRenderGlobe =
    Boolean(NativeGlobeModule) && Boolean(mobileEnv.mapboxAccessToken) && !offlineMode;
  const ctaLabel = sportingWorldCtaLabel(zoom, selected);

  function handlePrimaryAction() {
    if (zoom < SPORTING_WORLD_ZOOM.ctaThreshold) {
      userInteractedZoomRef.current = true;
      setZoom(SPORTING_WORLD_ZOOM.zoomInTarget);
      setFocusRequest((v) => v + 1);
      return;
    }
    onOpenEvent(selected.sport, selected.registered);
  }

  const NativeGlobe = canRenderGlobe ? NativeGlobeModule : null;
  const stageHeight = Math.round(Math.min(420, Math.max(320, windowWidth * 0.96)));
  const measureStageBounds = () => {
    stageRef.current?.measureInWindow((_x, y, _w, h) => {
      if (blockedBounds && h > 0) {
        blockedBounds.value = { baseTop: y + (scrollY?.value ?? 0), height: h };
      }
    });
  };
  useEffect(() => {
    if (typeof requestAnimationFrame !== "function") {
      measureStageBounds();
      return;
    }
    const id = requestAnimationFrame(measureStageBounds);
    return () => cancelAnimationFrame(id);
  }, [stageHeight]);
  const handleSelectCity = (id: string) => {
    if (id !== selected.id) {
      void playCue("selection");
    }
    setSelectedId(id);
  };

  return (
    <View style={{ gap: 10 }}>
      <View
        ref={stageRef}
        onLayout={measureStageBounds}
        style={{
          marginHorizontal: -SHELL_SPACING.page,
          height: stageHeight,
          position: "relative",
          backgroundColor: "transparent",
        }}
      >
        {NativeGlobe ? (
          <GestureDetector gesture={globeTouchGuard}>
            <View
              onTouchEnd={() => {
                if (gestureBlocked) gestureBlocked.value = false;
              }}
              onTouchCancel={() => {
                if (gestureBlocked) gestureBlocked.value = false;
              }}
              style={{ flex: 1, backgroundColor: "transparent" }}
            >
              <NativeGlobe
                pins={model.pins}
                selectedId={selected.id}
                zoom={zoom}
                earthZoom={earthZoom}
                scrollY={reduced ? undefined : scrollY}
                focusRequest={focusRequest}
                onMapGestureBegin={() => {
                  if (gestureBlocked) gestureBlocked.value = false;
                }}
                onSelectPin={(id) => {
                  handleSelectCity(id);
                  setFocusRequest((v) => v + 1);
                }}
                onAutoSelectPin={handleSelectCity}
                onZoomChange={(nextZoom, fromUserGesture) => {
                  if (fromUserGesture) userInteractedZoomRef.current = true;
                  setZoom(nextZoom);
                }}
              />
            </View>
          </GestureDetector>
        ) : (
          <View style={{ flex: 1, backgroundColor: "transparent" }}>
            <View
              style={{
                flex: 1,
                padding: 16,
                justifyContent: "center",
                alignItems: "center",
                gap: 12,
              }}
            >
              <View
                style={{
                  width: 140,
                  height: 140,
                  borderRadius: 70,
                  borderWidth: 1.5,
                  borderColor: c.podiumGold,
                  backgroundColor: c.soft,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: 10,
                }}
              >
                <AppText role="label" style={{ textAlign: "center" }}>
                  {selected.shortLabel}
                </AppText>
                <AppText role="caption" secondary>
                  {selected.coordinate[1].toFixed(1)}°, {selected.coordinate[0].toFixed(1)}°
                </AppText>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
                {model.pins.map((pin) => {
                  const active = pin.id === selected.id;
                  return (
                    <Pressable
                      key={pin.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => handleSelectCity(pin.id)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: active ? c.podiumGold : c.line,
                        backgroundColor: active ? c.actionSoft : c.paper,
                      }}
                    >
                      <AppText role="caption">{pin.shortLabel}</AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        )}
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 14,
          borderRadius: 16,
          backgroundColor: c.card,
          borderWidth: 1,
          borderColor: c.line,
          ...cardElevationStyle(c),
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <AppText role="caption" secondary numberOfLines={1}>
            {selected.status ? `${selected.sportName} · ${selected.status}` : selected.sportName}
          </AppText>
          <AppText role="row" numberOfLines={1}>
            {selected.location}
          </AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${ctaLabel.replace(" ›", "")} for ${selected.location}`}
          onPress={handlePrimaryAction}
          style={({ pressed }) => ({
            minHeight: 40,
            paddingHorizontal: 18,
            borderRadius: 999,
            backgroundColor: c.actionPrimary,
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <MedalGoldFill radius={999} />
          <AppText role="label" style={{ color: c.textOnAction }}>
            {ctaLabel}
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}
