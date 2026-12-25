"use client";

import { useEffect, useState } from "react";
import {
  EXPERIMENT_FLAGS,
  isExperimentEnabled,
} from "@fitness-battle/shared";
import { webEnv } from "./env";
import { createClient } from "./supabase/client";

/**
 * Evaluates experiment enrollment for the signed-in web user via
 * `athlete_prefs.experiments_enrolled` + PostHog + env flags.
 */
export function useExperiments() {
  const [enrolled, setEnrolled] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!webEnv.supabaseUrl || !webEnv.supabaseAnonKey) return;
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
    }
    if (!supabase) return;
    supabase.auth
      .getUser()
      .then(async ({ data }) => {
        const uid = data.user?.id ?? null;
        if (cancelled) return;
        setUserId(uid);
        if (!uid) return;
        const { data: prefs } = await supabase
          .from("athlete_prefs")
          .select("experiments_enrolled")
          .eq("user_id", uid)
          .maybeSingle();
        if (!cancelled && typeof prefs?.experiments_enrolled === "boolean") {
          setEnrolled(prefs.experiments_enrolled);
        }
      })
      .catch(() => {
        /* Keep default false when auth/prefs are unavailable. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const w =
    typeof window !== "undefined"
      ? (window as unknown as {
          posthog?: { isFeatureEnabled?: (k: string) => boolean | undefined };
        })
      : null;
  const remote = w?.posthog?.isFeatureEnabled?.(
    EXPERIMENT_FLAGS.mapbox3dAvatars,
  );

  const mapbox3dAvatars = isExperimentEnabled({
    enrolled,
    enabled: webEnv.experimentMapbox3dAvatars,
    allowlist: webEnv.experimentMapbox3dAvatarsUsers,
    userId,
    remoteFlag: typeof remote === "boolean" ? remote : null,
  });

  return { enrolled, userId, mapbox3dAvatars };
}
