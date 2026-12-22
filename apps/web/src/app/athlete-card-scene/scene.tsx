"use client";

import { useEffect, useState } from "react";
import { parseAthleteCardMessage } from "@fitness-battle/shared";
import { AthleteCrest } from "@/features/athlete-card/athlete-crest";
import { signalEmbedHost } from "@/lib/embed-host-bridge";
import { appearanceVariables } from "@/theme/app-colors";

function parentOrigin() { try { return new URL(document.referrer).origin; } catch { return null; } }

/** Receives presentation data in memory; no identity, records or tokens in URLs. */
export function AthleteCardScene() {
  const [message, setMessage] = useState<ReturnType<typeof parseAthleteCardMessage>>(null);
  useEffect(() => {
    function receive(event: MessageEvent) {
      const origin = parentOrigin();
      if (window.parent !== window && (event.source !== window.parent || (origin && event.origin !== origin))) return;
      try {
        const next = parseAthleteCardMessage(typeof event.data === "string" ? JSON.parse(event.data) : event.data);
        if (next) setMessage(next);
      } catch { /* Ignore malformed bridge input. */ }
    }
    window.addEventListener("message", receive);
    // Readiness acknowledgements contain no account data.
    signalEmbedHost("athlete-card-ready", parentOrigin() ?? "*");
    return () => window.removeEventListener("message", receive);
  }, []);
  useEffect(() => {
    if (message) signalEmbedHost("athlete-card-rendered", parentOrigin() ?? "*");
  }, [message]);
  return <main style={{ ...appearanceVariables(message?.appearance ?? "system"), minHeight: "100dvh", background: "transparent", padding: "0 2.5%", overflow: "hidden" }}>
    <style>{"html,body { background: transparent !important; }"}</style>
    {message ? <AthleteCrest model={message.model} active={message.active} /> : null}
  </main>;
}