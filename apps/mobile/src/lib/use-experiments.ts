import { useCallback, useEffect, useState } from "react";
import {
  EXPERIMENT_FLAGS,
  isExperimentEnabled,
} from "@fitness-battle/shared";
import { useAuth } from "./auth";
import { mobileEnv } from "./env";

type SupabaseClientType = typeof import("./supabase").supabase;

function getSupabase(): SupabaseClientType | null {
  if (!mobileEnv.supabaseUrl || !mobileEnv.supabaseAnonKey) return null;
  try {
    // Synchronous require avoids Metro/Hermes async chunk loading while keeping
    // unit tests that omit Supabase env vars from crashing at module import time.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("./supabase") as { supabase?: SupabaseClientType };
    return mod.supabase ?? null;
  } catch {
    return null;
  }
}

type Listener = (value: boolean) => void;
const listeners = new Set<Listener>();
let cachedUserId: string | null = null;
let cachedEnrolled = false;

function broadcast(userId: string | null, value: boolean) {
  cachedUserId = userId;
  cachedEnrolled = value;
  for (const fn of listeners) fn(value);
}

/**
 * Single source of truth for per-user experiment enrollment on mobile.
 * Backed by `athlete_prefs.experiments_enrolled` (default false) with env override.
 */
export function useExperiments() {
  const { user, offlineMode } = useAuth();
  const [enrolled, setEnrolled] = useState<boolean>(
    user?.id && cachedUserId === user.id ? cachedEnrolled : false,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onChange: Listener = (v) => setEnrolled(v);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      broadcast(null, false);
      return;
    }
    if (offlineMode) {
      if (cachedUserId !== user.id) broadcast(user.id, false);
      return;
    }
    if (cachedUserId === user.id) {
      setEnrolled(cachedEnrolled);
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from("athlete_prefs")
      .select("experiments_enrolled")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) {
          broadcast(user.id, Boolean(data?.experiments_enrolled));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, offlineMode]);

  const setExperimentsEnrolled = useCallback(
    async (next: boolean) => {
      if (!user || saving) return;
      const prev = cachedUserId === user.id ? cachedEnrolled : enrolled;
      setError(null);
      broadcast(user.id, next);
      if (offlineMode) return;
      const supabase = getSupabase();
      if (!supabase) {
        broadcast(user.id, prev);
        setError("Account sync is unavailable.");
        return;
      }
      setSaving(true);
      try {
        const { error: rpcError } = await supabase.rpc("set_experiments_enrolled", {
          p_enabled: next,
        });
        if (rpcError) {
          broadcast(user.id, prev);
          setError(rpcError.message || "Could not update experiment enrollment.");
        }
      } catch (err) {
        broadcast(user.id, prev);
        setError(err instanceof Error ? err.message : "Could not update experiment enrollment.");
      } finally {
        setSaving(false);
      }
    },
    [user, saving, enrolled, offlineMode],
  );

  const mapbox3dAvatars = isExperimentEnabled({
    enrolled,
    enabled: mobileEnv.experimentMapbox3dAvatars,
    allowlist: mobileEnv.experimentMapbox3dAvatarsUsers,
    userId: user?.id ?? null,
  });

  return {
    enrolled,
    saving,
    error,
    setExperimentsEnrolled,
    mapbox3dAvatars,
    flagKey: EXPERIMENT_FLAGS.mapbox3dAvatars,
  };
}
