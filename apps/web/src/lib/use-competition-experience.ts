import { useCallback, useEffect, useRef, useState } from "react";
import {
  arenaBaselineStorageKey,
  competitionMoments,
  competitionMomentSnapshots,
  competitionTrack,
  momentStorageKey,
  resolveCompetitionMoment,
  serializeArenaBaseline,
  type CompetitionMoment,
  type CompeteState,
} from "@fitness-battle/shared";

/** Root-owned event queue. Scene browsing and event acknowledgement are independent. */
export function useCompetitionExperience(
  state: CompeteState | null,
  account: string,
  read: (key: string) => string | null,
  write: (key: string, value: string) => void,
) {
  const current = useRef({ account, read, write });
  current.current = { account, read, write };
  const owner = useRef(account);
  const cache = useRef(new Map<string, string>());
  const [queue, setQueue] = useState<{ account: string; moments: CompetitionMoment[] }>({ account, moments: [] });
  if (owner.current !== account) {
    owner.current = account;
    cache.current.clear();
  }
  const observe = useCallback((next: CompeteState, quiet = false) => {
    const c = current.current;
    const readValue = (key: string) => cache.current.get(key) ?? c.read(key);
    const moments = quiet ? [] : competitionMoments(next, c.account, readValue);
    setQueue(previous => {
      const existing = (previous.account === c.account ? previous.moments : [])
        .map((moment) => (moment.id.startsWith("overtake:") ? moment : resolveCompetitionMoment(moment, next, c.account, readValue)))
        .filter((moment): moment is CompetitionMoment => moment !== null);
      const ids = new Set(existing.map(m => m.id));
      const merged = [...existing, ...moments.filter(m => !ids.has(m.id))];
      const pendingSports = new Set(merged.map(m => m.sport));
      for (const snapshot of competitionMomentSnapshots(next, c.account)) {
        if (quiet || !pendingSports.has(snapshot.sport)) {
          cache.current.set(snapshot.key, snapshot.value);
          c.write(snapshot.key, snapshot.value);
        }
      }
      return { account: c.account, moments: merged };
    });
  }, []);
  useEffect(() => { if (state) observe(state); }, [state, account, observe]);
  const prime = useCallback((baselines: Record<string, string>) => {
    cache.current.clear();
    for (const [key, value] of Object.entries(baselines)) cache.current.set(momentStorageKey(key), value);
    setQueue({ account: current.current.account, moments: [] });
  }, []);
  const clear = useCallback((next?: CompeteState) => {
    cache.current.clear();
    setQueue({ account: current.current.account, moments: [] });
    if (next) observe(next, true);
  }, [observe]);
  const acknowledge = useCallback(() => {
    const c = current.current;
    const currentMoment = queue.account === account ? queue.moments[0] : null;
    if (currentMoment?.periodStart) {
      const track = competitionTrack(currentMoment.sport);
      const key = momentStorageKey(arenaBaselineStorageKey(c.account, currentMoment.sport, track));
      const value = serializeArenaBaseline(
        currentMoment.periodStart,
        currentMoment.lanes.map((lane) => ({ id: lane.id, value: lane.value, ghost: false })),
        currentMoment.unit,
      );
      cache.current.set(key, value);
      c.write(key, value);
    }
    setQueue(previous => previous.account === current.current.account ? { ...previous, moments: previous.moments.slice(1) } : { account: current.current.account, moments: [] });
  }, [account, queue]);
  return { moment: queue.account === account ? queue.moments[0] ?? null : null, remaining: queue.account === account ? queue.moments.length : 0, observe, prime, clear, acknowledge };
}
