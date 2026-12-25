import { useCallback, useEffect, useState } from "react";
import {
  EXPERIMENT_FLAGS,
  isExperimentEnabled,
} from "@fitness-battle/shared";
import { useAuth } from "./auth";
import { mobileEnv } from "./env";

async function loadSupabase() {
  if (!mobileEnv.supabaseUrl || !mobileEnv.supabaseAnonKey) return null;
  const mod = await import("./supabase");
  return mod.supabase;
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
    let cancelled = false;
    void loadSupabase().then((supabase) => {
      if (cancelled || !supabase) return;
      supabase
        .from("athlete_prefs")
        .select("experiments_enrolled")
        .eq("user_id", user.id)
        .maybeSingle()
        .then(({ data }) => {
          if (!cancelled) {
            broadcast(user.id, Boolean(data?.experiments_enrolled));
          }
        });
    });
    return () => {
      cancelled = true;
    };
  }, [user, offlineMode]);

  const setExperimentsEnrolled = useCallback(
    async (next: boolean) => {
      if (!user || saving) return;
      const prev = cachedUserId === user.id ? cachedEnrolled : enrolled;
      broadcast(user.id, next);
      if (offlineMode) return;
      const supabase = await loadSupabase();
      if (!supabase) return;
      setSaving(true);
      const { error } = await supabase.rpc("set_experiments_enrolled", {
        p_enabled: next,
      });
      if (error) broadcast(user.id, prev);
      setSaving(false);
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
    setExperimentsEnrolled,
    mapbox3dAvatars,
    flagKey: EXPERIMENT_FLAGS.mapbox3dAvatars,
  };
}
