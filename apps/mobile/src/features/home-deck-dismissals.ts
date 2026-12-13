import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  dismissHomeDeckCard,
  homeDeckDismissStorageKey,
  parseDismissedInsights,
  restoreHomeDeckCard,
  serializeDismissedInsights,
  type HomeDeckCard,
  type HomeDeckDismissalRecord,
} from "@fitness-battle/shared";
import { useCallback, useEffect, useRef, useState } from "react";

const memoryDismissed = new Map<string, HomeDeckDismissalRecord[]>();
const subscribers = new Map<string, Set<() => void>>();

function notifyKey(storageKey: string) {
  const subs = subscribers.get(storageKey);
  if (!subs) return;
  for (const listener of subs) listener();
}

export function clearMemoryHomeDeckDismissals() {
  memoryDismissed.clear();
}

export function useHomeDeckDismissals(accountKey: string) {
  const storageKey = homeDeckDismissStorageKey(accountKey);
  const [dismissals, setDismissals] = useState<HomeDeckDismissalRecord[]>(
    () => memoryDismissed.get(storageKey) ?? [],
  );
  const [loaded, setLoaded] = useState(() => memoryDismissed.has(storageKey));
  const revisionRef = useRef(0);

  useEffect(() => {
    let alive = true;
    const readRevision = revisionRef.current;
    const syncFromMemory = () => {
      if (!alive) return;
      setDismissals(memoryDismissed.get(storageKey) ?? []);
      setLoaded(memoryDismissed.has(storageKey));
    };

    let subs = subscribers.get(storageKey);
    if (!subs) {
      subs = new Set();
      subscribers.set(storageKey, subs);
    }
    subs.add(syncFromMemory);

    const cached = memoryDismissed.get(storageKey);
    if (cached) {
      setDismissals(cached);
      setLoaded(true);
    } else {
      setLoaded(false);
    }

    void AsyncStorage.getItem(storageKey)
      .catch(() => null)
      .then((raw) => {
        if (!alive || revisionRef.current !== readRevision) return;
        const parsed = parseDismissedInsights(raw);
        if (parsed.length > 0 || !memoryDismissed.has(storageKey)) {
          memoryDismissed.set(storageKey, parsed);
          setDismissals(parsed);
        }
        setLoaded(true);
      });

    return () => {
      alive = false;
      subs?.delete(syncFromMemory);
      if (subs && subs.size === 0) subscribers.delete(storageKey);
    };
  }, [storageKey]);

  const save = useCallback(
    (next: HomeDeckDismissalRecord[]) => {
      revisionRef.current++;
      memoryDismissed.set(storageKey, next);
      setDismissals(next);
      setLoaded(true);
      notifyKey(storageKey);
      void AsyncStorage.setItem(storageKey, serializeDismissedInsights(next)).catch(() => {});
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

  return { storageKey, dismissals, loaded, dismissInstance, restoreInstance };
}
