export type { AccountPhase, AuthIntent, GuestIntroRouting } from "./types";
export {
  isAccountHydrating,
  isOnboardingRequired,
  isAthleteAuthFunnelPath,
  resolveAppRoute,
  resolvePostReadyPath,
  resolveSafeNextPath,
  type ResolveAppRouteInput,
} from "./route-policy";