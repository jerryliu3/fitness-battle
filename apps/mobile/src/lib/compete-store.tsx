import { markLaunch } from "./launch-timing";
import { Toast } from "../ui/toast";
import { useBootOpened } from "../ui/boot-readiness";
import { playCue, playPattern } from "./haptics";
import { clubAchievements, weeklyActivityStreak, competeNow, rankForElo, sportById, trainingXpInPeriod } from "@fitness-battle/shared";
import { useCompetitionExperience } from "./use-competition-experience";
import { useSyncReviewGate } from "./use-sync-review";
import {
  applyDebugEvent,
  canAccessDebugMenu,
  isSupabaseConfigured,
  applyRemoteSnapshot,
  isCompeteAccountIntentAction,
  isCompeteSyncAction,
  accountSavePlan,
  dequeueAccountSaveWork,
  isUnsaveableBatchError,
  runAccountSaveSteps,
  serializeCompeteIntent,
  serializeCompeteSyncActions,
  arenaBaselineStorageKey,
  countedActivityIds,
  FIELD_REFRESH_MS,
  PULL_SYNC_COOLDOWN_MS,
  hasSyncUpdates,
  fieldChangeNotice,
  fieldSeenStorageKey,
  freshState,
  isCompeteState,
  migrateCompeteState,
  newCountedIds,
  primaryRevealResults,
  readSeenField,
  reduceCompete,
  rollClock,
  seedArenaBaselinesFromState,
  momentStorageKey,
  seenFieldFromState,
  SPORTS,
  type Action,
  type Activity,
  type CompeteState,
  type DebugEventId,
  type DebugEventResult,
  type FieldNotice,
  type SportId,
} from "@fitness-battle/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname, useRouter } from "expo-router";
import {
  lazy,
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, Platform, Text } from "react-native";
import {
  accountStorageKeys,
  hydrateAccountIdentity,
  saveFailure,
} from "./account-state";

import { useAuth } from "./auth";
import { mobileEnv } from "./env";
import { fetchWithTimeout } from "./fetch-with-timeout";
import { canOpenCompeteNotice } from "./navigation";
import {
  getNetworkStatus,
  isTransportError,
  reportNetworkFailure,
  reportNetworkSuccess,
  subscribeNetworkReconnect,
} from "./network";
import { supabase } from "./supabase";
import { clearApiReads, apiReadScope, invalidateApiReads } from "./api-read-cache";
import type { CompeteLoadStatus } from "@fitness-battle/shared/boot";

const SyncReview = lazy(() =>
  import("../features/sync-review").then((m) => ({ default: m.SyncReview })),
);

const STORAGE_KEY = "fb-compete-v1";
const SEEN_KEY = "fb-counted-seen";
const DIRTY_KEY = "fb-compete-dirty";

export type AccountLoadStatus = CompeteLoadStatus;

const LOCAL_OFFLINE_ACTIONS = new Set<Action["type"]>([
  "log-manual",
  "set-disposition",
  "set-units",
  "set-timezone",
  "rename",
  "set-city",
  "set-gender",
  "set-country",
  "set-avatar",
]);

interface CompeteContextValue {
  canWrite: boolean;
  canWriteLocal: boolean;
  loadStatus: AccountLoadStatus;
  state: CompeteState | null;
  accountKey: string;
  readBaselineItem: (key: string) => string | null;
  writeBaselineItem: (key: string, value: string) => void;
  dispatch: (action: Action) => void;
  previewSyncReview?: () => void;
  beginSyncReviewBatch?: (accountId?: string) => void;
  endSyncReviewBatch?: (accountId?: string, defer?: boolean) => void;
  hasPendingSyncReview: boolean;
  presentSyncReview: (accountId: string) => void;
  returnGain: number;
  clearReturn: () => void;
  fieldNotice: FieldNotice | null;
  dismissFieldNotice: () => void;
  standingsStale: boolean;
  lastSyncedAt: number | null;
  /** Persisted rhythm-hand anchor; not bumped on every network sync. */
  dialAnchorAt: number | null;
  commitDialAnchor: (atMs?: number) => void;
  homeBackgroundSyncing: boolean;
  refresh: (options?: { ifStale?: boolean; skipSyncReview?: boolean }) => Promise<boolean>;
  saveError: string | null;
  saving: boolean;
  retrySave: () => void;
  clearAccountData: (expectedId: string) => Promise<boolean>;
  debugActive?: boolean;
  triggerDebugEvent?: (event: DebugEventId) => DebugEventResult | null;
  resetDebugState?: () => void;
}

type RefreshableAuth = {
  refreshSession?: () => Promise<{
    data?: { session?: { user?: { id?: string }; access_token?: string } | null };
  }>;
};

async function refreshSessionToken(expectedUserId: string): Promise<string | null> {
  try {
    const refreshed = await (supabase.auth as RefreshableAuth).refreshSession?.();
    const session = refreshed?.data?.session;
    return session?.user?.id === expectedUserId && session.access_token
      ? session.access_token
      : null;
  } catch {
    return null;
  }
}

async function fetchCompeteWithAuthRetry(
  initialAccount: { userId: string; token: string },
  canRetry: () => boolean,
  etag?: string | null,
): Promise<Response> {
  const send = (token: string) =>
    fetchWithTimeout(`${mobileEnv.apiUrl}/api/compete`, {
      headers: {
        Authorization: `Bearer ${token}`,
        ...(etag ? { "If-None-Match": etag } : {}),
      },
    });
  const response = await send(initialAccount.token);
  if (response.status !== 401 || !canRetry()) return response;
  const refreshedToken = await refreshSessionToken(initialAccount.userId);
  return refreshedToken ? send(refreshedToken) : response;
}

async function competeAccount(preferred?: {
  userId?: string | null;
  token?: string | null;
}): Promise<{
  userId: string;
  token: string;
} | null> {
  if (preferred?.userId && preferred?.token) {
    return { userId: preferred.userId, token: preferred.token };
  }
  if (!isSupabaseConfigured(mobileEnv.supabaseUrl, mobileEnv.supabaseAnonKey)) return null;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<{ data: { session: null } }>((resolve) => {
      timer = setTimeout(() => resolve({ data: { session: null } }), 2500);
    });
    const safeSessionPromise = supabase.auth
      .getSession()
      .catch(() => ({ data: { session: null } }));
    const { data } = await Promise.race([safeSessionPromise, timeoutPromise]).finally(() => {
      if (timer) clearTimeout(timer);
    });
    const userId = data.session?.user?.id;
    const token = data.session?.access_token;
    if (!userId || !token) return null;
    return { userId, token };
  } catch {
    return null;
  }
}

const CompeteContext = createContext<CompeteContextValue | null>(null);
const CompeteOverlayContext = createContext<(() => ReactNode) | null>(null);

function SyncReviewLoadingFallback() {
  return <Text accessibilityLiveRegion="polite">Opening today’s recap…</Text>;
}

