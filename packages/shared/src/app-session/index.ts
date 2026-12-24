export type { AccountPhase, AuthIntent, GuestIntroRouting } from "./types";
export {
  isAccountHydrating,
  isAthleteAuthFunnelPath,
  isOnboardingRequired,
  resolveAppRoute,
  resolvePostReadyPath,
  resolveSafeNextPath,
  type ResolveAppRouteInput,
} from "./route-policy";