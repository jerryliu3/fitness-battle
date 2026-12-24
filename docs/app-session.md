# Mobile launch, auth & onboarding rebuild

Canonical spec for replacing launch gates, boot loading registry, and scattered post-auth routing. **Two independent concepts** (launch ⊥ account) plus **one shared route policy** and **one navigation writer**.

Implementation: stacked PRs; mobile first. Web can adopt shared `resolveAppRoute` later (mirror `apps/web/src/lib/auth/login-redirect.ts`).

---

## Why the current design is broken

Launch readiness and account routing are smeared across four overlapping layers and many booleans/contexts:

| Layer | File | Current state / booleans | Failure mode |
|-------|------|--------------------------|--------------|
| Root | `apps/mobile/app/_layout.tsx` | `fontsLoaded`, `fontError`, `fontLoadTimedOut`, `screensMounted`, `destinationReady` | Splits splash responsibility with children |
| Outer gate | `apps/mobile/src/ui/launch-gate.tsx` | `accountKey`, `preparedAccount`, `openedAccount`, `launchFinished`, `ready`, `opened`, `LaunchReadyContext` | No timeout; second full-screen spinner after launch on account switch |
| Inner gate | `apps/mobile/src/ui/boot-gate.tsx` | `bootAnimationCompleted`, `animationDone`, `opened`, `laidOut`, `pending`, `destinationReady`, `accountMatched`, `dataReady`, `competeReady`, `canPrepare`, `contentOpened`, `BootLoadingContext` | 10s safety net disabled when `launch` set (`if (launch) return`); `contentOpened` true under opaque splash when `!destinationReady` |
| Splash | `apps/mobile/src/ui/split-reveal-splash.tsx` | `foreground`, `revealed`, `exiting`, `completed`, `useFrameCallback` | Stalls if `AppState` starts `inactive` or frame callback stalls; cover may not block touches |
| Screen registry | `apps/mobile/src/ui/boot-readiness.ts` | `pending: Set<symbol>` via `useBootLoading` / `useBootImage` | Any screen (map, AsyncStorage, SyncReview fallback) can freeze launch forever |
| Account hydration | `apps/mobile/src/lib/compete-store.tsx` | Publishes `freshState()` (`onboardingCompleted: false`) as `loadStatus: "local"` before remote completes | `OnboardingNavigation` treats existing users as incomplete → `/welcome` |
| Sign-in | `apps/mobile/app/athlete.tsx` | Routes to `/onboarding` when `from === "onboarding"` / `guest?.introCompleted`; auto `signUp` on failed `signIn` | Existing users hit post-registration setup and loops |

**Root issue:** “Is the splash done?” and “Where does this account belong?” are coupled, with **many `router.replace` writers** racing before compete is authoritative.

---

## Design principles

1. **Never mix launch splash with account data** — Splash exits on fonts + auth session known + animation (or hard ceiling). It does **not** wait on compete, screens, maps, or AsyncStorage.
2. **Account phase is authoritative** — Routing and setup enforcement use `AccountPhase` derived from compete + auth, not transient `freshState()` published as `local` for live users without cache.
3. **Sign-in ≠ sign-up** — `intent=sign-in` | `intent=sign-up` on auth routes; never infer intent from `from=onboarding` or stale guest keys on success.
4. **Single navigation writer** — `SessionNavigation` (one effect) calls `resolveAppRoute` and `router.replace`. Auth screens dispatch success; they do **not** pick Home vs onboarding.
5. **Fail open on splash** — Hard ceiling guarantees splash cannot stick forever; touch blocking guarantees no bleed-through.

---

## From-scratch architecture: two concepts + policy

