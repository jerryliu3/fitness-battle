import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseAthleteCardMessage } from "@fitness-battle/shared";
import { signalEmbedHost } from "../../lib/embed-host-bridge";
import { AthleteCrest } from "./athlete-crest";

declare const assets: Record<string, string>;

function Scene() {
  const [message, setMessage] = useState<ReturnType<typeof parseAthleteCardMessage>>(null);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (window.parent !== window && (event.source !== window.parent || event.origin !== window.origin)) return;
      const next = parseAthleteCardMessage(event.data);
      if (next) setMessage(next);
    };
    window.addEventListener("message", receive);
    signalEmbedHost("athlete-card-ready", window.origin);
    return () => window.removeEventListener("message", receive);
  }, []);
  useEffect(() => {
    if (message) signalEmbedHost("athlete-card-rendered", window.origin);
  }, [message]);
  return message && <main style={{ colorScheme: message.appearance }}>
    <AthleteCrest model={message.model} active={message.active} assets={assets} />
  </main>;
}

createRoot(document.getElementById("root")!).render(<Scene />);
