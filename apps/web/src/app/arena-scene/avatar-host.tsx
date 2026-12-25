"use client";

import { useEffect, useState } from "react";
import { parseAvatarRecipe, type AvatarRecipe } from "@fitness-battle/shared";
import { RacerStudio } from "@fitness-battle/pursuit/racer";
import { postToNativeWebView } from "@/lib/embed-host-bridge";

function send(data: object) {
  postToNativeWebView(JSON.stringify(data));
}

export function AvatarHost() {
  const [initialRecipe, setInitialRecipe] = useState<AvatarRecipe | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    function receive(event: MessageEvent) {
      let data = event.data;
      try {
        if (typeof data === "string") data = JSON.parse(data);
      } catch {
        return;
      }
      if (!data || data.type !== "avatar-init") return;
      setInitialRecipe(parseAvatarRecipe(data.recipe));
      setReady(true);
    }
    window.addEventListener("message", receive);
    send({ type: "avatar-ready" });
    return () => window.removeEventListener("message", receive);
  }, []);

  if (!ready) {
    return (
      <div style={{ height: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: "#eef1ec", color: "#4e5854", fontFamily: "system-ui, sans-serif", fontSize: 14 }}>
        Preparing your 3D racer…
      </div>
    );
  }

  return (
    <RacerStudio
      initialRecipe={initialRecipe}
      assetsBaseUrl="/avatar"
      onSave={(payload) => send({ type: "avatar-save", ...payload })}
      onCancel={() => send({ type: "avatar-cancel" })}
      onUnavailable={() => send({ type: "avatar-unavailable" })}
    />
  );
}