export function CompeteSyncOverlay() {
  return useContext(CompeteOverlayContext)?.() ?? null;
}

function readIds(raw: string | null): string[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.every((id) => typeof id === "string")
      ? parsed
      : null;
  } catch {
    return null;
  }
}

async function preloadBaselineCache(
  accountKey: string,
  cache: Map<string, string>,
): Promise<void> {
  const keys = SPORTS.flatMap((sport) => [
    arenaBaselineStorageKey(accountKey, sport.id, "open"),
    arenaBaselineStorageKey(accountKey, sport.id, "verified"),
  ]);
  const pairs = await AsyncStorage.multiGet([...keys, ...keys.map(momentStorageKey), `fb-overtake-seen:${accountKey}`]);
  for (const [key, value] of pairs) {
    if (value != null && !cache.has(key)) cache.set(key, value);
  }
}

export function CompeteProvider({ children, navigationReady = true, externalOverlay = false }: { children: ReactNode; navigationReady?: boolean; externalOverlay?: boolean }) {
  const bootOpened = useBootOpened();
  const navigationReadyRef = useRef(navigationReady);
  navigationReadyRef.current = navigationReady;
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const router = useRouter();
  const auth = useAuth();
  const authRef = useRef(auth);
  authRef.current = auth;
  const owner = auth.user?.id ?? null;
  // Clear before child passive effects start their new session's prefetches.
  useLayoutEffect(() => { clearApiReads(); etagRef.current = null; }, [owner, auth.offlineMode]);
  const keys = accountStorageKeys(owner);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [loadStatus, setLoadStatus] = useState<AccountLoadStatus>("loading");
  const loadReady = useRef(false);
  const hasCacheRef = useRef(false);
  const hydrationPending = useRef(true);
  const markLoadReady = (ready: boolean) => {
    loadReady.current = ready;
  };
  const lifecycle = useRef(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const saveChain = useRef<Promise<void>>(Promise.resolve());

  const [savedState, setState] = useState<CompeteState | null>(null);
  const syncReviewBlocked = useRef(false);
  const holdRemoteRef = useRef<(next: CompeteState, known?: CompeteState, defer?: boolean, skip?: boolean) => CompeteState>(next => next);
  const loadedOwnerRef = useRef<string | null | undefined>(undefined);
  const state = loadedOwnerRef.current === owner ? savedState : null;
  const [returnGain, setReturnGain] = useState(0);
  const [fieldNotice, setFieldNotice] = useState<FieldNotice | null>(null);
  const [standingsStale, setStandingsStale] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [dialAnchorAt, setDialAnchorAt] = useState<number | null>(null);
  const stateRef = useRef<CompeteState | null>(null);
  const accountRef = useRef<string | null>(owner);
  accountRef.current = owner;
  const baselineCacheRef = useRef<Map<string, string>>(new Map());
  const dirtyRef = useRef(0);
  const unsavedRef = useRef(false);
  const unitsUnsavedRef = useRef(false);
  const revisionRef = useRef<string | null>(null);
  const etagRef = useRef<string | null>(null);
  const pendingActionsRef = useRef<Action[]>([]);
  const pendingDocumentRef = useRef(false);
  const conflictRef = useRef(false);
  const [saveConflict, setSaveConflict] = useState(false);
  const [draftBackupFailed, setDraftBackupFailed] = useState(false);
  const [noticeAttempt, setNoticeAttempt] = useState(0);
  const refreshFlight = useRef<Promise<boolean> | null>(null);
  const [refreshingOwner, setRefreshingOwner] = useState<string | null>(null);
  const lastRefresh = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [debugActive, setDebugActive] = useState(false);
  const debugActiveRef = useRef(false);
  const debugStepRef = useRef(0);
  const preDebugStateRef = useRef<CompeteState | null>(null);
  const loadedAttemptTokenRef = useRef<string | null>(null);
  stateRef.current = state;

  const readBaselineItem = useCallback((key: string): string | null => {
    return baselineCacheRef.current.get(key) ?? null;
  }, []);

  const writeBaselineItem = useCallback((key: string, value: string): void => {
    baselineCacheRef.current.set(key, value);
    void AsyncStorage.setItem(key, value);
  }, []);

  const touchLastSyncedAt = useCallback(async () => {
    const at = Date.now();
    setLastSyncedAt(at);
    if (owner) await AsyncStorage.setItem(keys.lastSyncedAt, String(at));
  }, [owner, keys.lastSyncedAt]);

  const commitDialAnchor = useCallback(
    (atMs = Date.now()) => {
      setDialAnchorAt(prev => {
        if (prev != null && Math.abs(atMs - prev) < 60_000) return prev;
        if (owner) void AsyncStorage.setItem(keys.dialAnchorAt, String(atMs));
        return atMs;
      });
    },
    [owner, keys.dialAnchorAt],
  );

  useEffect(() => {
    if (auth.loading) return;
    let alive = true;
    lifecycle.current += 1;
    debugActiveRef.current = false;
    preDebugStateRef.current = null;
    setDebugActive(false);
    revisionRef.current = null;
    pendingActionsRef.current = [];
    pendingDocumentRef.current = false;
    conflictRef.current = false;
    setSaveConflict(false);
    markLoadReady(false);
    hydrationPending.current = true;
    loadedAttemptTokenRef.current = null;
    setLoadStatus("loading");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    refreshFlight.current = null;
    setRefreshingOwner(null);
    lastRefresh.current = 0;
    unsavedRef.current = false;
    unitsUnsavedRef.current = false;
    dirtyRef.current += 1;
    baselineCacheRef.current.clear();
    seenRef.current = { ids: null, ready: false, opened: false };
    setState(null);
    stateRef.current = null;
    setLastSyncedAt(null);
    setDialAnchorAt(null);
    setSaveError(null);
    setDraftBackupFailed(false);
    setSaving(false);
    savingRef.current = false;
    setFieldNotice(null);
    setReturnGain(0);
    void (async () => {
      const [raw, syncedRaw, dialAnchorRaw, dirtyRaw] = await Promise.all([
        AsyncStorage.getItem(keys.state),
        AsyncStorage.getItem(keys.lastSyncedAt),
        AsyncStorage.getItem(keys.dialAnchorAt),
        AsyncStorage.getItem(keys.dirty),
      ]);
      let next = rollClock(freshState());
      let hasCache = false;
      let syncedAt = syncedRaw ? Number(syncedRaw) : null;
      if (syncedAt != null && !Number.isFinite(syncedAt)) syncedAt = null;
      let dialAnchor =
        dialAnchorRaw != null && dialAnchorRaw !== ""
          ? Number(dialAnchorRaw)
          : syncedAt;
      if (dialAnchor != null && !Number.isFinite(dialAnchor)) dialAnchor = syncedAt;
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (isCompeteState(parsed)) {
            next = rollClock(migrateCompeteState(parsed));
            hasCache = true;
          }
        } catch {
          /* A corrupt local copy starts clean. */
        }
      }
      if (process.env.NODE_ENV === "development" && authRef.current.offlineMode && authRef.current.user?.dataOrigin === "synthetic") {
        try {
          const response = await fetchWithTimeout(`${mobileEnv.apiUrl}/api/dev/route-seed?account=${encodeURIComponent(authRef.current.user.email)}`, {}, 2500);
          const body = response.ok ? await response.json() as { activities?: Activity[] } : null;
          if (!alive || accountRef.current !== owner) return;
          const existing = new Map(next.activities.map(a => [a.id, a]));
          const incoming = (body?.activities ?? []).filter(a => a.id.startsWith("local-route-"));
          const ids = new Set(incoming.map(a => a.id));
          next = { ...next, activities: [...next.activities.filter(a => !ids.has(a.id)), ...incoming.map(a => ({ ...a, disposition: existing.get(a.id)?.disposition ?? a.disposition }))] };
        } catch { /* Optional local fixtures; ordinary offline state remains available. */ }
      }
      const dirty = hasCache && dirtyRaw === "1";
      hasCacheRef.current = hasCache;
      if (!hasCache) await AsyncStorage.removeItem(keys.dirty);
      const currentAuth = authRef.current;
      const live =
        !!currentAuth.user &&
        !currentAuth.offlineMode;
      let remoteLoaded = false;
      // Render this account's durable snapshot while validating the server revision.
      // Writes and competition reveals remain gated by loadReady until that succeeds.
      if (alive && accountRef.current === owner) {
        markLaunch(hasCache ? "account-cache-ready" : "account-cache-miss");
        // Live accounts without a cache must not publish freshState() as "local" before remote settles.
        if (hasCache || !live) {
          const cached = hydrateAccountIdentity(next, currentAuth.user, live);
          loadedOwnerRef.current = owner;
          stateRef.current = cached;
          setState(cached);
          setLastSyncedAt(syncedAt);
          setDialAnchorAt(dialAnchor);
          setLoadStatus("local");
          if (live) setStandingsStale(true);
        }
      }
      if (live) {
        try {
          loadedAttemptTokenRef.current = currentAuth.accessToken ?? null;
          let account = await competeAccount({
            userId: currentAuth.user?.id,
            token: currentAuth.accessToken,
          });
          if (!account || account.userId !== owner) {
            const refreshedToken = owner ? await refreshSessionToken(owner) : null;
            if (refreshedToken && owner) {
              account = { userId: owner, token: refreshedToken };
            }
          }
          if (!account || account.userId !== owner)
            throw new Error("session_changed");
          loadedAttemptTokenRef.current = account.token;
          const response = await fetchCompeteWithAuthRetry(
            account,
            () => alive && accountRef.current === owner,
          );
          reportNetworkSuccess();
          if (!response.ok) throw Object.assign(new Error("load_failed"), { status: response.status });
          const nextEtag = response.headers?.get("etag");
          if (nextEtag) etagRef.current = nextEtag;
          const body = await response.json();
          if (!alive || accountRef.current !== owner) return;
          const cachedRevision = await AsyncStorage.getItem(
            `${keys.state}:revision`,
          );
          if (!alive || accountRef.current !== owner) return;
          revisionRef.current = dirty
            ? cachedRevision
            : (body.updatedAt ?? null);
          if (
            dirty &&
            cachedRevision &&
            body.updatedAt &&
            cachedRevision !== body.updatedAt
          ) {
            conflictRef.current = true;
            setSaveConflict(true);
          }
          if (!dirty && body.updatedAt)
            await AsyncStorage.setItem(
              `${keys.state}:revision`,
              body.updatedAt,
            );
          if (body.state !== null && !isCompeteState(body.state))
            throw new Error("invalid_snapshot");
          const known = next;
          if (isCompeteState(body.state))
            next = applyRemoteSnapshot(
              next,
              rollClock(migrateCompeteState(body.state)),
              dirty,
              // Hydrated drafts represent a pending whole-document save, including units.
              dirty || unitsUnsavedRef.current,
            );
          // First install establishes a baseline; later launches review unseen imports.
          if (hasCache && !dirty) next = holdRemoteRef.current(next, known, Platform.OS !== "web");
          if (alive) {
            remoteLoaded = true;
            setStandingsStale(false);
            await touchLastSyncedAt();
          }
        } catch (error) {
          reportNetworkFailure(error);
          if (alive) {
            setLoadStatus("failed");
            setStandingsStale(true);
          }
        }
      }
      if (!live) {
        setLoadStatus("local");
        markLoadReady(true);
      }
      if (!alive || accountRef.current !== owner) return;
      if (live && !hasCache && !remoteLoaded) {
        hydrationPending.current = false;
        return;
      }
      next = hydrateAccountIdentity(next, currentAuth.user, live);
      await preloadBaselineCache(owner ?? "guest", baselineCacheRef.current);
      if (!alive || accountRef.current !== owner) return;
      unsavedRef.current = dirty;
      unitsUnsavedRef.current = dirty;
      pendingDocumentRef.current = dirty;
      seedArenaBaselinesFromState(
        next,
        owner ?? "guest",
        readBaselineItem,
        writeBaselineItem,
      );
      await AsyncStorage.setItem(keys.state, JSON.stringify(next));
      if (!alive) return;
      loadedOwnerRef.current = owner;
      stateRef.current = next;
      hydrationPending.current = false;
      if (remoteLoaded) {
        markLoadReady(true);
        lastRefresh.current = Date.now();
        setLoadStatus("ready");
        if (!unsavedRef.current) setSaveError(null);
      }
      setState(next);
    })().catch(() => {
      if (alive) {
        hydrationPending.current = false;
        loadedOwnerRef.current = owner;
        setLoadStatus("failed");
        const currentAuth = authRef.current;
        const live = Boolean(currentAuth.user) && !currentAuth.offlineMode;
        if (!live) {
          setState(hydrateAccountIdentity(freshState(), currentAuth.user, false));
        } else {
          setState(null);
          stateRef.current = null;
        }
        setStandingsStale(true);
      }
    });
    return () => {
      alive = false;
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [
    owner,
    auth.loading,
    auth.offlineMode,
    loadAttempt,
    readBaselineItem,
    writeBaselineItem,
  ]);

  const seenRef = useRef<{
    ids: string[] | null;
    ready: boolean;
    opened: boolean;
  }>({
    ids: null,
    ready: false,
    opened: false,
  });

  const refreshingRef = useRef(false);
  const refreshRef = useRef<(options?: { ifStale?: boolean }) => Promise<boolean>>(async () => false);
  const announcedNotice = useRef<string | null>(null);

  const remember = useCallback(
    (current: string[], announce: boolean) => {
      const seen = seenRef.current;
      if (announce && seen.ids) {
        const added = newCountedIds(seen.ids, current);
        const onField =
          stateRef.current != null &&
          seenFieldFromState(
            stateRef.current,
            accountRef.current ?? "device",
          ) != null;
        if (added.length > 0 && !onField) {
          setReturnGain(added.length);
          if (navigationReadyRef.current && canOpenCompeteNotice(pathnameRef.current))
            router.navigate("/arena");
        }
      }
      seen.ids = current;
      void AsyncStorage.setItem(
        accountStorageKeys(accountRef.current).seen,
        JSON.stringify(current),
      );
    },
    [router],
  );

  useEffect(() => {
    let alive = true;
    const id = owner;
    void AsyncStorage.getItem(keys.seen).then((raw) => {
      if (!alive || accountRef.current !== id) return;
      seenRef.current.ids = readIds(raw);
      seenRef.current.ready = true;
      const current = stateRef.current;
      if (!current || seenRef.current.opened) return;
      seenRef.current.opened = true;
      remember(countedActivityIds(current), true);
    });

    let wasBackground = false;
    const sub = AppState.addEventListener("change", (status) => {
      if (status === "background") {
        wasBackground = true;
        return;
      }
      if (status !== "active") return;
      const returning = wasBackground;
      wasBackground = false;
      if (!returning || !seenRef.current.ready) return;
      refreshingRef.current = true;
      void refreshRef.current({ ifStale: true }).finally(() => {
        if (stateRef.current)
          remember(countedActivityIds(stateRef.current), true);
        refreshingRef.current = false;
      });
    });

    return () => {
      alive = false;
      sub.remove();
    };
  }, [remember, owner, loadAttempt]);

  useEffect(() => {
    if (!state || !seenRef.current.ready || refreshingRef.current) return;
    const ids = countedActivityIds(state);
    if (!seenRef.current.opened) {
      seenRef.current.opened = true;
      remember(ids, true);
      return;
    }
    if (AppState.currentState === "active") remember(ids, false);
  }, [remember, state]);

  const refresh = useCallback(async (options?: { ifStale?: boolean; skipSyncReview?: boolean }): Promise<boolean> => {
    if (syncReviewBlocked.current) return false;
    if (debugActiveRef.current) return true;
    if (hydrationPending.current) return false;
    if (options?.ifStale && Date.now() - lastRefresh.current < FIELD_REFRESH_MS) return true;
    const currentAuth = authRef.current;
    const account = await competeAccount({
      userId: accountRef.current,
      token: currentAuth.offlineMode ? null : currentAuth.accessToken,
    });
    if (debugActiveRef.current) return true;
    if (!stateRef.current) {
      if (loadStatus !== "failed" || !account) return false;
      if (refreshFlight.current) return refreshFlight.current;
      const epoch = lifecycle.current;
      const task = (async () => {
        try {
          loadedAttemptTokenRef.current = account.token;
          const response = await fetchCompeteWithAuthRetry(
            account,
            () => account.userId === accountRef.current,
          );
          reportNetworkSuccess();
          if (!response.ok) {
            setStandingsStale(true);
            return false;
          }
          const body = (await response.json()) as { state?: unknown; updatedAt?: string | null };
          if (account.userId !== accountRef.current || epoch !== lifecycle.current) {
            return false;
          }
          if (body.state === null) {
            const next = hydrateAccountIdentity(rollClock(freshState()), currentAuth.user, true);
            hasCacheRef.current = true;
            loadedOwnerRef.current = account.userId;
            stateRef.current = next;
            setState(next);
            markLoadReady(true);
            setLoadStatus("ready");
            setStandingsStale(false);
            setSaveError(null);
            lastRefresh.current = Date.now();
            await touchLastSyncedAt();
            await AsyncStorage.setItem(accountStorageKeys(account.userId).state, JSON.stringify(next));
            return true;
          }
          if (!isCompeteState(body.state)) {
            return false;
          }
          let next = hydrateAccountIdentity(
            rollClock(migrateCompeteState(body.state)),
            currentAuth.user,
            true,
          );
          await preloadBaselineCache(account.userId, baselineCacheRef.current);
          seedArenaBaselinesFromState(
            next,
            account.userId,
            readBaselineItem,
            writeBaselineItem,
          );
          if (body.updatedAt) {
            revisionRef.current = body.updatedAt;
            await AsyncStorage.setItem(
              `${accountStorageKeys(account.userId).state}:revision`,
              body.updatedAt,
            );
          }
          hasCacheRef.current = true;
          loadedOwnerRef.current = account.userId;
          stateRef.current = next;
          setState(next);
          markLoadReady(true);
          setLoadStatus("ready");
          setStandingsStale(false);
          setSaveError(null);
          lastRefresh.current = Date.now();
          await touchLastSyncedAt();
          return true;
        } catch (error) {
          reportNetworkFailure(error);
          setStandingsStale(true);
          return false;
        } finally {
          if (account.userId === accountRef.current) refreshFlight.current = null;
        }
      })();
      refreshFlight.current = task;
      return task;
    }
    if (!account) return true;
    if (account.userId !== accountRef.current) return false;
    if (refreshFlight.current) return refreshFlight.current;
    const generation = dirtyRef.current;
    const epoch = lifecycle.current;
    setRefreshingOwner(account.userId);
    const task = (async () => {
      try {
        if (stateRef.current) {
          seedArenaBaselinesFromState(
            stateRef.current,
            account.userId,
            readBaselineItem,
            writeBaselineItem,
          );
        }
        loadedAttemptTokenRef.current = account.token;
        const response = await fetchCompeteWithAuthRetry(
          account,
          () => account.userId === accountRef.current,
          etagRef.current,
        );
        if (account.userId !== accountRef.current || epoch !== lifecycle.current) return false;
        reportNetworkSuccess();
        if (response.status === 304) {
          const nextEtag = response.headers?.get("etag");
          if (nextEtag) etagRef.current = nextEtag;
          markLoadReady(true);
          setLoadStatus("ready");
          lastRefresh.current = Date.now();
          setStandingsStale(false);
          setSaveError(null);
          await touchLastSyncedAt();
          return true;
        }
        if (!response.ok) {
          setStandingsStale(true);
          return false;
        }
        const nextEtag = response.headers?.get("etag");
        if (nextEtag) etagRef.current = nextEtag;
        const body = (await response.json()) as {
          state?: unknown;
          updatedAt?: string | null;
        };
        if (debugActiveRef.current || syncReviewBlocked.current) return false;
        if (
          body.state === null &&
          account.userId === accountRef.current &&
          epoch === lifecycle.current
        ) {
          markLoadReady(true);
          setLoadStatus("ready");
          lastRefresh.current = Date.now();
          setStandingsStale(false);
          setSaveError(null);
          await touchLastSyncedAt();
          return true;
        }
        if (
          !isCompeteState(body.state) ||
          !stateRef.current ||
          account.userId !== accountRef.current ||
          epoch !== lifecycle.current
        )
          return false;
        if (syncReviewBlocked.current || debugActiveRef.current)
          return false;
        const remote = rollClock(migrateCompeteState(body.state));
        let dirty =
          unsavedRef.current ||
          dirtyRef.current !== generation ||
          saveTimer.current != null;
        if (!dirty && !conflictRef.current) {
          revisionRef.current = body.updatedAt ?? null;
          if (body.updatedAt)
            await AsyncStorage.setItem(
              `${accountStorageKeys(account.userId).state}:revision`,
              body.updatedAt,
            );
          if (
            account.userId !== accountRef.current ||
            epoch !== lifecycle.current || debugActiveRef.current
          )
            return false;
          // Storage yields to user edits; preserve anything dispatched while it was pending.
          dirty =
            unsavedRef.current ||
            dirtyRef.current !== generation ||
            saveTimer.current != null;
        }
        if (syncReviewBlocked.current) return false;
        const snapshot = applyRemoteSnapshot(
          stateRef.current,
          remote,
          dirty,
          unitsUnsavedRef.current,
        );
        const next = holdRemoteRef.current(snapshot, undefined, Platform.OS !== "web", options?.skipSyncReview);
        seedArenaBaselinesFromState(
          next,
          account.userId,
          readBaselineItem,
          writeBaselineItem,
        );
        if (next !== stateRef.current) {
          stateRef.current = next;
          setState(next);
          void AsyncStorage.setItem(
            accountStorageKeys(account.userId).state,
            JSON.stringify(next),
          );
        }
        markLoadReady(true);
        setLoadStatus("ready");
        if (!unsavedRef.current) setSaveError(null);
        setStandingsStale(false);
        lastRefresh.current = Date.now();
        await touchLastSyncedAt();
        return true;
      } catch (error) {
        reportNetworkFailure(error);
        if (account.userId !== accountRef.current || epoch !== lifecycle.current) return false;
        setStandingsStale(true);
        return false;
      } finally {
        if (account.userId === accountRef.current && epoch === lifecycle.current) {
          refreshFlight.current = null;
          setRefreshingOwner(null);
        }
      }
    })();
    refreshFlight.current = task;
    return task;
  }, [loadStatus, readBaselineItem, writeBaselineItem, touchLastSyncedAt]);
  refreshRef.current = refresh;

  const connectedPullProviders = (state?.links ?? []).filter(link => link.status === "connected" && ["strava", "whoop", "oura"].includes(link.provider)).map(link => link.provider).sort().join(",");
  const lastPullSync = useRef(0);
  useEffect(() => {
    if (!owner || auth.offlineMode || loadStatus !== "ready" || !connectedPullProviders) return;
    const providers = connectedPullProviders.split(",").filter(Boolean);
    let stopped = false, running = false;
    const sync = async (force = false) => {
      if (stopped || running || AppState.currentState !== "active") return;
      if (!force && Date.now() - lastPullSync.current < PULL_SYNC_COOLDOWN_MS) return;
      running = true;
      try {
        const currentAuth = authRef.current;
        const account = await competeAccount({
          userId: owner,
          token: currentAuth.offlineMode ? null : currentAuth.accessToken,
        });
        if (!account || account.userId !== owner || stopped) return;
        lastPullSync.current = Date.now();
        const headers = { Authorization: `Bearer ${account.token}`, "Content-Type": "application/json" };
        let updated = false;
        for (const provider of providers) {
          if (stopped || accountRef.current !== owner) return;
          const res = await fetchWithTimeout(`${mobileEnv.apiUrl}/api/fitness/sync`, { method: "POST", headers, body: JSON.stringify({ provider, automatic: true }) });
          if (!res.ok) continue;
          const synced = (await res.json().catch(() => null)) as Parameters<typeof hasSyncUpdates>[0];
          if (hasSyncUpdates(synced)) updated = true;
        }
        if (updated && !stopped && accountRef.current === owner) await refresh();
      } catch { /* Retry on next foreground or active hourly interval. */ }
      finally { running = false; }
    };
    void sync();
    const timer = setInterval(() => { void sync(true); }, 60 * 60_000);
    let wasBackground = false;
    const subscription = AppState.addEventListener("change", status => {
      if (status === "background") {
        wasBackground = true;
      } else if (status === "active") {
        if (wasBackground) {
          wasBackground = false;
          void sync();
        }
      }
    });
    return () => { stopped = true; clearInterval(timer); subscription.remove(); };
  }, [owner, auth.offlineMode, loadStatus, refresh, connectedPullProviders]);


  useEffect(() => {
    if (!state || !loadReady.current || !navigationReady) return;
    let alive = true;
    const accountKey = accountRef.current ?? "device";
    const next = seenFieldFromState(state, accountKey);
    if (
      primaryRevealResults(state.periodResults, undefined, state.primary)
        .length > 0
    ) {
      if (next) {
        void AsyncStorage.setItem(
          fieldSeenStorageKey(accountKey),
          JSON.stringify(next),
        );
      }
      setFieldNotice(null);
      return;
    }
    if (!next) {
      setFieldNotice(null);
      return;
    }
    void AsyncStorage.getItem(fieldSeenStorageKey(accountKey)).then((raw) => {
      if (!alive) return;
      const notice = fieldChangeNotice(readSeenField(raw), next);
      if (!notice) {
        void AsyncStorage.setItem(
          fieldSeenStorageKey(accountKey),
          JSON.stringify(next),
        );
        setFieldNotice(null);
        return;
      }
      setFieldNotice(notice);
      if (notice.personal && announcedNotice.current !== notice.title) {
        announcedNotice.current = notice.title;
      }
    });
    return () => {
      alive = false;
    };
  }, [pathname, router, state, navigationReady]);

  const pendingFeedback = useRef<{ account: string | null; generation: number } | null>(null);
  useEffect(() => { pendingFeedback.current = null; }, [owner]);
  const scheduleSave = useCallback((next: CompeteState, immediate = false, force = false) => {
    if (debugActiveRef.current) return;
    const id = accountRef.current;
    const scoped = accountStorageKeys(id);
    const generation = dirtyRef.current;
    const epoch = lifecycle.current;
    const isCurrent = () => id === accountRef.current && epoch === lifecycle.current;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const run = () => {
      saveChain.current = saveChain.current
        .catch(() => {})
        .then(async () => {
          if (
            !isCurrent() ||
            generation !== dirtyRef.current ||
            conflictRef.current
          )
            return;
          const currentAuth = authRef.current;
          if (
            !currentAuth.user ||
            currentAuth.offlineMode ||
            getNetworkStatus() === "offline"
          )
            return;
          if (!loadReady.current && !force) {
            if (!(hasCacheRef.current && getNetworkStatus() === "offline")) {
              setSaveError(
                "Your account could not load. Refresh before saving changes.",
              );
            }
            return;
          }
          savingRef.current = true;
          setSaving(true);
          try {
            const currentAuth = authRef.current;
            const account = await competeAccount({
              userId: id,
              token: currentAuth.offlineMode ? null : currentAuth.accessToken,
            });
            if (!account || account.userId !== id || !isCurrent())
              return;
            const actionBatch = [...pendingActionsRef.current];
            const headers = {
              "Content-Type": "application/json",
              Authorization: `Bearer ${account.token}`,
            };
            const steps = accountSavePlan(actionBatch, next, pendingDocumentRef.current);
            if (!steps.length) return;
            const { response, body, revision, completedStepCount, transportError } =
              await runAccountSaveSteps(
              id,
              revisionRef.current,
              steps,
              (url, init) =>
                fetchWithTimeout(`${mobileEnv.apiUrl}${url}`, {
                  ...init,
                  headers: { ...headers, ...(init.headers as Record<string, string>) },
                }),
            );
            if (!isCurrent()) return;
            const saveFailed = transportError || !response?.ok;
            const acknowledged = dequeueAccountSaveWork(
              steps,
              saveFailed ? completedStepCount : steps.length,
              actionBatch,
              pendingDocumentRef.current,
            );
            if (!saveFailed || completedStepCount > 0) {
              pendingActionsRef.current = [
                ...acknowledged.actions,
                ...pendingActionsRef.current.slice(actionBatch.length),
              ];
              pendingDocumentRef.current = acknowledged.document;
            }
            if (typeof revision === "string") {
              revisionRef.current = revision;
              etagRef.current = null;
              if (saveFailed || completedStepCount > 0) {
                await AsyncStorage.setItem(`${scoped.state}:revision`, revision);
              }
            }
            if (saveFailed) {
              if (isUnsaveableBatchError(body?.error)) {
                pendingActionsRef.current = [];
              }
              pendingDocumentRef.current = true;
              await AsyncStorage.setItem(scoped.dirty, "1");
              if (
                body?.error === "account_changed_reload" ||
                body?.error === "account_version_required"
              ) {
                conflictRef.current = true;
                setSaveConflict(true);
              }
              const message = saveFailure(body?.error);
              if (body?.error === "week_still_open") {
                setSaveError("The wave has started, so your registration was kept. Please retry any other changes.");
                void refresh();
              }
              if (message) setSaveError(message);
              if (pendingFeedback.current?.account === id) void playCue("error");
              return;
            }
            if (!isCurrent()) return;
            if (typeof body?.updatedAt !== "string")
              throw new Error("missing_revision");
            revisionRef.current = body.updatedAt;
            await AsyncStorage.setItem(
              `${scoped.state}:revision`,
              body.updatedAt,
            );
            if (!isCurrent() || generation !== dirtyRef.current)
              return;
            const keepLocalDraft = pendingDocumentRef.current;
            if (isCompeteState(body.state) && !keepLocalDraft) {
              stateRef.current = body.state;
              setState(body.state);
              await AsyncStorage.setItem(
                scoped.state,
                JSON.stringify(body.state),
              );
            }
            if (!keepLocalDraft) {
              unsavedRef.current = false;
              unitsUnsavedRef.current = false;
              pendingActionsRef.current = [];
              await AsyncStorage.removeItem(scoped.dirty);
            } else {
              unsavedRef.current = true;
              await AsyncStorage.setItem(scoped.dirty, "1");
            }
            invalidateApiReads(apiReadScope(mobileEnv.apiUrl, account.token));
            setSaveError(null);
            if (pendingFeedback.current?.account === id && pendingFeedback.current.generation <= generation) {
              pendingFeedback.current = null;
              playPattern("confirm");
            }
          } catch {
            if (isCurrent()) {
              pendingDocumentRef.current = true;
              await AsyncStorage.setItem(scoped.dirty, "1").catch(() => {});
              if (pendingFeedback.current?.account === id) void playCue("error");
              const message = saveFailure();
              if (message) setSaveError(message);
            }
          } finally {
            if (isCurrent()) {
              savingRef.current = false;
              setSaving(false);
            }
          }
        });
      return saveChain.current;
    };
    if (immediate) return run();
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      run();
    }, 400);
  }, []);

  useEffect(() => {
    if (loadStatus === "ready" && unsavedRef.current && !conflictRef.current && stateRef.current)
      scheduleSave(stateRef.current);
  }, [loadStatus, scheduleSave]);

  useEffect(() => {
    if (
      !owner ||
      auth.offlineMode ||
      !auth.accessToken ||
      auth.accessToken === loadedAttemptTokenRef.current ||
      loadStatus !== "failed"
    ) {
      return;
    }
    loadedAttemptTokenRef.current = auth.accessToken;
    void refreshRef.current();
  }, [owner, auth.offlineMode, auth.accessToken, loadStatus]);

  useEffect(() => {
    if (!owner || auth.offlineMode) return;
    return subscribeNetworkReconnect(() => {
      if (loadStatus === "failed" || standingsStale || unsavedRef.current) {
        void refreshRef.current();
      }
    });
  }, [owner, auth.offlineMode, loadStatus, standingsStale]);

  const dispatch = useCallback(
    (action: Action, immediateSave = false) => {
      if (conflictRef.current) setNoticeAttempt(value => value + 1);
      const prev = stateRef.current;
      if (!prev) {
        if (
          authRef.current.user &&
          !authRef.current.offlineMode &&
          !hydrationPending.current &&
          !loadReady.current
        ) {
          setSaveError(
            "Your account could not load. Refresh your account before making changes.",
          );
        }
        return;
      }
      const allowOfflineLocal =
        !hydrationPending.current &&
        hasCacheRef.current &&
        LOCAL_OFFLINE_ACTIONS.has(action.type);
      if (
        !loadReady.current &&
        !allowOfflineLocal &&
        authRef.current.user &&
        !authRef.current.offlineMode &&
        (action.type !== "set-avatar" || hydrationPending.current)
      ) {
        if (!hydrationPending.current) {
          setSaveError(
            "Your account could not load. Refresh your account before making changes.",
          );
        }
        return;
      }
      const id = accountRef.current;
      if (action.accountId && action.accountId !== id) return;
      if (debugActiveRef.current) {
        const next = reduceCompete(prev, {
          ...action,
          accountId: action.accountId ?? id ?? undefined,
        });
        stateRef.current = next;
        setState(next);
        return;
      }
      seedArenaBaselinesFromState(
        prev,
        id ?? "guest",
        readBaselineItem,
        writeBaselineItem,
      );
      const before = id && !authRef.current.offlineMode ? { ...prev, requiresCanonicalFields: true } : prev;
      const next = reduceCompete(before, {
        ...action,
        accountId: action.accountId ?? id ?? undefined,
      });
      if (JSON.stringify(next) === JSON.stringify(before)) {
        if (immediateSave && unsavedRef.current) return scheduleSave(prev, true);
        return;
      }
      if (isCompeteSyncAction(action)) {
        pendingActionsRef.current.push(...serializeCompeteSyncActions(action));
      } else if (isCompeteAccountIntentAction(action)) {
        pendingActionsRef.current.push(serializeCompeteIntent(action));
      }
      dirtyRef.current += 1;
      if (["rename", "set-city", "set-gender", "set-country", "set-timezone", "set-avatar", "opt-in", "opt-in-health", "opt-out", "opt-out-health", "log-manual", "complete-onboarding", "freeze", "unfreeze"].includes(action.type)) {
        if (!authRef.current.offlineMode && id) pendingFeedback.current = { account: id, generation: dirtyRef.current };
        else void playCue("light");
      }
      unsavedRef.current = true;
      if (action.type === "set-units" || action.type === "set-timezone") unitsUnsavedRef.current = true;
      stateRef.current = next;
      setState(next);
      seedArenaBaselinesFromState(
        next,
        id ?? "guest",
        readBaselineItem,
        writeBaselineItem,
        undefined,
        action.syncPresentation === "quiet",
      );
      if (action.syncPresentation === "quiet")
        remember(countedActivityIds(next), true);
      const scoped = accountStorageKeys(id);
      const epoch = lifecycle.current;
      const saved = AsyncStorage.multiSet([
        [scoped.state, JSON.stringify(next)],
        [scoped.dirty, "1"],
      ]).then(() => {
        if (accountRef.current !== id || lifecycle.current !== epoch) return;
        return scheduleSave(
          stateRef.current ?? next,
          immediateSave || action.type === "opt-in" ||
            action.type === "opt-in-health" ||
            action.type === "set-units" ||
            action.type === "set-timezone" ||
            action.type === "set-avatar" ||
            action.type === "complete-onboarding",
          action.type === "set-avatar" && !loadReady.current,
        );
      }).catch(() => {
        if (accountRef.current === id && lifecycle.current === epoch)
          setSaveError("Could not save on this device.");
      });
      if (immediateSave) return saved;
    },
    [readBaselineItem, writeBaselineItem, scheduleSave, remember],
  );

  const experience = useCompetitionExperience(
    loadReady.current ? state : null, accountRef.current ?? "guest", readBaselineItem, (key, value) => { if (!debugActiveRef.current) writeBaselineItem(key, value); },
    Boolean(auth.user && !auth.offlineMode && !debugActive),
  );
  const syncReview = useSyncReviewGate(
    dispatch,
    loadReady.current ? state : null,
    accountRef.current ?? null,
    syncReviewBlocked,
    (next, quiet) => {
      experience.observe(next, quiet);
      const before = stateRef.current;
      if (quiet || !before || debugActiveRef.current) return;
      const earned = new Set(clubAchievements(before).filter(item => item.earned).map(item => item.id));
      const newAward = clubAchievements(next).some(item => item.earned && !earned.has(item.id));
      const now = competeNow(next);
      const streakGrew = weeklyActivityStreak(next.activities, now).count > weeklyActivityStreak(before.activities, now).count;
      const tierGrew = next.ratings.some(rating => {
        const old = before.ratings.find(item => item.sport === rating.sport);
        return old && rankForElo(rating.verifiedElo).min > rankForElo(old.verifiedElo).min;
      });
      playPattern(newAward || streakGrew || tierGrew ? "earned" : "confirm");
    },
  );
  holdRemoteRef.current = syncReview.holdRemote;

  const retrySave = useCallback(() => {
    if (savingRef.current) return;
    if (conflictRef.current) {
      const id = accountRef.current;
      const generation = lifecycle.current;
      const scoped = accountStorageKeys(id);
      const isCurrent = () => accountRef.current === id && lifecycle.current === generation;
      savingRef.current = true;
      setSaving(true);
      void (async () => {
        try {
          await AsyncStorage.setItem(`${scoped.state}:recovery`, JSON.stringify(stateRef.current));
          if (!isCurrent()) return;
          await AsyncStorage.removeItem(scoped.dirty);
        } catch {
          if (isCurrent()) setDraftBackupFailed(true);
          return;
        } finally {
          if (isCurrent()) {
            savingRef.current = false;
            setSaving(false);
          }
        }
        if (!isCurrent()) return;
        setDraftBackupFailed(false);
        conflictRef.current = false;
        setSaveConflict(false);
        unsavedRef.current = false;
        dirtyRef.current += 1;
        setLoadAttempt(value => value + 1);
      })();
      return;
    }
    if (!loadReady.current) {
      setLoadAttempt((value) => value + 1);
      return;
    }
    if (unsavedRef.current && stateRef.current) scheduleSave(stateRef.current, true);
    else setSaveError(null);
  }, [scheduleSave]);
  const clearAccountData = useCallback(async (expectedId: string) => {
    if (accountRef.current === expectedId) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      dirtyRef.current += 1;
      lifecycle.current += 1;
      markLoadReady(false);
    }
    await saveChain.current.catch(() => {});
    const scoped = accountStorageKeys(expectedId);
    const all = await AsyncStorage.getAllKeys();
    // Capture exact owned keys before awaiting; never clear a newly selected account.
    const owned = all.filter(
      (key) =>
        key === fieldSeenStorageKey(expectedId) ||
        key === `fb-overtake-seen:${expectedId}` ||
        key === `overtaek:pull-refresh:${expectedId}:home` ||
        key === `overtaek:pull-refresh:${expectedId}:compete` ||
        key.startsWith(`fb-arena-baseline:${expectedId}:`) ||
        /^moment:v[12]:fb-arena-baseline:/.test(key) && key.includes(`:${expectedId}:`),
    );
    await AsyncStorage.multiRemove([
      scoped.state,
      `${scoped.state}:revision`,
      `${scoped.state}:recovery`,
      scoped.dirty,
      scoped.seen,
      scoped.dialAnchorAt,
      ...(accountRef.current === expectedId
        ? [
            "fb-compete-v1",
            "fb-compete-dirty",
            "fb-counted-seen",
            "fb-notifications-v1",
          ]
        : []),
      ...owned,
    ]);
    if (accountRef.current !== expectedId) return false;
    clearApiReads();
    loadedOwnerRef.current = undefined;
    stateRef.current = null;
    setState(null);
    baselineCacheRef.current.clear();
    return true;
  }, []);

  const clearReturn = useCallback(() => setReturnGain(0), []);
  const dismissFieldNotice = useCallback(() => {
    const current = stateRef.current;
    const accountKey = accountRef.current ?? "device";
    if (current) {
      const seen = seenFieldFromState(current, accountKey);
      if (seen) {
        void AsyncStorage.setItem(
          fieldSeenStorageKey(accountKey),
          JSON.stringify(seen),
        );
      }
    }
    setFieldNotice(null);
  }, []);

  const lastPreviewEvent=useRef<DebugEventId|null>(null);
  const triggerDebugEvent = useCallback(
    (event: DebugEventId): DebugEventResult | null => {
      if (!canAccessDebugMenu(__DEV__, authRef.current.user)) return null;
      lastPreviewEvent.current=event;
      const accountKey = accountRef.current ?? "guest";
      const current = stateRef.current ?? rollClock(freshState());
      if (!preDebugStateRef.current) preDebugStateRef.current = stateRef.current;
      debugActiveRef.current = true;
      setDebugActive(true);
      const result = applyDebugEvent(event.startsWith("sync-") ? { ...current, primary: "running" } : current, event, accountKey, (debugStepRef.current += 1));
      loadedOwnerRef.current = owner;
      markLoadReady(true);
      syncReview.reset();
      if (event.startsWith("sync-")) {
        const activities = result.state.activities.filter(a => a.id.startsWith("debug-") && !current.activities.some(old => old.id === a.id));
        const ids = new Set(activities.map(a => a.id));
        const base = { ...result.state, activities: result.state.activities.filter(a => !ids.has(a.id)) };
        experience.clear(base);
        stateRef.current = base;
        setState(base);
        syncReview.stage(activities, [{ type: "apply-sync", provider: "strava", activities }], () => experience.prime(result.baselines), base);
      } else {
        if(event === "week-closing") experience.clear(result.state);
        else experience.prime(result.baselines);
        stateRef.current = result.state;
        setState(result.state);
      }
      return result;
    },
    [owner, writeBaselineItem],
  );

  const earnedXpBySportRef = useRef<Partial<Record<SportId, number>>>({});
  useEffect(() => {
    earnedXpBySportRef.current = {};
  }, [owner]);
  const resetDebugState = useCallback(() => {
    const prior = preDebugStateRef.current;
    preDebugStateRef.current = null;
    debugActiveRef.current = false;
    setDebugActive(false);
    earnedXpBySportRef.current = {};
    syncReview.reset();
    experience.clear(prior ?? undefined);
    if (!prior) return;
    stateRef.current = prior;
    setState(prior);
  }, []);

  const renderSyncOverlay = () => (syncReview.receipt || (bootOpened && experience.moment)) && state ? (
    <Suspense fallback={<SyncReviewLoadingFallback />}>
      <SyncReview
        key={accountRef.current ?? "guest"}
        debug={debugActive}
        receipt={syncReview.receipt}
        moment={experience.moment}
        earnedXp={experience.moment ? earnedXpBySportRef.current[experience.moment.sport] : undefined}
        remaining={experience.remaining}
        nextSport={experience.nextSport ? sportById(experience.nextSport).name : undefined}
        onAcknowledge={() => {
          if (experience.moment) delete earnedXpBySportRef.current[experience.moment.sport];
          experience.acknowledge();
          if (debugActive && experience.remaining <= 1) resetDebugState();
        }}
        state={state}
        onComplete={(selected, quiet) => {
          const receipt = syncReview.receipt;
          if (!quiet && receipt && !receipt.preview && selected?.length) {
            try {
              const chosen = receipt.activities.filter((a) => selected.includes(a.id));
              const history = [...state.activities, ...chosen];
              const nextXp: Partial<Record<SportId, number>> = {};
              for (const sport of new Set(chosen.map((a) => a.sport))) {
                const subset = chosen.filter((a) => a.sport === sport);
                nextXp[sport] = trainingXpInPeriod({ activities: subset }, new Date(0), new Date(Date.now() + 1), [sport], history);
              }
              earnedXpBySportRef.current = nextXp;
            } catch {
              earnedXpBySportRef.current = {};
            }
          }
          const result = syncReview.finish(selected, quiet);
          if (debugActive && (quiet || syncReview.receipt?.preview || selected?.length === 0)) resetDebugState();
          return result;
        }}
      />
    </Suspense>
  ) : null;

  const hasSettledStatus = loadStatus === "ready" || loadStatus === "local" || debugActive;
  const canWrite = Boolean(state) && (loadReady.current || debugActive) && hasSettledStatus && !auth.loading;
  const canWriteLocal =
    canWrite ||
    (Boolean(state) &&
      !auth.loading &&
      ((hasSettledStatus && (!owner || auth.offlineMode)) ||
        (loadStatus === "failed" && hasCacheRef.current)));

  return (
    <CompeteContext.Provider
      value={{
        canWrite,
        canWriteLocal,
        loadStatus,
        state,
        accountKey: accountRef.current ?? "device",
        readBaselineItem,
        writeBaselineItem,
        dispatch: syncReview.dispatch,
        previewSyncReview: syncReview.preview,
        beginSyncReviewBatch: syncReview.begin,
        endSyncReviewBatch: syncReview.end,
        hasPendingSyncReview: !debugActive && syncReview.waiting,
        presentSyncReview: syncReview.present,
        returnGain,
        clearReturn,
        fieldNotice,
        dismissFieldNotice,
        standingsStale,
        lastSyncedAt,
        dialAnchorAt,
        commitDialAnchor,
        homeBackgroundSyncing: Boolean(
          owner &&
          !auth.offlineMode &&
          (loadStatus === "local" || refreshingOwner === owner),
        ),
        refresh,
        saveError,
        saving,
        retrySave,
        clearAccountData,
        debugActive,
        triggerDebugEvent,
        resetDebugState,
      }}
    >
      <CompeteOverlayContext.Provider value={renderSyncOverlay}>
        <Toast key={`${owner ?? "guest"}:${noticeAttempt}`}
          message={saveConflict && draftBackupFailed ? "Could not preserve the local draft. Try again." : saveConflict ? "Your account changed elsewhere. Reload to continue. Your local draft will be kept as a recovery copy." : saveError ?? ""}
          action={{ label: saving ? "Saving…" : saveConflict ? "Reload account" : "Retry save", onPress: retrySave, disabled: saving }}
          durationMs={null}
          priority={saveConflict ? 20 : 10}
        />
        {children}
        {!externalOverlay && bootOpened ? renderSyncOverlay() : null}
      </CompeteOverlayContext.Provider>
    </CompeteContext.Provider>
  );
}

export function useCompeteFieldRefresh(active: boolean) {
  const { refresh, state, loadStatus } = useCompeteStore();
  const ready = state != null && loadStatus !== "loading";
  useEffect(() => {
    if (!active || !ready) return;
    let stopped = false;
    let delay = FIELD_REFRESH_MS;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (AppState.currentState !== "active") {
        timer = setTimeout(tick, FIELD_REFRESH_MS);
        return;
      }
      void refresh({ ifStale: true }).then((ok) => {
        if (stopped) return;
        delay = ok ? FIELD_REFRESH_MS : Math.min(delay * 2, 5 * 60_000);
        timer = setTimeout(tick, delay);
      });
    };
    void refresh({ ifStale: true });
    timer = setTimeout(tick, FIELD_REFRESH_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, ready, refresh]);
}

export function useCompeteStore(): CompeteContextValue {
  const value = useContext(CompeteContext);
  if (!value) throw new Error("useCompeteStore requires CompeteProvider");
  return value;
}