```mermaid
flowchart TB
  subgraph launch [Concept 1 - LaunchShell]
    Opened[opened: boolean once per process]
    Splash[SplitRevealSplash + MAX_SPLASH_MS]
    BootOpened[useBootOpened deferred work only]
  end

  subgraph account [Concept 2 - AccountGate]
    Phase[useAccountPhase]
    Compete[compete-store invariant]
  end

  subgraph shared [packages/shared/app-session]
    Policy[resolveAppRoute + resolveSafeNextPath]
  end

  subgraph nav [apps/mobile SessionNavigation]
    Writer[single router.replace]
  end

  Auth[AuthProvider] --> Phase
  Compete --> Phase
  Phase --> Policy
  Policy --> Writer
  Opened --> BootOpened
```

---

## Concept 1: LaunchShell (once per process)

**State:** one boolean — `opened` (starts `false`, flips to `true` once per JS process, never back).

### Dismiss splash (whichever comes first)

| Path | Condition |
|------|-----------|
| Normal | `fontsLoaded` && `!auth.loading` && splash animation done |
| Hard ceiling | `MAX_SPLASH_MS` (default **2500**) after mount |

Hard ceiling **must not** pretend auth finished: if `auth.loading` after timeout, keep splash visible **or** show font fallback only until auth resolves — but animation/`onComplete` must still run so Reanimated/`AppState` cannot deadlock. Practically: timeout forces `splashAnimDone` and touch-safe fade; `opened` still requires `!auth.loading` (and fonts loaded or errored/timed-out per existing root fallback).

Splash does **not** wait on: compete, `useBootLoading`, privacy blocks, Mapbox, home-deck AsyncStorage, SyncReview Suspense.

### Touch blocking

While `!opened`:

- Splash container: `pointerEvents="auto"`, `onStartShouldSetResponder={() => true}`, `accessibilityViewIsModal` where appropriate.
- Children use `BootOpenedContext` === `opened` for `pointerEvents` / a11y hidden (no `|| !destinationReady` exception).

During fade-out: `pointerEvents="none"`. When `opened`: splash **unmounts**; never renders again this process.

### `useBootOpened()`

Keep `BootOpenedContext` + `useBootOpened()` as the single hook for **deferred** heavy work:

- Mapbox prefetch, `NavigationWarmup`, SyncReview moments, `AppUpdatePrompts`, `LiveFieldRefresh`, `OnboardingNavigation` / `SessionNavigation` (routing only when `opened`).

### Delete / stop using for launch

- `BootGate` (`boot-gate.tsx`)
- Legacy boot splashes (`BootSplash` / logo-race / ember) on production path — **SplitRevealSplash only** (keep for `/design` if needed)
- `BootLoadingContext`, `useBootLoading`, `useBootImage`, `useBootRequests`
- `LaunchReadyContext`, `preparedAccount`, `openedAccount`, `launchFinished`
- Post-launch full-screen `ActivityIndicator` in `LaunchGate` on account switch
- All launch-blocking `useBootLoading(...)` call sites (see file plan)

### `split-reveal-splash.tsx`

- Do not wait indefinitely for `AppState === "active"`: run strike via JS timer fallback if `useFrameCallback` does not advance.
- `onComplete` at most once (ref guard).
- Cover uses same touch-swallowing as LaunchShell while visible.

---

## Concept 2: AccountGate (where the user belongs)

### `AccountPhase` (`useAccountPhase()`)

```ts
export type AccountPhase =
  | { kind: "auth-loading" }
  | { kind: "signed-out" }
  | { kind: "hydrating"; userId: string }
  | { kind: "needs-onboarding"; userId: string }
  | { kind: "ready"; userId: string }
  | { kind: "error"; userId: string; message: string };
```

Derived from `useAuth()` + `useCompeteStore()` + **authoritative** `onboardingCompleted` rules (below).

| Phase | UX (splash already open) |
|-------|---------------------------|
| `auth-loading` | Index / empty hop |
| `signed-out` | `/welcome` (via policy) |
| `hydrating` | **Home shell skeleton** (or tab blank paper) — not second full-screen gate |
| `needs-onboarding` | `/welcome` intro or `/onboarding` setup per guest intro + policy |
| `ready` | `/today` (or safe `next`) |
| `error` | Inline Retry + Sign out — **never** auto `/welcome` for signed-in user |

