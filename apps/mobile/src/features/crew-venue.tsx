import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";
import type { CrewSceneModel } from "@fitness-battle/pursuit/crew-scene";
import { finalizeCrewSceneInjectModel } from "@fitness-battle/shared";
import { mobileEnv } from "../lib/env";
import { useSceneActive } from "../ui/use-scene-active";
import { CrewVenueGestureShell } from "../ui/crew-venue-gesture-shell";

export function crewVenueSceneUri() {
  const url = new URL("/arena-scene", mobileEnv.apiUrl);
  url.searchParams.set("scene", "crew");
  url.searchParams.set("v", "week-fill-2");
  return url.href;
}

export function allowsCrewVenueSceneRequest(requestUrl: string, uri: string) {
  if (requestUrl === "about:blank") return true;
  try {
    const expected = new URL(uri);
    const actual = new URL(requestUrl);
    return (
      actual.origin === expected.origin
      && actual.pathname === expected.pathname
      && actual.searchParams.get("scene") === "crew"
    );
  } catch {
    return false;
  }
}

export type CrewVenueProps = {
  model: CrewSceneModel;
  onSelect: (id: string | null) => void;
  onViewProfile: (id: string) => void;
  onToggleComparison: () => void;
  onUnavailable: () => void;
  onParentScrollLock?: (locked: boolean) => void;
};

export function CrewVenue({ model, onSelect, onViewProfile, onToggleComparison, onUnavailable, onParentScrollLock }: CrewVenueProps) {
  const ref = useRef<WebView<object>>(null);
  const held = useRef(false);
  const ready = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const active = useSceneActive();
  const latest = useRef({ model, onUnavailable, active });
  latest.current = { model, onUnavailable, active };
  const uri = crewVenueSceneUri();

  function inject() {
    if (!ready.current || !latest.current.active) return;
    const model = finalizeCrewSceneInjectModel(latest.current.model);
    const payload = JSON.stringify(model);
    ref.current?.injectJavaScript(
      `(()=>{const n=${payload};const p=window.__overtaekCrewScene;const v=p?{...p,...n,members:n.members??p.members}:n;window.__overtaekCrewScene=v;window.dispatchEvent(new MessageEvent('message',{data:v}));})();true;`,
    );
  }

  useEffect(() => {
    if (!active) return;
    const timeout = setTimeout(() => {
      if (!ready.current) latest.current.onUnavailable();
    }, 8000);
    return () => clearTimeout(timeout);
  }, [active]);
  useEffect(() => { inject(); }, [model, active]);
  const setScrollLock = (next: boolean) => {
    held.current = next;
    onParentScrollLock?.(next);
  };
  useEffect(() => {
    if (!active) {
      held.current = false;
      onParentScrollLock?.(false);
    }
    return () => onParentScrollLock?.(false);
  }, [active, onParentScrollLock]);

  const backdrop = model.backdrop ?? "#c4d2c4";

  return (
    <CrewVenueGestureShell style={{ height: 310, backgroundColor: backdrop }} onParentScrollLock={onParentScrollLock}>
    {!loaded && (
      <View pointerEvents="none" style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="small" />
      </View>
    )}
    <WebView
      ref={ref}
      source={{ uri }}
      onTouchStart={() => setScrollLock(true)}
      onTouchEnd={() => setScrollLock(false)}
      onTouchCancel={() => setScrollLock(false)}
      style={{ flex: 1, backgroundColor: backdrop, opacity: loaded ? 1 : 0 }}
      originWhitelist={[new URL(uri).origin]}
      cacheEnabled={false}
      onShouldStartLoadWithRequest={({ url }: { url: string }) => allowsCrewVenueSceneRequest(url, uri)}
      scrollEnabled={false}
      nestedScrollEnabled
      overScrollMode="never"
      bounces={false}
      onError={onUnavailable}
      onHttpError={onUnavailable}
      onContentProcessDidTerminate={onUnavailable}
      onLoadStart={() => { ready.current = false; setLoaded(false); }}
      onMessage={({ nativeEvent }: WebViewMessageEvent) => {
        let message: { type?: string; id?: string | null };
        try { message = JSON.parse(nativeEvent.data); } catch { return; }
        if (message?.type === "crew-ready") {
          ready.current = true;
          setLoaded(true);
          inject();
        } else if (message?.type === "crew-unavailable") onUnavailable();
        else if (message?.type === "crew-comparison") onToggleComparison();
        else if (message?.type === "crew-selected") {
          const id = message.id;
          if (id === null || (typeof id === "string" && model.members.some(member => member.id === id))) onSelect(id);
        } else if (message?.type === "crew-profile" && typeof message.id === "string" && message.id === model.selected) {
          onViewProfile(message.id);
        }
      }}
    />
    </CrewVenueGestureShell>
  );
}
