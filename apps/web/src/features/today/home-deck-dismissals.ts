"use client";

import {
  dismissHomeDeckCard,
  homeDeckDismissStorageKey,
  parseDismissedInsights,
  restoreHomeDeckCard,
  serializeDismissedInsights,
  type HomeDeckCard,
  type HomeDeckDismissalRecord,
} from "@fitness-battle/shared";
import { useCallback, useEffect, useState } from "react";

const memoryDismissed = new Map<string, HomeDeckDismissalRecord[]>();
const subscribers = new Map<string, Set<() => void>>();

function notifyKey(storageKey: string) {
  const subs = subscribers.get(storageKey);
  if (!subs) return;
  for (const listener of subs) listener();
}

export function useHomeDeckDismissals(accountKey: string) {
  const storageKey = homeDeckDismissStorageKey(accountKey);
  const [dismissals, setDismissals] = useState<HomeDeckDismissalRecord[]>(
    () => memoryDismissed.get(storageKey) ?? [],
  );

  useEffect(() => {
    const read = () => {
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(storageKey);
      } catch {
        // Ignore storage read failure and rely on in-memory cache.
      }
      const parsed = parseDismissedInsights(raw);
      const cached = memoryDismissed.get(storageKey);
      if (parsed.length > 0 || !cached) {
        memoryDismissed.set(storageKey, parsed);
        setDismissals(parsed);
      } else {
        setDismissals(cached);
      }
    };

    const syncFromMemory = () => setDismissals(memoryDismissed.get(storageKey) ?? []);
    let subs = subscribers.get(storageKey);
    if (!subs) {
      subs = new Set();
      subscribers.set(storageKey, subs);
    }
    subs.add(syncFromMemory);
    read();

    if (typeof window === "undefined") {
      return () => {
        subs?.delete(syncFromMemory);
        if (subs && subs.size === 0) subscribers.delete(storageKey);
      };
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey) read();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      subs?.delete(syncFromMemory);
      if (subs && subs.size === 0) subscribers.delete(storageKey);
    };
  }, [storageKey]);

  const save = useCallback(
    (next: HomeDeckDismissalRecord[]) => {
      memoryDismissed.set(storageKey, next);
      setDismissals(next);
      notifyKey(storageKey);
      try {
        localStorage.setItem(storageKey, serializeDismissedInsights(next));
      } catch {
        // In-memory fallback
      }
    },
    [storageKey],
  );

  const dismissInstance = useCallback(
    (card: Pick<HomeDeckCard, "instanceKey" | "id" | "badge" | "title">, atIso?: string) => {
      const base = memoryDismissed.get(storageKey) ?? [];
      const next = dismissHomeDeckCard(base, card, atIso);
      const record = next[next.length - 1]!;
      save(next);
      return record;
    },
    [save, storageKey],
  );

  const restoreInstance = useCallback(
    (instanceKey: string) => {
      const base = memoryDismissed.get(storageKey) ?? [];
      save(restoreHomeDeckCard(base, instanceKey));
    },
    [save, storageKey],
  );

  return { storageKey, dismissals, dismissInstance, restoreInstance };
}
