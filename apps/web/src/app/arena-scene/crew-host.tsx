"use client";

import { useEffect, useState } from "react";
import { hydrateCrewSceneRoutePaint } from "@fitness-battle/pursuit/crew/route-paint";
import { CrewScene, type CrewSceneModel } from "@fitness-battle/pursuit/crew-scene";

function send(data: object) {
  const bridge = (window as Window & { ReactNativeWebView?: { postMessage(value: string): void } }).ReactNativeWebView;
  bridge?.postMessage(JSON.stringify(data));
}

type CrewSceneWindow = Window & {
  __overtaekCrewScene?: CrewSceneModel;
};

export function CrewHost() {
  const [model, setModel] = useState<CrewSceneModel | null>(null);
  useEffect(() => {
    function receive(event: MessageEvent<CrewSceneModel>) {
      if (event.data?.type !== "crew-scene" || !Array.isArray(event.data.members)) return;
      (window as CrewSceneWindow).__overtaekCrewScene = event.data;
      setModel(hydrateCrewSceneRoutePaint(event.data));
    }
    window.addEventListener("message", receive);
    const pending = (window as CrewSceneWindow).__overtaekCrewScene;
    if (pending?.type === "crew-scene" && Array.isArray(pending.members)) {
      setModel(hydrateCrewSceneRoutePaint(pending));
    }
    send({ type: "crew-ready" });
    return () => window.removeEventListener("message", receive);
  }, []);

  return <div style={{ position: "fixed", inset: 0, background: "transparent" }}>
    <style>{`html:has(.crew-host),body:has(.crew-host){background:transparent!important;overflow:hidden}`}</style>
    <div className="crew-host">{model && <CrewScene model={model} onSelect={id => send({ type: "crew-selected", id })} onViewProfile={id => send({ type: "crew-profile", id })} onToggleComparison={() => send({ type: "crew-comparison" })} onUnavailable={() => send({ type: "crew-unavailable" })} />}</div>
  </div>;
}
