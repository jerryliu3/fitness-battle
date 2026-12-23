"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import {
  SPORTING_WORLD_ZOOM,
  type SportingWorldModel,
  type SportingWorldPin,
} from "@fitness-battle/shared";
import { webEnv } from "@/lib/env";
import { useAppearanceMode } from "@/theme/appearance-provider";
import { AppHeading, AppText } from "@/ui/section";

const GlobeCanvas = dynamic(() => import("./sporting-world-globe"), {
  ssr: false,
  loading: () => <div className="sporting-world-loading" aria-hidden="true" />,
});

export function SportingWorld({
  model,
  selectedPinId,
  focusRequest = 0,
  embeddedHeight,
  zoomScale = 1,
  zoomOverride,
  cameraDurationMs = 360,
  animationMode = "easeTo",
  lightPins = false,
  dark: darkOverride,
  paddingTop = 0,
  paddingBottom = 0,
  interactive = true,
  autoSpin = false,
  spinLatitude = 26,
  onMapGestureBegin,
  onSelectPin,
}: {
  model: SportingWorldModel;
  selectedPinId: string;
  focusRequest?: number;
  embeddedHeight?: number;
  zoomScale?: number;
  zoomOverride?: number;
  cameraDurationMs?: number;
  animationMode?: "easeTo" | "flyTo";
  lightPins?: boolean;
  dark?: boolean;
  paddingTop?: number;
  paddingBottom?: number;
  interactive?: boolean;
  autoSpin?: boolean;
  spinLatitude?: number;
  onMapGestureBegin?: () => void;
  onSelectPin: (pin: SportingWorldPin, source: "tap" | "auto") => void;
}) {
  const appearanceDark = useAppearanceMode() === "dark";
  const dark = darkOverride ?? appearanceDark;
  const [baseZoom, setBaseZoom] = useState<number>(SPORTING_WORLD_ZOOM.earth);
  const zoom = zoomOverride ?? Number((baseZoom + Math.log2(Math.max(0.5, zoomScale))).toFixed(2));
  const activePin = model.pins.find((p) => p.id === selectedPinId) ?? model.pins[0];
  const canRenderGlobe = Boolean(webEnv.mapboxAccessToken);

  const handlePinEvent = (pinId: string, source: "tap" | "auto") => {
    const pin = model.pins.find((p) => p.id === pinId);
    if (pin) onSelectPin(pin, source);
  };

  return (
    <section
      className="sporting-world-section"
      aria-label="World competition globe"
      style={{
        ...(embeddedHeight ? { margin: 0 } : undefined),
        pointerEvents: interactive ? undefined : "none",
      }}
    >
      <div className="sporting-world-stage" style={embeddedHeight ? { height: embeddedHeight, minHeight: embeddedHeight } : undefined}>
        {canRenderGlobe && activePin ? (
          <GlobeCanvas
            pins={model.pins}
            selectedId={activePin.id}
            highlightedId={activePin.id}
            focusRequest={focusRequest}
            zoom={zoom}
            cameraDurationMs={cameraDurationMs}
            animationMode={animationMode}
            lightPins={lightPins}
            paddingTop={paddingTop}
            paddingBottom={paddingBottom}
            interactive={interactive}
            autoSpin={autoSpin}
            showAllPinLabels={autoSpin}
            spinLatitude={spinLatitude}
            dark={dark}
            onMapGestureBegin={onMapGestureBegin}
            onSelectPin={(id) => handlePinEvent(id, "tap")}
            onAutoSelectPin={(id) => handlePinEvent(id, "auto")}
            onZoomChange={(next) => {
              if (zoomOverride === undefined && zoomScale === 1) setBaseZoom(next);
            }}
          />
        ) : activePin ? (
          <div className="sporting-world-fallback">
            <div className="sporting-world-orb">
              <AppText role="caption" secondary>
                {activePin.kind === "special" ? "Special event" : activePin.sportName}
              </AppText>
              <AppHeading role="label">{activePin.shortLabel}</AppHeading>
            </div>
            <AppText role="caption" secondary>
              {activePin.sportName} · {activePin.location}
            </AppText>
            <div className="sporting-world-chips">
              {model.pins.map((pin) => (
                <button
                  key={pin.id}
                  type="button"
                  className="sporting-world-chip"
                  data-selected={pin.id === activePin.id}
                  aria-label={`${pin.kind === "special" ? `★ ${pin.shortLabel}` : pin.shortLabel}, ${pin.sportName}`}
                  onClick={() => handlePinEvent(pin.id, "tap")}
                >
                  <AppText role="caption">{pin.kind === "special" ? `★ ${pin.shortLabel}` : pin.shortLabel}</AppText>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