### Compete store invariant (required)

In `apps/mobile/src/lib/compete-store.tsx`:

**For a live (Supabase) user with NO local cache:** do **not** publish `freshState()` as `loadStatus: "local"`. Keep `state: null` and `loadStatus: "loading"` until remote fetch succeeds, returns confirmed empty state for a new account, or fails.

| Outcome | Phase |
|---------|--------|
| Remote `body.state` with `onboardingCompleted: true` | `ready` |
| Remote `body.state` null or `onboardingCompleted: false` | `needs-onboarding` |
| Cache with `onboardingCompleted: true` | `ready` (revalidate in background) |
| Cache with `onboardingCompleted: false` | `hydrating` until remote confirms, then `needs-onboarding` |
| `offlineMode` / demo | Existing local rules: cache miss → `local` + `freshState()` OK |

Track **source of truth** for setup: `remote` | `cache-completed` | `offline` — `required` in onboarding helpers is **only** true when `needs-onboarding` is authoritative, not on transient `freshState()`.

Remove `useBootLoading(true, "sync-review-module")` from `SyncReviewLoadingFallback`; use inline copy + `bootOpened` for presentation timing.

### `OnboardingNavigation` → `SessionNavigation`

Replace mobile `OnboardingNavigation` redirect logic with **one** effect in `apps/mobile/src/session/session-navigation.tsx`:

- Run only when `useBootOpened()` (launch shell open).
- Run only when `AccountPhase` is not `auth-loading` or `hydrating` (for route **enforcement**; hydrating uses skeleton, not welcome redirect).
- Call `resolveAppRoute(...)` from shared; dedupe `router.replace` with last target ref.

Keep **connecting** guard: `/athlete` + connections/tracker/provider params skip setup redirects.

`useOnboardingRequired()` remains for feature gates (recap, updates); `required` === phase `needs-onboarding` (authoritative only).

---

## Shared route policy (`packages/shared/src/app-session/`)

Port path safety from `apps/web/src/lib/auth/login-redirect.ts`; mobile paths without `/app` prefix.

```ts
export type AuthIntent = "sign-in" | "sign-up";

export function resolveSafeNextPath(candidate?: string | null): string;

export function resolveAppRoute(input: {
  phase: AccountPhase;
  authIntent: AuthIntent | null; // cleared after one navigation
  pathname: string;
  guestIntro: { introCompleted: boolean; matchesEmail: boolean };
  nextPath?: string | null;
}): string | null;
```

### Routing rules (signed-in, past `hydrating`)

| `phase` | `authIntent` | Result |
|---------|--------------|--------|
| `ready` | any | `/today` or `resolveSafeNextPath(next)` |
| `needs-onboarding` | `sign-in` | `/onboarding` if intro done for email, else `/welcome` |
| `needs-onboarding` | `sign-up` | same (funnel) |
| `signed-out` | — | `/welcome` |

**Critical:** `sign-in` + `ready` → **never** `/onboarding` or guest Welcome marketing, regardless of guest draft on disk.

Completed account on `/welcome` → policy → `/today` (same as web `resolvePostOnboardingPath` behavior).

---

## Auth UI: intent and presentation

Replace routing use of `from=onboarding`:

| Param | Purpose |
|-------|---------|
| `intent=sign-in` \| `intent=sign-up` | Consumed by `SessionNavigation` after auth success |
| `presentation=onboarding` | UI only: back → Welcome, title “Sign in”, hide athlete chrome |
| `next` | Invite / deep link |

Welcome — “I already have an account”:

```ts
router.push({ pathname: "/athlete", params: { intent: "sign-in", presentation: "onboarding", invite } });
```

### `athlete.tsx`

