import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  parseReplaySkipDeadspots,
  REPLAY_SKIP_DEADSPOTS_DEFAULT,
  REPLAY_SKIP_DEADSPOTS_STORAGE_KEY,
} from "@fitness-battle/shared";

let cached = REPLAY_SKIP_DEADSPOTS_DEFAULT;
let hydrated = false;
let writeVersion = 0;
const listeners = new Set<(value: boolean) => void>();

function broadcast(next: boolean) {
  cached = next;
  for (const listener of listeners) listener(next);
}

export function setReplaySkipDeadspots(next: boolean | ((current: boolean) => boolean)) {
  hydrated = true;
  writeVersion += 1;
  const resolved = typeof next === "function" ? next(cached) : next;
  if (resolved === cached) return;
  broadcast(resolved);
  try {
    void AsyncStorage?.setItem?.(REPLAY_SKIP_DEADSPOTS_STORAGE_KEY, resolved ? "1" : "0")?.catch(() => {});
  } catch {
    // Device storage optional.
  }
}

export function useReplaySkipDeadspots() {
  const [value, setValue] = useState<boolean>(cached);

  useEffect(() => {
    listeners.add(setValue);
    if (value !== cached) setValue(cached);
    if (!hydrated) {
      hydrated = true;
      const versionAtStart = writeVersion;
      try {
        void AsyncStorage?.getItem?.(REPLAY_SKIP_DEADSPOTS_STORAGE_KEY)
          ?.then((raw) => {
            if (versionAtStart !== writeVersion) return;
            const parsed = parseReplaySkipDeadspots(raw);
            if (parsed !== cached) broadcast(parsed);
          })
          .catch(() => {});
      } catch {
        // Device storage optional.
      }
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
  writeVersion += 1;
  broadcast(next);
}
