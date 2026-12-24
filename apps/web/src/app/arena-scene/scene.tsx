"use client";
import { colors as appearanceColors } from "@/theme/app-colors";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import {
  parseArenaSceneMessage,
  type ArenaSceneMessage,
} from "@fitness-battle/shared";
import { defaultLook, StrengthStadium } from "@fitness-battle/pursuit";
import { postToNativeWebView } from "@/lib/embed-host-bridge";

const Scene = dynamic(
  () => import("@fitness-battle/pursuit").then((m) => m.LivePursuit),
  { ssr: false },
);

const CrewHost = dynamic(() => import("./crew-host").then(m => m.CrewHost), { ssr: false });
const AvatarHost = dynamic(() => import("./avatar-host").then(m => m.AvatarHost), { ssr: false });
const MapAvatarHost = dynamic(() => import("./map-avatar-host").then(m => m.MapAvatarHost), { ssr: false });

export function EmbeddedArenaScene() {
  const [scene, setScene] = useState<"arena" | "crew" | "avatar" | "map" | null>(null);
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("scene");
    setScene(
      param === "crew"
        ? "crew"
        : param === "avatar"
          ? "avatar"
          : param === "map"
            ? "map"
            : "arena",
    );
  }, []);
  if (scene == null) return null;
  if (scene === "crew") return <CrewHost />;
  if (scene === "avatar") return <AvatarHost />;
  if (scene === "map") return <MapAvatarHost />;
  return <ArenaScene />;
}

/**
 * Native-only host page for Arena 3D.
 *
 * Expo web renders LivePursuit in-process (no iframe). Native WebView loads
 * this route and talks through ReactNativeWebView.postMessage / injectJavaScript
 * — never window.postMessage target origins.
 */
export function ArenaScene() {
  const [model, setModel] = useState<ArenaSceneMessage | null>(null);
  const [error, setError] = useState(false);
  const gotModel = useRef(false);

  function send(data: object) {
    postToNativeWebView(JSON.stringify(data));
  }

  useEffect(() => {
    function receive(event: MessageEvent) {
      let data = event.data;
      try {
        if (typeof data === "string") data = JSON.parse(data);
      } catch {
        return;
      }
      const next = parseArenaSceneMessage(data);
      if (!next) return;
      gotModel.current = true;
      setModel(next);
    }
    window.addEventListener("message", receive);
    send({ type: "arena-ready" });
    const retry = window.setInterval(() => {
      if (gotModel.current) {
        window.clearInterval(retry);
        return;
      }
      send({ type: "arena-ready" });
    }, 500);
    const stop = window.setTimeout(() => window.clearInterval(retry), 8000);
    return () => {
      window.removeEventListener("message", receive);
      window.clearInterval(retry);
      window.clearTimeout(stop);
    };
  }, []);

  return (
    <div
      style={{ height: "100dvh", background: appearanceColors.soft, overflow: "hidden" }}
      className="embedded-arena"
    >
      <style>{`.embedded-arena .fd-live-world{height:100dvh;min-height:100dvh}.embedded-arena .fd-world-label{background:#fffffff0;color:#282f2c;border:1px solid #e0e5dc;border-radius:10px}.embedded-arena canvas{touch-action:none}`}</style>
      {error ? (
        <p>{model?.strength ? "Stadium is unavailable." : "3D is unavailable. Switch to 2D lanes."}</p>
      ) : model ? (
        model.strength ? <StrengthStadium
          lanes={model.lanes}
          roundSeed={model.strength.roundSeed}
          referenceMax={model.strength.referenceMax}
          controlsBottom={model.strength.controlsBottom}
          selectedId={model.selected}
          onSelect={id => send({ type: "arena-selected", id })}
          onUnavailable={() => { setError(true); send({ type: "arena-unavailable" }); }}
        /> : <Scene
          runners={model.lanes
            .filter((l) => !l.ghost)
            .map((l) => ({ ...l, series: [0, l.value] }))}
          ghost={(() => {
            const g = model.lanes.find((l) => l.ghost);
            return g ? { ...g, series: [0, g.value] } : null;
          })()}
          time={1}
          extra={0}
          selected={model.selected}
          showGhost={true}
          camera="above"
          look={defaultLook}
          unit={model.unit}
          view={model.view}
          onPan={(center) => send({ type: "arena-pan", center })}
          onSelect={(id) => send({ type: "arena-selected", id })}
          onUnavailable={() => {
            setError(true);
            send({ type: "arena-unavailable" });
          }}
        />
      ) : (
        <p style={{ padding: 24, color: appearanceColors.textSecondary, fontFamily: "sans-serif" }}>
          Preparing your lanes…
        </p>
      )}
    </div>
  );
}