- On successful **sign-in** (email or social): **do not** `router.replace` to Home/onboarding. Set pending intent (context or `router.setParams`) and let `SessionNavigation` route when phase allows.
- **Minimum interim fix** (until SessionNavigation lands): `router.replace("/today")` on sign-in success only; remove `from === "onboarding"` → `/onboarding` and remove `guest?.introCompleted` from sign-in success paths.
- **Remove** auto `signUp()` fallback inside `submitAuth` when `signIn()` fails — show real sign-in error.
- On **sign-up** success paths from athlete (if any): `intent=sign-up`.

### Guest keys on successful sign-in

**Yes:** clear `GUEST_SIGNUP_PENDING_KEY` on every successful regular `signIn()` (and OAuth sign-in for existing accounts). Optionally clear or ignore guest intro draft when `guestIntroForAccount(..., user.email)` is null so stale aborted signups cannot steer routing.

### Sign out

`signOutToLanding`: `await signOut()` then policy → `/welcome`. No splash replay (`opened` stays true).

---

## Edge-case matrix

| Scenario | Behavior |
|----------|----------|
| Fresh reinstall, signed out | Splash ≤ max(normal, 2.5s); phase `signed-out` → `/welcome`; no touch bleed |
| iOS permission prompt, `AppState` inactive | Timer + animation fallback; hard ceiling still exits splash |
| Sign-in existing prod user, no cache | Sign-in → `/today` intent; phase `hydrating` → Home skeleton; remote `onboardingCompleted: true` → `ready`; never `/welcome` / setup |
| Existing user, cache complete | Phase `ready` under splash; Home when shell opens |
| Cache `onboardingCompleted: false` | `hydrating` until remote; then `needs-onboarding` if confirmed |
| New sign-up from Welcome | `saveCompletedIntro` + pending key; phase `needs-onboarding`; intro done → `/onboarding` |
| Demo / offline | No remote; cache miss → `local` rules as today |
| Wrong password | Sign-in error only; no silent sign-up |
| Sign out | `signed-out` → `/welcome` |
| Account A → out → B | Splash does not replay; skeleton during `hydrating(B)` |
| Remote fail + cache | Stay `ready` + stale/offline UX |
| Remote fail + no cache | Phase `error`; Retry / Sign out |
| OAuth `/auth/callback` | After `!auth.loading`, policy routes (signed-in → `/today` hop) |
| Invite | `next` / invite params through `resolveSafeNextPath` |
| Tracker OAuth during onboarding | `connecting` guard unchanged |
| Reduce motion | Instant complete + same `opened` rules |
| Fonts error/hang | Existing font fallback + splash ceiling |
| BlockPrivacyGate | Does **not** block splash; cache-first + Retry inside authenticated tree |
| Mapbox / deck dismissals / SyncReview | Inline skeletons; never block launch |

---

## File-by-file plan

### Delete

- `apps/mobile/src/ui/boot-gate.tsx`
- `apps/mobile/src/ui/boot-splash.tsx` (and unused legacy variants after import check)

### Rewrite / simplify

| File | Change |
|------|--------|
| `boot-readiness.ts` | Only `BootOpenedContext` + `useBootOpened()` |
| `launch-gate.tsx` | Single `opened`; sibling splash; timeout; touch blocking; no `LaunchReadyContext`, no post-launch spinner |
| `split-reveal-splash.tsx` | Inactive AppState + timer fallback; touch blocking; once `onComplete` |
| `compete-store.tsx` | No-cache live user invariant; remove SyncReview `useBootLoading` |
| `onboarding-navigation.tsx` | Export `useAccountPhase`; thin wrapper or merge into `session-navigation.tsx` |
| `athlete.tsx` | Intent; no sign-in → onboarding; no auto sign-up |
| `_layout.tsx` | Remove `BootGate`; `LaunchGate` + `SessionNavigation`; stack always mounted under splash |

### Remove `useBootLoading` / `useBootImage` call sites

