"use client";
import { useCallback, useEffect, useState } from "react";
import {
  parseReplaySkipDeadspots,
  REPLAY_SKIP_DEADSPOTS_DEFAULT,
  REPLAY_SKIP_DEADSPOTS_STORAGE_KEY,
} from "@fitness-battle/shared";

let cached = REPLAY_SKIP_DEADSPOTS_DEFAULT;
let hydrated = false;
const listeners = new Set<(value: boolean) => void>();

function readStored(): boolean {
  if (typeof window === "undefined") return REPLAY_SKIP_DEADSPOTS_DEFAULT;
  try {
    return parseReplaySkipDeadspots(window.localStorage.getItem(REPLAY_SKIP_DEADSPOTS_STORAGE_KEY));
  } catch {
    return REPLAY_SKIP_DEADSPOTS_DEFAULT;
  }
}

function broadcast(next: boolean) {
  cached = next;
  for (const listener of listeners) listener(next);
}

export function setReplaySkipDeadspots(next: boolean | ((current: boolean) => boolean)) {
  hydrated = true;
  const resolved = typeof next === "function" ? next(cached) : next;
  if (resolved === cached) return;
  broadcast(resolved);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(REPLAY_SKIP_DEADSPOTS_STORAGE_KEY, resolved ? "1" : "0");
    } catch {
      // Storage optional.
    }
  }
}

export function useReplaySkipDeadspots() {
  const [value, setValue] = useState<boolean>(cached);

  useEffect(() => {
    listeners.add(setValue);
    if (!hydrated && typeof window !== "undefined") {
      hydrated = true;
      const stored = readStored();
      if (stored !== cached) broadcast(stored);
    } else if (value !== cached) {
      setValue(cached);
    }
    return () => {
      listeners.delete(setValue);
    };
  }, []);

  const update = useCallback((next: boolean | ((current: boolean) => boolean)) => setReplaySkipDeadspots(next), []);
  return [value, update] as const;
}

export function resetReplaySkipDeadspotsForTest(next = REPLAY_SKIP_DEADSPOTS_DEFAULT) {
  hydrated = true;
  broadcast(next);
}
