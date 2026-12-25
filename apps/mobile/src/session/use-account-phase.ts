import type { AccountPhase } from "@fitness-battle/shared";
import { useMemo } from "react";
import { useAuth } from "../lib/auth";
import { useCompeteStore } from "../lib/compete-store";

export function useAccountPhase(): AccountPhase {
  const { user, loading: authLoading, offlineMode } = useAuth();
  const { state, loadStatus, accountKey, saveError } = useCompeteStore();

  return useMemo(() => {
    if (authLoading) return { kind: "auth-loading" };
    if (!user) return { kind: "signed-out" };

    if (accountKey !== user.id || loadStatus === "loading") {
      return { kind: "hydrating", userId: user.id };
    }

    if (loadStatus === "failed") {
      if (state?.onboardingCompleted) {
        return { kind: "ready", userId: user.id };
      }
      return {
        kind: "error",
        userId: user.id,
        message: saveError ?? "Could not load your account.",
      };
    }

    // Wait for remote confirmation before routing live accounts with a cached incomplete snapshot.
    if (!offlineMode && loadStatus === "local" && !state?.onboardingCompleted) {
      return { kind: "hydrating", userId: user.id };
    }

    if (!state?.onboardingCompleted) {
      return { kind: "needs-onboarding", userId: user.id };
    }

    return { kind: "ready", userId: user.id };
  }, [authLoading, offlineMode, user, accountKey, loadStatus, state?.onboardingCompleted, saveError]);
}

export function useOnboardingRequired() {
  const phase = useAccountPhase();
  const pending = phase.kind === "auth-loading" || phase.kind === "hydrating";
  const required = phase.kind === "needs-onboarding";
  return { pending, required, phase };
}