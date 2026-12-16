"use client";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

const Context = createContext<{
  focusAthleteId: string | null | undefined;
  setFocusAthleteId: (id: string | null) => void;
} | null>(null);

/** Lets immersive field selection drive replay scrubber gain/loss ticks per athlete. */
export function ReplayFocusProvider({ children }: { children: ReactNode }) {
  const [focusAthleteId, setFocusAthleteId] = useState<string | null | undefined>(undefined);
  const value = useMemo(() => ({ focusAthleteId, setFocusAthleteId }), [focusAthleteId]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useReplayFocusAthleteId() {
  return useContext(Context)?.focusAthleteId;
}

export function useSetReplayFocusAthleteId() {
  return useContext(Context)?.setFocusAthleteId ?? (() => {});
}