# PostHog observability

PostHog is enabled for **preview and production** builds when a project key is
present and `resolveTelemetryEnvironment` allows it (local development and demo-data
sessions stay out of the same quotas).

Data lives in your PostHog project; retention and quotas follow your PostHog plan
(not in-app cache files).

## What ships today

### All platforms (contract)

Event names and property shapes live in `packages/shared/src/telemetry.ts`.
Properties are passed through `sanitizeTelemetryProperties` (no tokens, biometrics,
or GPS).

### Mobile (`posthog-react-native`)

| Source | Events / behavior |
|--------|-------------------|
| SDK | Application lifecycle (open / background) |
| `MobileScreenTracker` | `screen_viewed` + `$screen` on route changes (`screen`, `tab`, `previous_screen`, `duration_ms` on prior screen) |
| Auth | `identify(supabase user id)` when signed in; `reset()` when signed out |
| `LaunchGate` | **`app_launch_completed` once per cold start** when the launch cover opens (milestone ms, cache hit flag, platform) |
| Onboarding globe | `onboarding_screen_*`, `globe_*`, `sport_card_selected` |

**Free-tier defaults:** touch autocapture is **off**. Session replay is **off** unless
`EXPO_PUBLIC_POSTHOG_SESSION_REPLAY=true` (replay is costly on PostHog free tier).

Optional deep dive: `EXPO_PUBLIC_TRACE_LAUNCH=true` still writes `launch-timing-*.json`
to the app cache (preview profile); PostHog is the cross-user aggregate.

### Web (`posthog-js`)

| Source | Events / behavior |
|--------|-------------------|
| SDK | `$pageview`, `capture_pageleave`, DOM autocapture, session recording (inputs masked) |
| `PostHogPageTracker` | `screen_viewed` (same shape as mobile) |
| Auth | `identify` / `reset` |
| Onboarding globe | Same custom events as mobile |

Web does not yet emit `app_launch_completed` (no native launch cover).

### Defined but not wired

These names exist in `TelemetryEventMap` but have **no production call sites** yet:

`cta_clicked`, `onboarding_step_completed`, `battle_joined`, `tracker_connect_*`,
`tracker_sync_failed`, `workout_logged`.

## Free tier guidance

1. Prefer **sparse custom events** (`app_launch_completed`, funnel steps) over
   autocapture noise.
2. Keep **session replay** opt-in on mobile; use web replay sparingly when debugging UX.
3. Use PostHog **filters** on `app_launch_completed.cover_opened_ms` and
   `account_cache_hit` before adding more launch instrumentation.
4. Avoid high-cardinality properties (activity ids, emails, raw routes).

## Next wiring candidates

- Tracker OAuth / sync outcomes (`tracker_connect_*`, `tracker_sync_failed`)
- Battle join (`battle_joined`)
- Primary CTAs via `cta_clicked` (single `id` per surface, not free-text labels)