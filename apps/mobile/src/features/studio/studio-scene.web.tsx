import { Asset } from "expo-asset";
import { useEffect, useMemo, useRef } from "react";
import { isStudioFrame, type StudioSceneProps } from "./studio-frame";

export function StudioScene({ visual, onFrame }: StudioSceneProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const uri = useMemo(() => Asset.fromModule(require("../../../assets/studio/scene.html")).uri, []);
  const message = JSON.stringify(visual);
  function send() {
    frame.current?.contentWindow?.postMessage({ studio: JSON.parse(message) }, "*");
  }
  useEffect(send, [message]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && isStudioFrame(event.data?.studioFrame)) {
        onFrame(event.data.studioFrame);
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [onFrame]);
  return <iframe ref={frame} src={uri} onLoad={send} sandbox="allow-scripts" tabIndex={-1}
    aria-hidden title="Personal Studio" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, pointerEvents: "none" }} />;
}