- `compete-store.tsx`, `geographic-course.tsx`, `home-deck.tsx`, `today.tsx`, `(tabs)/_layout.tsx`, `welcome.tsx`, `club-rival-card.tsx` — use skeletons / `bootOpened` prefetch instead.

### Add

- `packages/shared/src/app-session/route-policy.ts` (+ tests)
- `apps/mobile/src/session/session-navigation.tsx`
- `apps/mobile/src/session/use-account-phase.ts`

### Tests

| File | Focus |
|------|--------|
| `launch-gate.test.ts` (replaces `boot-gate.test.ts`) | Timeout, inactive AppState, touch blocking, single-shot `opened` |
| `split-reveal-splash.test.ts` | Timer fallback, `onComplete` once |
| `route-policy.test.ts` | Sign-in ready → today; hydrating never welcome; sign-up funnel |
| `onboarding-navigation.test.ts` | Live sign-in no cache: stay pending, never `/welcome` |
| `compete-store.test.ts` | No-cache does not emit `local` + `freshState` before remote |
| Update mocks in route/onboarding/geographic tests | Drop `BootLoadingContext` |

---

## Implementation PRs (suggested order)

1. **Shared `resolveAppRoute` + `AccountPhase` types + tests** (no UI).
2. **Compete invariant** (no-cache live → `loading` until remote).
3. **LaunchShell** (rewrite `launch-gate`, splash fixes, delete `BootGate`, remove launch `useBootLoading`).
4. **`useAccountPhase` + `SessionNavigation`** (replace onboarding redirect writer; athlete intent + sign-in fixes + guest key clear).
5. **Cleanup** (dead code, test migrations, telemetry: `opened`, `account_phase`, splash `exit_reason`).

---

## Pre-coding tightenings (included in implementation)

1. **Auth boot** — `getSession()` wrapped in `Promise.race` with **5s** timeout in `AuthProvider.boot()` so `auth.loading` cannot hang forever.
2. **Splash fade** — `SplitRevealSplash` uses **FADE_MS + 100ms** JS fallback if Reanimated `withTiming` completion is dropped (`AppState` inactive).
3. **Single writer** — Remove competing `<Redirect>` from `(tabs)/_layout` and completed-user redirect in `welcome.tsx`; `SessionNavigation` only.
4. **`authIntent`** — Held in `AuthIntentProvider` ref (`setPendingAuthIntent` / `consumeAuthIntent`), not URL params, across hydrating → ready.

---

## Confirmed decisions

| Decision | Choice |
|----------|--------|
| Splash hard timeout | **2500ms** forces animation completion; **`opened` still requires `!auth.loading`** (and font gate) |
| Email auto-signup on failed sign-in | **Remove** |
| Clear `GUEST_SIGNUP_PENDING_KEY` on successful sign-in | **Yes** |
| Launch blocks on data/screens | **No** |
| Second full-screen spinner on account switch | **No** — skeleton only |
| Single route writer | **`SessionNavigation` + `resolveAppRoute`** |

---

## Telemetry

`app_launch_completed` includes: `cover_opened_ms`, `shell_exit_reason` (`normal` \| `timeout`), `account_phase` (first frame after `opened`), `route_policy_target` (first `SessionNavigation` replace), plus existing font/auth/cache/home marks. Mobile records via `markLaunch` / `markAccountPhaseAtOpen` / `markRoutePolicyTarget` in `launch-timing.ts`.

---

## Summary

**LaunchShell:** one `opened`, fonts + auth + animation (+ ceiling), never data. **AccountGate:** `AccountPhase` + compete no-cache invariant. **Policy:** shared `resolveAppRoute` + **SessionNavigation** as the only enforcement writer. **Auth:** `intent` / `presentation`, no sign-in → onboarding, no silent sign-up. This merges the two-concept mobile rebuild with shared routing semantics from the earlier app-session draft without a heavyweight global reducer or launch-time screen registry.