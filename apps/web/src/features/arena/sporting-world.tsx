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
  onSelectPin,
}: {
  model: SportingWorldModel;
  selectedPinId: string;
  focusRequest?: number;
  embeddedHeight?: number;
  onSelectPin: (pin: SportingWorldPin, source: "tap" | "auto") => void;
}) {
  const dark = useAppearanceMode() === "dark";
  const [zoom, setZoom] = useState<number>(SPORTING_WORLD_ZOOM.earth);
  const activePin = model.pins.find((p) => p.id === selectedPinId) ?? model.pins[0];
  const canRenderGlobe = Boolean(webEnv.mapboxAccessToken);

  const handlePinEvent = (pinId: string, source: "tap" | "auto") => {
    const pin = model.pins.find((p) => p.id === pinId);
    if (pin) onSelectPin(pin, source);
  };

  return (
    <section className="sporting-world-section" aria-label="World competition globe" style={embeddedHeight ? { margin: 0 } : undefined}>
      <div className="sporting-world-stage" style={embeddedHeight ? { height: embeddedHeight, minHeight: embeddedHeight } : undefined}>
        {canRenderGlobe && activePin ? (
          <GlobeCanvas
            pins={model.pins}
            selectedId={activePin.id}
            highlightedId={activePin.id}
            focusRequest={focusRequest}
            zoom={zoom}
            dark={dark}
            onSelectPin={(id) => handlePinEvent(id, "tap")}
            onAutoSelectPin={(id) => handlePinEvent(id, "auto")}
            onZoomChange={setZoom}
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
