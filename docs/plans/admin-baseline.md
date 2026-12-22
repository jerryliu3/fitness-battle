# Admin revamp — PR 01 baseline and regression safety

This is the capability contract for [the admin revamp plan](admin-revamp.md). PR 01 adds documentation and regression tests only; it does not alter production UI, API handlers, schemas, scoring or data.

**Baseline:** main commit `3b64e9a31b51070ca8c6b9cb4fa7e0eda4621c04` (inspected 2026-12-22). The four current admin pages and nine API handler paths were verified against that revision. The old `/admin/*` URLs redirect to `/app/admin/*` via middleware; retain subpaths and query strings where currently supported.

## Capability inventory

Every row below must have an equivalent after the redesign. "Future" is a proposed home, not an implementation in this PR.

| Current capability | Current implementation / API | Future home / PR |
| --- | --- | --- |
| Login redirect, non-admin rejection, legacy admin aliases, current tab navigation | `middleware.ts`, `lib/auth/admin-access.ts`, `features/you/admin-shell.tsx` | Dedicated shell / 02 |
| Local copy current account, join running, add 5 km session, advance one day | `app/app/admin/page.tsx` — cloned or fresh in-memory state and shared reducer; no mutation API | Sandbox / 13 |
| Close local round, show/replay results, dismiss/acknowledge preview, reset, inspect enrollments/results | Same page; `WeekReveal` preview and local reducer | Sandbox / 13 |
| Load target account (defaults to current account); inspect name, enrollments and recent results | GET `/api/admin/compete?target=UUID` | Athletes / 11–12 |
| Settle due rounds; close current round early | POST `/api/admin/compete`; reason, exact SETTLE confirmation, revision, action ID; audit receipt; refresh self | Athletes / 12 |
| Load athlete scenario preview, sport selection, generated count, enrollments, fields and recent results | GET `/api/admin/scenarios` | Athletes / 11–12 |
| Add activity (sport, distance/duration, timestamp, Open/Verified where eligible); remove lab activities | POST `/api/admin/scenarios`: add-activity, reset-activities | Athletes / 12 |
| Register, stop/resume renewal, remove registration | Same API: register, stop-renewal, resume-renewal, remove-registration | Athletes / 12 |
| Join opponent's field; arrange overtake in either direction with score track | Same API: join-field, overtake | Athletes / 12 |
| Mark latest sport results unseen / replay | Same API: replay-results | Athletes / 12 |
| Load selected athlete's active fields; end field and schedule Monday; end field and restart now | GET/POST `/api/admin/fields`; exact WAVE confirmation, reason, field ID/revision, action ID, receipt | Waves / 07 (link from Athletes) |
| List/refresh routes, active rotation, frozen/upcoming assignment counts, surface usage | GET `/api/admin/routes` and `lib/admin-route-overview.ts` | Courses / 04 |
| Create/edit route ID, name, location, active status; import continuous GPX or raw coordinates; inspect preview/distance/point count | GET by ID and POST `/api/admin/routes`; `validateAdminRoute`, `parseAdminRouteGpx` | Courses / 05 |
| Match single route or all active routes, select travel mode (walk/hike/bicycle/road_bike/drive), inspect raw/matched geometry, QA flags and active source | POST `/api/admin/routes/match`; Geoapify setup required | Courses / 05 |
| Inspect server/client-managed surfaces; change onboarding overtake route | POST `/api/admin/routes/surface`; onboarding only | Courses / 05 |
| List/refresh wave assignments, select wave, rotation vs override, started/upcoming | GET `/api/admin/routes?waveParticipants=1` | Waves / 06 |
| Preview assigned catalog course (not guaranteed frozen snapshot); override only upcoming assignment | GET route by ID; POST `/api/admin/routes/assign` | Waves / 06 |
| Apply catalog geometry to selected eligible wave or all eligible in-progress weeks | POST `/api/admin/routes/refresh-snapshots` | Waves / 06 |
| Inspect seated participants by field/sport, display name, account ID and available email | `lib/admin-wave-participants.ts` via GET routes | Waves / 07 |
| List editions, sport/format, schedule, entrant count, publication and lifecycle | GET `/api/admin/special-events` (100 editions; 50 templates) | Special events / 08 |
| Create/edit using all 8 presets, sport, title/subtitle, slug, series key, publication, 4 schedule times and 4-axis config + division | POST special-events, shared preset builder and validators | Special events / 09–10 |
| Save, save and publish, publish/unpublish, finalize, settle round | POST/PATCH special-events; authorized RPCs | Special events / 08–10 |
| Save/update repeat template (current UI cadence 1–4 weeks; validator allows 1–8), pause/resume, run scheduler | POST template and PATCH materialize_templates | Special events / 08–10 |
| Cross-workspace operational triage | No dedicated page currently | Overview / 14 |

