import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import {
  buildSportingWorldModel,
  competeNow,
  competitionCourseWindow,
  resolveSportingWorldFocusSport,
  SPORTING_WORLD_ZOOM,
  sportingWorldCtaLabel,
  sportingWorldZoomBand,
  type CompeteState,
  type SportId,
} from "@fitness-battle/shared";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";
import { mobileEnv } from "../lib/env";
import { useThemeColors } from "../theme";
import { MedalGoldFill } from "../ui/medal-gold-fill";
import { AppText } from "../ui/section";
import { nativeCourseMapAvailable } from "./deferred-course-map";
import { useCompetitionCourse } from "./use-competition-course";

const NativeGlobeModule = nativeCourseMapAvailable
  ? (require("./sporting-world-globe").default as typeof import("./sporting-world-globe").default)
  : null;

export function SportingWorld({
  state,
  mode,
  onAllEvents,
  onOpenEvent,
}: {
  state: CompeteState;
  mode: "light" | "dark";
  onAllEvents: () => void;
  onOpenEvent: (sport: SportId, registered: boolean) => void;
}) {
  const c = useThemeColors();
  const { offlineMode } = useAuth();
  const { debugActive } = useCompeteStore();
  const now = useMemo(() => competeNow(state), [state]);
  const focusSport = resolveSportingWorldFocusSport(state);

  const previewPeriod = competitionCourseWindow(state, now, focusSport);
  const { course } = useCompetitionCourse(
    focusSport,
    previewPeriod.startsAt.toISOString(),
    previewPeriod.endsAt.toISOString(),
    Boolean(debugActive),
    true,
  );

  const model = useMemo(
    () => buildSportingWorldModel(state, now, course),
    [state, now, course],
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

  const [zoom, setZoom] = useState<number>(SPORTING_WORLD_ZOOM.earth);

  const selected =
    model.pins.find((p) => p.id === selectedId) ??
    model.pins.find((p) => p.id === model.defaultSelectedId) ??
    model.pins[0]!;

  const canRenderGlobe =
    Boolean(NativeGlobeModule) && Boolean(mobileEnv.mapboxAccessToken) && !offlineMode;
  const band = sportingWorldZoomBand(zoom);
  const ctaLabel = sportingWorldCtaLabel(zoom, selected);

  function handlePrimaryAction() {
    if (zoom < SPORTING_WORLD_ZOOM.ctaThreshold) {
      setZoom(SPORTING_WORLD_ZOOM.zoomInTarget);
      setFocusRequest((v) => v + 1);
      return;
    }
    onOpenEvent(selected.sport, selected.registered);
  }

  const NativeGlobe = canRenderGlobe ? NativeGlobeModule : null;

  return (
    <View style={{ gap: 12 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <AppText role="heading" accessibilityRole="header">
          This week’s world
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Jump to all events"
          hitSlop={8}
          onPress={onAllEvents}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <AppText role="caption" secondary>
            All events ›
          </AppText>
        </Pressable>
      </View>

      <View
        style={{
          height: 288,
          borderRadius: 20,
          overflow: "hidden",
          position: "relative",
          backgroundColor: c.paper,
        }}
      >
        {NativeGlobe ? (
          <NativeGlobe
            pins={model.pins}
            selectedId={selected.id}
            zoom={zoom}
            focusRequest={focusRequest}
            mode={mode}
            paperColor={c.paper}
            onSelectPin={(id) => {
              setSelectedId(id);
              setFocusRequest((v) => v + 1);
            }}
            onAutoSelectPin={setSelectedId}
            onZoomChange={setZoom}
          />
        ) : (
          <View
            style={{
              flex: 1,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: c.line,
              backgroundColor: c.card,
              padding: 16,
              justifyContent: "center",
              alignItems: "center",
              gap: 12,
            }}
          >
            <View
              style={{
                width: 120,
                height: 120,
                borderRadius: 60,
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
                    onPress={() => setSelectedId(pin.id)}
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
        )}

        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 10,
            top: 10,
          }}
        >
          <AppText role="caption" secondary>
            {band}
          </AppText>
        </View>

        {canRenderGlobe ? (
          <View
            style={{
              position: "absolute",
              bottom: 6,
              left: 96,
              flexDirection: "row",
              gap: 6,
              backgroundColor: mode === "dark" ? "rgba(21,23,29,0.72)" : "rgba(255,255,255,0.76)",
              borderRadius: 6,
              paddingHorizontal: 6,
              paddingVertical: 2,
            }}
          >
            {[
              { label: "© Mapbox", url: "https://www.mapbox.com/about/maps" },
              { label: "© OpenStreetMap", url: "https://www.openstreetmap.org/copyright" },
            ].map((link) => (
              <Pressable
                key={link.label}
                accessibilityRole="link"
                onPress={() => void Linking.openURL(link.url)}
              >
                <AppText role="nav" secondary>
                  {link.label}
                </AppText>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View
          style={{
            position: "absolute",
            right: 6,
            bottom: 8,
            gap: 8,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom in globe"
            onPress={() => setZoom((z) => Math.min(12, z + 1.5))}
            style={({ pressed }) => ({
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: c.card,
              borderWidth: 1,
              borderColor: c.line,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.72 : 1,
            })}
          >
            <AppText role="row">+</AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom out globe"
            onPress={() => setZoom((z) => Math.max(0.4, z - 1.5))}
            style={({ pressed }) => ({
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: c.card,
              borderWidth: 1,
              borderColor: c.line,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.72 : 1,
            })}
          >
            <AppText role="row">−</AppText>
          </Pressable>
        </View>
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
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <AppText role="caption" secondary numberOfLines={1}>
            {`${selected.sportName} · ${selected.status}`}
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
