"use client";

import { useState } from "react";
import { BootSplash } from "@/shell/boot-splash";
import { SplitRevealSplash } from "@/shell/split-reveal-splash";
import type { BootSplashVariant } from "@fitness-battle/shared/boot";

const variants = [
  ["split", "Split Reveal"],
  ["logo-race", "Over / taek"],
  ["ember", "Ember"],
] as const;

export function LoadingStudy() {
  const [variant, setVariant] = useState<BootSplashVariant | "split">("split");
  const [replay, setReplay] = useState(0);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(false);
  function restart(next = variant) {
    setVariant(next);
    setReplay(value => value + 1);
    setReady(false);
    setDone(false);
  }
  return <main>
    <div style={{ position: "fixed", top: 16, left: 16, zIndex: 1, display: "flex", gap: 12, flexWrap: "wrap" }}>
      {variants.map(([value, label]) => (
        <button key={value} type="button" aria-pressed={variant === value} onClick={() => restart(value)}>{label}</button>
      ))}
      <button type="button" onClick={() => restart()}>Replay</button>
      {variant === "split" && <button type="button" disabled={ready} onClick={() => setReady(true)}>Finish loading</button>}
    </div>
    {variant === "split" ? (
      <div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center" }}>
        <h1>Home</h1>
        {!done && <SplitRevealSplash key={replay} ready={ready} onComplete={() => setDone(true)} />}
      </div>
    ) : (
      <BootSplash key={replay} variant={variant} waiting={done} onAnimationComplete={() => setDone(true)} />
    )}
  </main>;
}