### Existing special-event formats

Daily Survivor, Weekly 1v1 Bracket, Crew Relay (Locked), Crew Relay (Random), Country 3v3 Squads, City 3v3 Squads, Random Squads 2v2, Invited Pairs 2v2. Preserve discriminated grouping, match, cadence, scoring and division configuration. Use the shared validators and timezone helpers; do not assume every preset is a one-week event.

## Safety contracts (non-negotiable)

- Middleware recognizes both admin path prefixes, denies unauthorized signed-in users, sends guests to login, and forbids production demo authorization. Client shell guards are not a substitute for API checks. Current shell additionally requires Supabase mode for its children.
- API authorization verifies a confirmed authenticated user with an admin email; privileged Supabase access stays server-only. Origin checks reject cross-origin writes; server selects actor, not browser payload.
- Settlement, scenario and field operations require existing reason/confirmation/version contracts. Successful audited operations return an action ID; stale or failed operations must not present a successful receipt. Do not issue production writes to verify UI.
- The weekly close boundary is Monday 00:00 America/New_York; daily registrations and wave starts have separate existing benchmark rules (see `docs/coding-principles.md`). Do not equate calendar week start with every field wave start.
- Catalog routes and frozen weekly/event venue snapshots are separate. Route overrides reject already-started waves; eligible snapshot refresh is an explicit operation, not an automatic catalog edit. Raw geometry survives failed/flagged matching as defined by existing logic.
- Ended events and actually settled database editions are distinct (the shared phase helper returns settled after end time even when settledAt is null). Preserve product helper semantics; derive operational state separately in PR 08.
- The local Round lab owns sandbox state; its controls must never call admin mutation routes or refresh persisted account state. Database-backed scenario actions are real writes, even on test accounts.

## Regression coverage

| Contract | Existing verification at baseline |
| --- | --- |
| Admin path, configured email and mode guards | `lib/auth/admin-access.test.ts`, `middleware.test.ts`, `lib/admin-auth.test.ts` |
| Settlement authorization, explicit confirmation, conflict, atomic audited commit, no persisted simulation clock | `app/api/admin/compete/route.test.ts`, `lib/admin-settlement.test.ts`, `supabase/tests/admin-round-transaction.sql` |
| Scenario preview, delayed target switch, confirmation, stale revision, server-derived activity and opponent scope | `features/you/admin-scenario-controls.test.ts`, `app/api/admin/scenarios/route.test.ts`, `lib/admin-scenario.test.ts`, `supabase/tests/admin-compete-scenarios.sql` |
| Field confirmation, selected field/version, target switch | `features/you/admin-field-controls.test.ts`, `app/api/admin/fields/route.test.ts`, `lib/admin-field-wave.test.ts`, `supabase/tests/admin-field-wave.sql` |
| Route GPX, geometry validation, catalog vs detail, revisions/conflicts, matching | `features/you/admin-route-controls.test.ts`, `app/api/admin/routes/route.test.ts`, `routes/match/route.test.ts`, `lib/admin-route-input.test.ts`, `lib/admin-route-overview.test.ts`, `supabase/tests/admin-race-routes.sql` |
| Snapshot refresh, route reassignment | `app/api/admin/routes/refresh-snapshots/route.test.ts`, `supabase/tests/admin-assign-weekly-race-route.sql` |
| Special event validation, publishing/update, duplicate slug, finalization, templates and scheduler | `app/api/admin/special-events/route.test.ts`, `packages/shared/src/special-events.test.ts`, `supabase/tests/special-events-*.sql` |
| Database audit permissions | `supabase/tests/admin-audit-access.sql` |

