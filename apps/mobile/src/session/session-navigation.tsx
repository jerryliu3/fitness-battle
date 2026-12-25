import {
  guestIntroForAccount,
  GUEST_SIGNUP_PENDING_KEY,
  hasCompletedOnboardingIntro,
  resolveAppRoute,
} from "@fitness-battle/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useGlobalSearchParams, usePathname } from "expo-router";
import { useEffect, useRef } from "react";
import { readGuestIntroDraft } from "../lib/guest-intro";
import { markAccountPhaseAtOpen, markRoutePolicyTarget } from "../lib/launch-timing";
import { useAuth } from "../lib/auth";
import { useBootOpened } from "../ui/boot-readiness";
import { useAuthIntent } from "./auth-intent";
import { useAccountPhase } from "./use-account-phase";

/** Single router.replace writer for post-auth and setup enforcement. */
export function SessionNavigation() {
  const opened = useBootOpened();
  const phase = useAccountPhase();
  const { user } = useAuth();
  const path = usePathname();
  const params = useGlobalSearchParams<{
    invite?: string;
    tracker?: string;
    provider?: string;
    panel?: string;
    preview?: string;
    next?: string;
    presentation?: string;
    intent?: string;
  }>();
  const { intentVersion, peekAuthIntent, consumeAuthIntent } = useAuthIntent();
  const lastTarget = useRef<string | null>(null);
  const phaseMarked = useRef(false);

  const connecting =
    (path === "/athlete" || path === "/athlete-settings") &&
    (params.panel === "connections" || params.tracker !== undefined || params.provider !== undefined);

  useEffect(() => {
    if (!opened) return;
    if (!phaseMarked.current) {
      phaseMarked.current = true;
      markAccountPhaseAtOpen(phase.kind);
    }
  }, [opened, phase.kind]);

  useEffect(() => {
    if (params.preview === "1" && (path === "/welcome" || path === "/onboarding")) return;
    if (connecting) return;
    if (phase.kind === "auth-loading" || phase.kind === "hydrating" || phase.kind === "error") {
      return;
    }

    let alive = true;
    void (async () => {
      const [draft, pending] = await Promise.all([
        readGuestIntroDraft(),
        AsyncStorage.getItem(GUEST_SIGNUP_PENDING_KEY),
      ]);
      if (!alive) return;

      // Read only after async storage resolves so a cancelled effect never drops pending auth intent.
      const authIntent =
        phase.kind === "ready" || phase.kind === "needs-onboarding"
          ? consumeAuthIntent()
          : peekAuthIntent();

      const email = user?.email;
      const introCompleted = hasCompletedOnboardingIntro(draft, pending, email);
      const matchesEmail = Boolean(guestIntroForAccount(draft, pending, email));

      const onAthleteRoute = path === "/athlete" || path.startsWith("/athlete-");
      const target = resolveAppRoute({
        phase,
        authIntent,
        pathname: path,
        guestIntro: { introCompleted, matchesEmail },
        nextPath: params.next ?? (params.invite ? `/field?invite=${params.invite}` : null),
        connectingTracker: connecting,
        presentation: onAthleteRoute ? params.presentation : undefined,
        intent: onAthleteRoute ? params.intent : undefined,
      });

      const targetPath = target?.split("?")[0] ?? null;
      if (lastTarget.current) {
        const lastPath = lastTarget.current.split("?")[0];
        if (path !== lastTarget.current && path !== lastPath) lastTarget.current = null;
      }
      if (!target) {
        lastTarget.current = null;
        return;
      }
      if (path === target || path === targetPath) {
        lastTarget.current = null;
        return;
      }
      if (target === lastTarget.current) return;

      lastTarget.current = target;
      markRoutePolicyTarget(target);
      router.replace(target as "/welcome");
    })();

    return () => {
      alive = false;
    };
  }, [
    phase,
    path,
    connecting,
    params.preview,
    params.invite,
    params.next,
    params.presentation,
    params.intent,
    user?.email,
    intentVersion,
    peekAuthIntent,
    consumeAuthIntent,
  ]);

  return null;
}