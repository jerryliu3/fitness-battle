import type { AccountPhase, AuthIntent, GuestIntroRouting } from "./types";

const SENTINEL_BASE_URL = "http://fitness-battle.local";
const DEFAULT_POST_AUTH_PATH = "/today";

const ALLOWED_ROOTS = new Set([
  "today",
  "arena",
  "you",
  "field",
  "athlete",
  "onboarding",
  "welcome",
  "week",
  "invite",
  "settings",
]);

function isSafeRelativePath(path: string) {
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (path.includes("\\")) return false;
  try {
    const resolved = new URL(path, SENTINEL_BASE_URL);
    return resolved.origin === SENTINEL_BASE_URL;
  } catch {
    return false;
  }
}

function normalizeSafePath(path: string) {
  const resolved = new URL(path, SENTINEL_BASE_URL);
  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

function pathnameOf(path: string) {
  return new URL(path, SENTINEL_BASE_URL).pathname;
}

function isAuthCallback(pathname: string) {
  return pathname === "/auth/callback" || pathname.startsWith("/auth/");
}

/** Safe in-app destination for mobile deep links (invite, arena, etc.). */
export function resolveSafeNextPath(candidate?: string | null): string {
  const normalized = candidate?.trim();
  if (!normalized || !isSafeRelativePath(normalized)) {
    return DEFAULT_POST_AUTH_PATH;
  }
  const safePath = normalizeSafePath(normalized);
  const pathname = pathnameOf(safePath);
  if (pathname === "/" || isAuthCallback(pathname)) return DEFAULT_POST_AUTH_PATH;
  const root = pathname.split("/").filter(Boolean)[0];
  if (root && !ALLOWED_ROOTS.has(root)) return DEFAULT_POST_AUTH_PATH;
  return safePath;
}

export type ResolveAppRouteInput = {
  phase: AccountPhase;
  authIntent: AuthIntent | null;
  pathname: string;
  guestIntro: GuestIntroRouting;
  nextPath?: string | null;
  /** When true, skip redirects (Strava/Garmin connect during setup). */
  connectingTracker?: boolean;
  /** Mobile athlete route params — funnel detection applies only on `/athlete`. */
  presentation?: string | null;
  intent?: string | null;
};

/**
 * `/athlete` auth marketing/setup funnel — never bounce to Home or Welcome.
 */
export function isAthleteAuthFunnelPath(
  pathname: string,
  presentation?: string | null,
  intent?: string | null,
): boolean {
  if (pathname !== "/athlete") return false;
  if (intent === "sign-up") return true;
  return presentation === "onboarding" && intent === "sign-in";
}

function setupTarget(guestIntro: GuestIntroRouting): "/welcome" | "/onboarding" {
  return guestIntro.introCompleted && guestIntro.matchesEmail ? "/onboarding" : "/welcome";
}

function withOptionalNext(target: string, nextPath?: string | null) {
  if (!nextPath?.trim()) return target;
  const safe = resolveSafeNextPath(nextPath);
  if (safe === DEFAULT_POST_AUTH_PATH && pathnameOf(target) !== DEFAULT_POST_AUTH_PATH) {
    return `${target}?next=${encodeURIComponent(safe)}`;
  }
  if (pathnameOf(safe) === pathnameOf(target)) return target;
  return `${target}?next=${encodeURIComponent(safe)}`;
}

/**
 * Product route enforcement for signed-in users past auth-loading.
 * Returns null when no navigation should occur.
 */
export function resolveAppRoute(input: ResolveAppRouteInput): string | null {
  const { phase, pathname } = input;
  if (input.connectingTracker) return null;

  if (phase.kind === "auth-loading" || phase.kind === "hydrating" || phase.kind === "error") {
    return null;
  }

  // Fresh sign-in from the athlete auth funnel must still advance straight to the destination.
  if (phase.kind === "ready" && input.authIntent === "sign-in") {
    const postReady = resolvePostReadyPath(input.nextPath);
    if (pathname === postReady || pathname === pathnameOf(postReady)) return null;
    if (
      pathname === "/athlete" ||
      pathname === "/welcome" ||
      pathname === "/onboarding" ||
      pathname === "/" ||
      pathname === "/auth/callback"
    ) {
      return postReady;
    }
  }

  if (isAthleteAuthFunnelPath(pathname, input.presentation, input.intent)) return null;

  if (phase.kind === "signed-out") {
    if (pathname === "/welcome") return null;
    if (pathname === "/") return "/welcome";
    if (
      pathname === "/athlete" ||
      pathname.startsWith("/athlete-") ||
      pathname === "/settings" ||
      isAuthCallback(pathname)
    ) {
      return null;
    }
    return withOptionalNext("/welcome", input.nextPath);
  }

  const destination = resolveSafeNextPath(input.nextPath);

  if (phase.kind === "ready") {
    const postReady =
      pathnameOf(destination) === "/welcome" ||
      pathnameOf(destination) === "/onboarding" ||
      pathnameOf(destination) === "/"
        ? DEFAULT_POST_AUTH_PATH
        : destination;
    if (pathname === postReady || pathname === pathnameOf(postReady)) return null;
    if (
      pathname === "/welcome" ||
      pathname === "/onboarding" ||
      pathname === "/" ||
      pathname === "/auth/callback"
    ) {
      return postReady;
    }
    return null;
  }

  // needs-onboarding
  const target = withOptionalNext(setupTarget(input.guestIntro), input.nextPath);
  const targetPath = pathnameOf(target.split("?")[0] ?? target);
  if (pathname === targetPath) return null;
  if (pathname === "/welcome" || pathname === "/onboarding") {
    if (pathname === targetPath) return null;
    return target;
  }
  if (pathname === "/" || pathname === "/auth/callback") return target;
  if (
    pathname === "/today" ||
    pathname.startsWith("/today") ||
    pathname === "/arena" ||
    pathname.startsWith("/arena") ||
    pathname === "/you" ||
    pathname === "/field"
  ) {
    return target;
  }
  return null;
}

export function resolvePostReadyPath(nextPath?: string | null) {
  const destination = resolveSafeNextPath(nextPath);
  const pathname = pathnameOf(destination);
  if (pathname === "/welcome" || pathname === "/onboarding" || pathname === "/") {
    return DEFAULT_POST_AUTH_PATH;
  }
  return destination;
}

export function isOnboardingRequired(phase: AccountPhase): boolean {
  return phase.kind === "needs-onboarding";
}

export function isAccountHydrating(phase: AccountPhase): boolean {
  return phase.kind === "hydrating" || phase.kind === "auth-loading";
}