Web paths are relative to `apps/web/src` unless otherwise indicated.

New coverage in PR 01:
- `app/api/admin/routes/assign/route.test.ts`: authentication/origin, invalid route/time, actor integrity, no-store, frozen-wave conflict and missing route.
- `app/api/admin/routes/surface/route.test.ts`: authentication/origin, onboarding-only restriction, invalid route, actor integrity, no-store and missing route.
- `app/app/admin/page.test.ts`: actual Round lab local controls with mocked account context, network and presentation boundaries; verifies live state remains untouched, local preview is used, resets correctly and no fetch or persisted refresh occurs.

These tests mock external data sources; no production mutation is attempted. Further endpoint and lifecycle coverage belongs with the corresponding feature PR.

## Visual baseline and known gaps

Source observations, not authenticated screenshots:
- The admin is rendered by the consumer PlayLayout/PhoneShell; `admin/layout.tsx` is a pass-through. The shared shell can gate account loading, display consumer navigation and force full-width button styles. The admin content itself is a single 1120px max-width card and wrapped button navigation.
- Round lab mixes local testing, live settlement and scenarios; account lookup requires UUIDs, and field controls depend on the athlete target.
- Courses use a bordered table and an editor below it; map matching and raw/matched maps are separate. Catalog summaries omit match QA metadata.
- Waves use a clickable assignment row with detail below it, and the preview fetches the current catalog route, not necessarily the frozen snapshot. Participant fetching can include many waves/emails.
- Special events open with a large configuration form, raw JSON and ISO time strings, then editions and templates below. Ended vs settled is ambiguous.
- Shared route requests clear status upon reload (mutation feedback may disappear); all these issues are deferred to their specified redesign PRs.

### Authenticated screenshot checklist — outstanding

No screenshots were captured because a safe local app checkout and authenticated development instance were unavailable. Do not substitute production screenshots or mockups. Before PR 02 is merged, run the unmodified baseline locally against local Supabase and a seeded authorized account, with no production credentials. Capture all four pages (Round lab, Routes, Waves, Special events) at 1440 and 390px light/dark; include opened editors, populated/empty states, and record any overflow or keyboard issues. Store images only with synthetic data, no real emails/UUIDs. At 1024/768px also check nav wrapping and layout. Retain the baseline commit reference for reproducibility.

## Verification and local review

The GitHub check **Typecheck & Test** for baseline commit passed ([CI job](https://github.com/jerryliu3/fitness-battle/actions/runs/51008831016/job/157479833103)); its workflow runs frozen install, typecheck, UI contract and test. This is evidence for the unchanged base only, not the new tests. Local shallow clone of the repository failed with an SSL certificate chain error; certificate verification was not disabled. The authenticated GitHub connector was used to inspect and commit source. Local install, tests, lint, build, database tests and screenshots were therefore not executed. No new local test failures are claimed; status is unverified until CI or a trusted checkout runs the checks.

From the repository root in a trusted development environment (Node 22, pnpm 9.15.4):
```sh
pnpm install --frozen-lockfile
pnpm --filter @fitness-battle/web exec vitest run src/app/api/admin/routes/assign/route.test.ts src/app/api/admin/routes/surface/route.test.ts src/app/app/admin/page.test.ts
pnpm typecheck
pnpm lint:ui
pnpm test
pnpm build:web
```

For screenshot review, follow [setup-plan](../setup-plan.md) using local Supabase, configured local web environment and seeded confirmed admin. From repo root:
```sh
pnpm supabase start
pnpm dev:web
```
Open `http://localhost:3000/app/admin` and the three child pages. Don't run settlement, publish, restart, or refresh-snapshot writes against real accounts.

## PR 01 release gate

- [x] Source capability matrix and future home documented.
- [x] Missing focused regression tests added without changing application behavior.
- [x] Base CI result and local verification limitations recorded.
- [ ] New tests pass in PR CI or trusted local environment.
- [ ] Authenticated local screenshots attached/reviewed.

Keep the PR unmerged until remaining verification is reviewed; do not start PR 02 until the dependency is accepted. Rollback: revert the PR (documentation and tests only; no migrations or data writes).
