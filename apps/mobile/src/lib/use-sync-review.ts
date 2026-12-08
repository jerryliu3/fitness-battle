import { AppState } from "react-native";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  competeNow,
  dayKey,
  changedTodaySync,
  changedSyncActivities,
  countsOnTrack,
  planSyncReview,
  reduceCompete,
  selectedSyncActions,
  weeklyPeriodBounds,
  type Action,
  type Activity,
  type CompeteState,
  type SportId,
  type SyncReviewReceipt,
} from "@fitness-battle/shared";
/** Account-scoped, memory-only recap. Closing applies it; startup compares durable ingest with the account cache. */
export function useSyncReviewGate(
  raw: (action: Action) => void,
  state: CompeteState | null,
  account: string | null,
  blocked: MutableRefObject<boolean>,
  onApply?: (next: CompeteState, quiet?: boolean) => void,
) {
  const current = useRef({ raw, state, account, onApply });
  current.current = { raw, state, account, onApply };
  const owner = useRef(account),
    batch = useRef(0),
    pending = useRef<{ receipt: SyncReviewReceipt; actions: Action[]; beforeApply?: () => void; deferred?: boolean } | null>(
      null,
    );
  const [receipt, setReceipt] = useState<SyncReviewReceipt | null>(null);
  const [waitingAccount, setWaitingAccount] = useState<string | null>(null);
  if (owner.current !== account) {
    owner.current = account;
    pending.current = null;
    batch.current = 0;
    blocked.current = false;
  }
  useEffect(() => {
    setReceipt(null);
    setWaitingAccount(null);
  }, [account]);
  const finish = useCallback((selected?: readonly string[], quiet = false) => {
    const value = pending.current;
    pending.current = null;
    blocked.current = false;
    setReceipt(null);
    setWaitingAccount(null);
    if (!value || value.receipt.account !== current.current.account) return;
    if (selected && selected.length === 0) return;
    value.beforeApply?.();
    const actions = selected ? selectedSyncActions(value.actions, selected) : value.actions;
    const before = current.current.state;
    if (before) current.current.onApply?.(actions.reduce(reduceCompete, before), quiet);
    actions.forEach((a) => current.current.raw(a));
    return value.receipt.preview
      ? undefined
      : (value.receipt.activities.find((a) =>
          current.current.state?.ratings.some(
            (r) => r.sport === a.sport && r.optedIn,
          ),
        )?.sport as SportId | undefined);
  }, [blocked]);
  const present = useCallback((forAccount: string) => {
    const value = pending.current;
    if (!value?.deferred || value.receipt.account !== forAccount || current.current.account !== forAccount || batch.current > 0) return;
    value.deferred = false;
    blocked.current = value.actions.length > 0;
    setWaitingAccount(null);
    setReceipt({ ...value.receipt });
  }, [blocked]);
  const flushExpired = useCallback(() => {
    const value = pending.current;
    if (
      value &&
      current.current.state &&
      value.receipt.day !== dayKey(competeNow(current.current.state))
    )
      finish(undefined, true);
  }, [finish]);
  useEffect(() => {
    if (!receipt && !waitingAccount) return;
    const timer = setInterval(flushExpired, 10000);
    return () => clearInterval(timer);
  }, [receipt, waitingAccount, flushExpired]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "active") flushExpired();
    });
    return () => listener.remove();
  }, [flushExpired]);
  const dispatch = useCallback(
    (action: Action) => {
      const c = current.current;
      if (action.accountId && action.accountId !== c.account) return;
      if (!c.state) {
        c.raw(action);
        return;
      }
      const normalized = c.account && !action.accountId ? { ...action, accountId: c.account } : action;
      const plan = planSyncReview(normalized, c.state);
      if (plan.immediate.syncPresentation === "quiet" || plan.preview) c.onApply?.(reduceCompete(c.state, plan.immediate), true);
      c.raw(plan.immediate);
      if (!plan.activities.length) return;
      const previous = pending.current;
      if (plan.preview && previous && !previous.receipt.preview) return;
      const all = [
        ...(previous?.receipt.preview && !plan.preview
          ? []
          : (previous?.receipt.activities ?? [])),
        ...plan.activities,
      ];
      const activities = [...new Map(all.map((a) => [a.id, a])).values()];
      const actions = [
        ...(previous?.actions ?? []),
        ...(plan.deferred ? [plan.deferred] : []),
      ];
      pending.current = {
        receipt: {
          account: c.account,
          day: dayKey(competeNow(c.state)),
          activities,
          preview: !actions.length,
        },
        actions,
        deferred: previous?.receipt.preview ? undefined : previous?.deferred,
      };
      blocked.current = !!actions.length;
      if (batch.current === 0 && !pending.current.deferred) setReceipt({ ...pending.current.receipt });
    },
    [blocked],
  );
  const begin = useCallback((forAccount?: string) => {
    if (forAccount && forAccount !== current.current.account) return;
    batch.current++;
  }, []);
  const end = useCallback((forAccount?: string, defer = false) => {
    if (forAccount && forAccount !== current.current.account) return;
    batch.current = Math.max(0, batch.current - 1);
    const value = pending.current;
    if (batch.current > 0 || !value) return;
    if (defer && !value.receipt.preview && value.deferred !== false) {
      value.deferred = true;
      setWaitingAccount(value.receipt.account);
    } else if (!value.deferred) {
      setReceipt({ ...value.receipt });
    }
  }, []);
  const preview = useCallback(() => {
    const c = current.current;
    if (!c.state || pending.current?.actions.length) return;
    const now = competeNow(c.state);
    const activities = changedTodaySync(c.state.activities, [], now);
    pending.current = {
      receipt: {
        account: c.account,
        day: dayKey(now),
        activities,
        preview: true,
      },
      actions: [],
    };
    setReceipt({ ...pending.current.receipt });
  }, []);
  const stage = (activities: Activity[], actions: Action[], beforeApply?: () => void, forState?: CompeteState, deferred = false) => {
    const c = current.current;
    const source = forState ?? c.state;
    if (!source) return;
    pending.current = { receipt: { account: c.account, day: dayKey(competeNow(source)), activities, preview: false }, actions, beforeApply, deferred };
    blocked.current = !deferred && actions.length > 0;
    setWaitingAccount(deferred ? c.account : null);
    if (!deferred) setReceipt({ ...pending.current.receipt });
  };
  const holdRemote = (next: CompeteState, known = current.current.state, defer = false, skip = false): CompeteState => {
    const c = current.current;
    const previous = pending.current;
    if (!known || (previous && !previous.deferred) || (skip && !previous)) return next;
    const deferred = defer || Boolean(previous?.deferred);
    const now = competeNow(next);
    const weekStart = weeklyPeriodBounds(now).startsAt.getTime();
    // Settled recaps need persisted workouts as soon as the account snapshot loads.
    const activities = changedSyncActivities(next.activities, known.activities, now).filter(a =>
      Date.parse(a.startedAt) >= weekStart && countsOnTrack(a, "open") && a.source !== "manual" && a.source !== "history",
    );
    if (!activities.length) {
      if (pending.current?.deferred) {
        pending.current = null;
        setWaitingAccount(null);
      }
      return next;
    }
    const actions: Action[] = [...new Set(activities.map(a => a.source))].filter((provider): provider is NonNullable<Action["provider"]> => provider !== "manual" && provider !== "history").map(provider => ({
      type: "apply-sync", provider, accountId: c.account ?? undefined, now: now.toISOString(), activities: activities.filter(a => a.source === provider),
    }));
    stage(activities, actions, undefined, next, deferred);
    if (previous && pending.current) pending.current.receipt.day = previous.receipt.day;
    const held = new Set(activities.map(a => a.id));
    return { ...next, activities: [...next.activities.filter(a => !held.has(a.id)), ...known.activities.filter(a => held.has(a.id))] };
  };
  return {
    dispatch,
    stage,
    holdRemote,
    preview,
    receipt: receipt?.account === account ? receipt : null,
    waiting: waitingAccount !== null && waitingAccount === account,
    present,
    finish,
    begin,
    end,
    flushExpired,
    reset: () => { pending.current = null; blocked.current = false; batch.current = 0; setReceipt(null); setWaitingAccount(null); },
  };
}
