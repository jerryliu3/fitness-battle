# Fitness Battle Coding Principles

## Monorepo Architecture & Standards

1. **pnpm Workspace**:
   - `apps/mobile`: Expo Router app.
   - `apps/web`: Next.js App Router (web shell + API routes).
   - `packages/shared`: Pure platform-agnostic business logic, scoring, period calculation, and types.
   - `packages/pursuit`: DOM Three.js Arena 3D (`LivePursuit`) for Next and Expo web; native embeds via `/arena-scene` WebView.
   - `packages/rankings`: Road race leaderboard ingest and time parsing.
   - `supabase/`: Migrations and database functions.

2. **Platform-Agnostic `@fitness-battle/shared`**:
   - Must NEVER import React, React Native, Expo, Next.js, or DOM globals (`window`, `document`, `localStorage`).
   - Pure inputs, deterministic outputs.
   - `@fitness-battle/pursuit` is web-DOM only (not for React Native native modules).

3. **Period & Settlement Model**:
   - Default periods run weekly from Monday 00:00:00 America/New_York to next Monday 00:00:00 America/New_York (half-open: `[start, end)`).
   - Sport registration (including onboarding) queues the next 06:00 America/New_York benchmark, today if it has not passed, otherwise tomorrow. All waves close at the following Monday 00:00 (displayed Sunday 11:59 PM ET); renewals start Monday 06:00. Calendar training/streak weeks retain Monday midnight bounds.
   - Registrations remain cancellable before their benchmark. No competitor identities, rankings or competition awards are shown while queued. At/after start, the database assigns all eligible registrations together, prefers nearby entry ratings (maximum solo spread 400), fills to eight with stable generated competitors, and freezes that field. Only registered Crew members in the same wave share its Crew field. A Crew departure cannot remove members or erase an already-started field.
   - `wave_enrollments.registered_at` and `field_id` are database-owned metadata; `week_fields` owns bounds and the frozen roster. Clients cannot directly mutate registrations. Resolve authorized real fields before settlement; a missing/failed roster must not be scored using fallback estimates. See [daily waves](daily-waves.md).
   - Settlement occurs on week close, archiving place and Elo rating updates.
   - Competition input facts have database acceptance timestamps and immutable revisions. Only versions accepted before the exclusive deadline affect a closed wave; late imports/edits remain training history. The authenticated server derives score documents; direct client rating/result/receipt writes are revoked. Require the server service-role configuration for account commits and never expose it to clients. See [local verification](reviews/daily-waves/local-verification.md).
   - Standings and places are 1-indexed (`place >= 1`). GPS events rank exact weekly distance; points events rank exact effort. Equal totals share a place and skip the occupied subsequent places (1, 2, 2, 4); display rounding does not create ties. Tied score settlement uses the average of their occupied positions. Sleep contest scores follow the same tie rule. Archived results are not rewritten.

4. **Security & Data Integrity**:
   - Database functions marked `SECURITY DEFINER` must set `SET search_path = ''` and check `auth.uid()`.
   - Never expose third-party client secrets (e.g., Strava client secret) on client devices or public bundles.
   - OAuth state parameters must be HMAC-signed with expiration; production must not fall back to a hard-coded signing secret.
   - API routes that touch RLS-backed tables should use `createRequestClient(request)` so mobile Bearer tokens see `auth.uid()` the same way cookie sessions do.

5. **Testing, Verification & Quality Discipline**:
   - Every semantic change to scoring, Elo calculations, period bounds, or database models must ship with unit tests in Vitest.
   - Code must cleanly satisfy TypeScript typing (`pnpm typecheck` without `--skipLibCheck` on local application code).
   - **Verification Execution Policy (Do Not Run Autonomously)**: Agents and developers should NOT run slow, full-repo type checks (`pnpm typecheck`), test suites, or production builds after every minor edit, rebase, merge conflict resolution, or CI fix.
   - **Only run verification when**: (1) explicitly instructed or approved by the developer (e.g. "verify this", "run the tests"), OR (2) all planned implementation work across the entire task/PR is completely finished and ready for final delivery (unless explicitly instructed "do not verify").
   - When asked to "fix CI, do not verify" or "resolve conflict and push (do not verify)", immediately commit and push without running local verification suites.

6. **Minimal Fixes, Simplification & Code Review**:
   - **Smallest Correct Change**: Keep diffs minimal, clean, and robust. Avoid speculative abstractions, verbose defensive wrappers, unnecessary configuration, or duplicate write paths.
   - **Maximize Component & Logic Parity**: Share logic between web and mobile via `@fitness-battle/shared`. Use identical component styling and semantics rather than branching categories.
   - **Recursive Simplification & Cleanup**: Perform a dedicated review pass on every PR/task for bugs, correctness gaps, unnecessary complexity, and tech debt cleanup before declaring completion.
   - **Ambiguous Product Decisions**: Never guess on ambiguous product or UX logic; hold off on implementation and ask the developer for confirmation.
   - **Testing Guidance**: When changes are ready for developer verification, provide the exact working directory and commands to test locally (e.g. via iOS simulator or web dev server).

Crew’s visible shared-week progress and standings read aggregate counted activities through `crew_week_totals`, authorized by active membership. Exclude sample/demo, history, pending/excluded and future activities. The feed and manual share action are retired; legacy entry endpoints remain for older clients. Apply the additive totals migration before deploying the corresponding API.

Admin tooling stays behind the admin UI/API boundary: authorization, privileged roster reads, audit writes and test orchestration belong there. Normal clock advancement uses `rollClock(state, now)`. Both ordinary clock advancement and admin orchestration use the same `settleCompetition` rules; callers may supply existing real-field snapshots without introducing admin modes into product scoring.

Eligible counted activity awards +1 per rank-priced volume milestone immediately (milestones only add). Weekly field placement still uses normal Elo when you competed; a week with zero counted effort decays toward the floor instead of a last-place loss. Entry rank fixes the milestone price for that round (Beginner/Developing/Active/Steady/Strong/Elite/Olympian/Champion: 1/1.5/2/2.5/3/4/5 times the base). Bases: 1 mile running/walking, 5 miles cycling, 30 minutes strength. Open and GPS keep independent receipts; only opted-in sports earn. Future, sample, pending and excluded rows do not earn. Durable `effort_milestones` high-water receipts survive activity exclusion, replay, round settlement and result-history truncation. Apply the activity milestone migration before deploying clients; admin settlements store the same receipts. Sleep scoring remains separate.

Crew Start Line sessions are authenticated membership-scoped intentions. Any active member can create; only the organizer can cancel. Time changes require cancellation and a new ticket. Creating a ticket joins its organizer; RSVP insert/delete is idempotent, locks against cancellation, closes at start, and never writes activities or scores. Times are UTC instants with an explicit display timezone (initial UI: America/New_York). DST gaps are rejected and repeated wall times choose the earlier occurrence. Upcoming sessions are bounded to 20 per crew and 180 days ahead. No automatic notifications or recurring plans are introduced.

Weekly congratulations and repeat choices require actual archived field membership and matching settled results for both athletes. Generated peers and past-self are never recipients. Actions are independent and reversible; one-sided repeat choices are private. Mutual repeat interest is consumed by one future solo seating attempt within 21 days of the source field close, subject to active sports, matching sport/track, score gap ≤400 and free capacity. Existing seats are never moved; Crew seating retains precedence. Status distinguishes saved, mutual, actual shared assignment, unsuccessful attempt and expiry. Progress can reopen the latest week as later participants settle. No friends, live duel, messages or notification system is added.


Presentation for earned progress is shared through `training-view.ts`: calendar buckets and the atlas use Eastern half-open bounds; week/month/year means daily/clipped-week/monthly hour buckets. Only eligible, non-future counted activity is included. `effortPointProgress` reads existing milestone receipts and locked round prices without changing scores or inferring per-activity awards. Removal keeps high-water awards intact. Positive score animation must establish its baseline after hydration and reset across account/sport scope changes.

Crew previous-week distance is provided by the additive membership-authorized `crew_previous_week_totals` RPC. It sums only current active members, the crew's sport and the previous Eastern calendar week, excluding sample, history, pending and excluded rows. A zero or failed comparison remains unavailable as a last-week comparison. The shared-week visual separately labels the crew’s configured distance goal as Shared distance target; without a configured goal it may use a positive last-week baseline. Never label configured goals as previous-week activity. Existing session-target formats remain sessions. Portrait reads are limited to authorized roster/member IDs through the authenticated request client and do not widen profile policies.


Sync confirmation is a presentation gate, not another ingestion or scoring path. Preserve durable server ingest and apply through the existing reducer. Changed eligible non-future synced activities are held in a memory-only, account-scoped full-screen receipt, including newly imported older dates. Confirm applies selected activities exactly once before event reveal; deselected activities are marked excluded before the scoring reducer runs. Existing disposition is updated through the existing action before merging an updated activity. Previously earned high-water awards remain durable. Close/skip or day rollover applies quietly. Refresh must not replace a pending receipt. Samples are labeled previews and never receive competition credit. On native Home and Compete, automatic reads detect new synced activities without opening the receipt. Pull-to-refresh presents pending activities after its animation settles. A confirmed pending receipt can show a brief pull hint until three pulls have been recorded for that account and tab. Automatic refreshes can keep updating standings while server-synced activities await review. An open receipt stays protected until it is resolved.

Weekly activity streaks are presentation derived from counted non-sample, non-future activity with positive volume in any sport. Weeks use the existing Eastern Monday–Monday bounds. Until the current week is active, show the immediately preceding consecutive streak dimmed; a missed complete week breaks it. Manual counted activity qualifies, while a freeze alone does not. Streaks do not change ratings or settlement writes. Authenticated synthetic accounts follow ordinary session and membership authorization; only backend-unconfigured offline previews use local fixture paths.

Geographic 3D scenery uses `race_routes` as its live catalog and `weekly_event_venues` as a
frozen snapshot keyed by Eastern competition week plus event (`running` / `cycling` /
`walking` / `strength` / `sleep`). A seeded weekly shuffle assigns distinct active
routes per event when the catalog has enough entries. The authenticated
`competition_route` RPC checks field membership (or sleep registration) and
creates the assignment on first read. Strength and sleep use pin-only venues on
the Sporting World globe; distance events still render full Mapbox courses. An empty catalog makes 3D unavailable without blocking field seating; a
later retry can assign a reactivated route. The catalog and assignment tables have no
athlete write grants. Catalog edits must not rewrite active or historical route
snapshots. Bundled sample routes are only for local demo and debug previews.
The owner-only admin route API uses the existing server authorization and service
client. Catalog saves use the service-only `admin_save_race_route` RPC with the
observed `updated_at`, locking and audit insertion in one transaction. Route IDs
are immutable in the editor; deactivate catalog entries instead of deleting saved
history. GPX import is admin scenery only and never writes activities or scores.

Account field hydration covers every current sport enrollment, using the existing
seating RPC for open fields and authorized reads for Crew fields. A preferred
`crewBoard` remains for Crew consumers; each enrollment also carries its own
transient `fieldBoard` roster and Open/GPS totals. Standings only use a snapshot
matching that enrollment's sport, bounds and Crew context. All field snapshots
are stripped before durable account writes and refreshed with server snapshots,
including while the athlete has an unsaved draft. Synthetic accounts use the same
membership path; a missing field is not repaired with a replay fixture fallback.

Mobile athlete blocks are private, directed, reversible account choices. A blocked athlete's visible identity, markers, and activity are suppressed for the blocker while field membership, lane geometry, rank, totals, and results remain unchanged. New automatic fields exclude either-direction blocks, including repeat preferences; an existing field is not reseated. A new Crew field containing a blocked pair is unavailable until the conflict is resolved. Block choices are read from the database before rendering authenticated mobile views; failed reads must not silently reveal blocked athletes. Mobile reloads the block list on startup, sign-in/account switches, and successful block/unblock actions (plus explicit retry), not on background returns; resuming must not reset the privacy gate or navigation tree. Reporting is a separate action sent through the authenticated support-email flow.

Mobile cold starts compare an authenticated server snapshot against the same account's clean durable local cache before replacing it, using the same sync-review gate as foreground refresh. First loads without a cache establish a quiet baseline; restored unsaved drafts retain conflict/recovery handling. Detection compares activity IDs and meaningful activity fields, not workout dates or tracker last-sync timestamps, so late imports of older workouts can still appear. This is device-local presentation state, not a cross-device acknowledgement ledger.

Daily health readings (steps, resting heart rate, HRV) are server-owned in `public.daily_health_readings` with select-only authenticated grants and owner RLS policies. Trigger-based merging ensures separate feed deliveries (such as Garmin dailies and HRV) do not overwrite each other. Client-reported or provider-synced sleep records union overlapping intervals to prevent artificial duration inflation from multiple recording devices.


Effort Score history is presentation of authoritative committed rating changes.
The additive `effort_score_events` migration records old/new Open and GPS scores
with database time in the same transaction as `sport_ratings` updates. Unchanged
writes and rollbacks create no history. History is owner-readable through RLS;
athletes cannot insert, update or delete it, and incoming account documents cannot
supply it. Hydration and save acknowledgements read persisted events. A batch is
one committed change, and historical milestone receipts must not be converted into
fictional dated awards. Apply this migration before deploying the corresponding
account reader. Existing milestone thresholds, receipts and settlement rules are
unchanged.

### Native presentation lifecycle and crash investigation

Retained scenes stop presentation clocks on both screen blur and app inactivity.
Live chart halos use native view opacity/scale animation; do not drive repeating
SVG props through JS Animated timers, which can repeatedly commit Fabric layout
and walk retained scroll hierarchies. Automatic overtake playback counts active
time only, cancels frames immediately on inactivity, and preserves its progress
across resume. Geographic camera effects wait for an active, ready scene. WebView
content-process termination resets bridge readiness and uses the existing
unavailable fallback. These are rendering changes, not scoring or ingestion changes.
See [the iOS crash investigation](reviews/ios-crash-audit-2026-10-31.md) for device
evidence, confidence limits and the required release-device verification.

Overtake totals are server-owned presentation receipts. Canonical field snapshots
use metric units and the same `competitionMoments` comparator as replay; GPS sports
use their existing competition track, so Open and GPS do not double-credit a pass.
The first server snapshot or a new wave establishes a quiet baseline. A positive
own crossing yields one receipt per sport/account revision, storing its complete
replay plan. The service-only `save_compete_account_with_overtakes` wrapper uses
the existing account lock, optimistic revision and accepted-input checks, then
commits the ordinary save, receipts, baseline and profile lifetime increment in
one transaction. A failed/retried revision cannot add credit. Client-supplied
lifetime totals and replay acknowledgements cannot award passes. Excluding and
later re-including volume can create another crossing under the existing replay
comparison semantics; these are crossing counts, not unique-opponent awards.

Apply the additive atomic-overtake migration before deploying the account reader
and writer. Existing historical passes are not reconstructed. Native authenticated
receipts use committed server plans; local detection remains for losses and debug
previews. Receipt presentation is acknowledged per device; the receipt table is
not yet a cross-device presentation acknowledgement ledger. Ordinary ingestion
remains durable before the account review/commit; only the account-save side is
atomic with the overtake writer.

Account GET establishes missing wave baselines and updates rival positions only
when own volume has not grown. A positive imported own move waits for the account
PUT after sync review, so deselected volume cannot earn an overtake receipt.

Account hydration also returns the latest 50 committed overtake receipts for the
current wave. This recovers presentation when a successful commit's response is
lost. Receipt IDs normalize timestamps; per-device acknowledgement suppresses
already-viewed plans. Historical-wave receipts remain durable but do not interrupt
the current wave's experience.

Product UI and client account actions do not label or special-case anyone as a
demo or sample account. Provenance stays in the database and admin tools.
Every profile row, including reserved Alice-field fixture accounts, keeps
ordinary sessions, ownership, field membership, blocking and reporting.
Week fields, recovery boards, and benchmark boards contain only profile accounts.
Open matching fills empty seats from the same ten stored house accounts in
every sport, every week. Those accounts keep profiles, ratings, and counted
workouts.
Crew fields stay limited to their registered members. Generated filler ids are
not seated.
Administrative fixture reseeding
requires explicit approval for active frozen fields and refuses unrelated live
members; the ordinary seating path and historical results remain unchanged.

Account PUT applies validated activity dispositions before settlement or milestone
calculation. Newly ingested volume excluded in sync review cannot first become an
uncommitted high-water award. Retryable tracker-input races recalculate once with
the original account revision; actual account conflicts retain explicit draft
recovery. Positive field movement reuses the existing replay without requiring a
rank change, and each sport remains independently queued. Committed overtake
receipts survive subsequent save acknowledgements until device presentation can
consume them.

### Public road race reads

The separate rankings database exposes bounded `rankings_page` and `rankings_result` reads via `/api/rankings`. Web and native share `race-rankings.ts` types and query normalization. Distance/category/year define a result cohort; athlete/bib search must not redefine its ranks. Calculate ranks before paging, preserve tied places, and keep source suppression consistent across lists, reports and counts. These observations never write weekly competition scores. Report distributions describe stored published results; complete-field percentile claims require verified import coverage. Deploy the rankings migrations before their consumers.

Race explorer calendar-date windows use `[from, until)` source event dates, independently of weekly competition periods. An inclusive end date in UI becomes next-day-exclusive in the shared query adapter. Rolling windows anchor to the server UTC date; custom scopes reject impossible/reversed dates and exclude undated records. Edition-year selection uses the source edition year and preserves existing links.

Crew program persistence uses three additive membership-scoped tables for dated
contracts, configurable seasons and durable stamps. Any active member may manage
them through RPCs. Contract settlement reuses accepted competition facts and
exclusive deadlines; it does not modify sport-event scoring or Elo. See
[crew programs](crew-programs.md) for lifecycle, access and rollout.

Crew Derby is a team projection of existing crew event fields within the same
sport/wave bounds. Individual and team reads share `private.week_field_scores`;
GPS/Open eligibility, accepted facts, ordinary result settlement and Elo retain
one authority. Only team identity and aggregate totals cross crew boundaries.

## Effort Score weekly state and live projection

The November 16 complete implementation contract in `docs/effort-score-implementation-spec.md` supersedes the older milestone/Elo award rules above for all accounts. `effortAccounts` stores frozen per-sport weekly state in the existing account transaction. No daily score ledger or job is added. Calendar scoring uses Eastern Monday midnight bounds independently of field start times. Sport milestone growth and sport Elo settlement are removed; all accounts use the weekly Effort Score model. Live previews never overwrite finalized ratings, matchmaking locks or official badges. Actual training contributes whether or not enrolled. The downward rate is 1/20; Master+ new highs use 1/60 and verified recovery uses 1/3. Apply `20261116090000_effort_account_state.sql` with the matching server/mobile/web rollout. The migration extends existing account/admin versioned transactions and retains service-only score writes.

Open walking replay reads max-per-provider daily steps through the existing field-membership-authorized `competition_replay` RPC. Apply `20261116034130_compete_walking_replay.sql` before deploying the replay API; raw daily health readings remain owner-only. Replay field values and logged volume use hours, steps or distance; weekly Effort Score settlement remains a separate calculation.

Crew Derby event totals use native metres, steps or strength seconds, presented through the shared volume formatter. Apply `20261116200454_compete_derby_native_volume.sql` with its clients. Team places remain independent of weekly Effort Score; never label an activity-effort aggregate as the official account score.

## Training XP

Training XP replaces activity effort points: `XP = 1000 × eligible native volume / sport reference volume`. Reference weeks are 20 running miles, 100 cycling miles, 56,000 walking steps and 180 strength minutes. Use shared `activityTrainingXp` for a session and `eligibleTrainingXp`/`trainingXpInPeriod` for deduplicated totals. Walking credit comes from provider-deduplicated daily steps, never GPS walk distance. Excluded, pending, synthetic and invalid rows earn no XP; counted journal/manual training remains eligible.

Weekly settlement and live previews take XP as their canonical input and convert to the existing native-volume baseline internally. Rank curves, lifetime normalization, competition rewards, recovery and live floors are unchanged. Preserve full precision until display; no persisted XP balances or activity backfills. Activity bars describe **Session effort**, relative to recent training, not intensity. HR and pace remain activity metrics without XP bonuses. Competition placement retains native metres/steps/seconds and does not use XP.

Training XP is base XP × the shared activity intensity multiplier. The [Effort Score spec](effort-score-v2-spec.md) defines the start date, HR and pace curves, and neutral cases. Keep weighting in `activityTrainingXp` so activity totals, weekly settlement, and live Effort use the same inputs. Competition standings use native volume. Workout-size comparisons use base XP and duration.

Tracker connection and history import are separate. After a successful connection,
mobile and web offer a one-time account-wide import of 1–90 days, defaulting to 90.
Later leaves the import available under Settings → Data Sync. Ordinary pulls use
server connection timestamps and never widen into pre-connection history.
`fitness_history_imports` owns the durable completion lock and a temporary import
lease shared across providers; only persisted success consumes the import,
including a successful empty result. Failure releases it for retry. Disconnecting
does not reset completion. The settings action locks immediately after success,
independently of activity review. Legacy calibrated accounts retain their lock.
Reviewed imports award the starter Effort multiplier in the same database
transaction as activity acceptance. The starting primary sport supplies evidence.
At least two days of counted training are required for a boost. Coverage runs
from the oldest eligible selected session to the import window end, with a
seven-day allowance near the requested start for rest days. The award is shared
across sports and expires 30 days after confirmation. Import evidence sets the
multiplier and grants up to 10% of the per-sport training benchmark implied by
average recorded volume, proportional to verified coverage. A later import
preserves higher settled scores. Without history, onboarding initializes the
16-week starter ramp at zero. Later activity drives live and settled Effort.
Apply `award_fitness_history_boost` and `history_effort_starting_credit` before
deploying the updated review confirmation route.
Health Connect requests history access for ranges over 30 days and requires it
before importing; denying access leaves the import retryable with a shorter range.
The Android manifest permission requires a new native build.
Garmin's push connection does not offer pull-based history import. Apply the
`one_time_tracker_history` migration before deploying these clients/API routes.

### Overtaek leaderboards

The signed-in Compete leaderboard ranks Overtaek accounts by sport, globally
or within the viewer's current official sport level. Distance uses eligible
counted sessions. Effort Score uses the latest recorded official score at
the close of the window. All time includes committed starting ratings when
no score event exists. Week and month use the previous completed Eastern
calendar period with half-open bounds. Rank movement compares adjacent
windows in the same cohort, using current level membership for both windows
when comparing by level. Athletes without a previous rank have no movement
value.

Percentile is the proportion of eligible athletes with an equal or lower
result, including the viewer. Ties share a place. The authenticated
`overtaek_leaderboard` RPC enforces blocks and demo-account isolation and
returns only ranked aggregates. Global returns the top three and the viewer's
neighbors. Level returns the whole cohort for its scrollable standings.
Crewmates use their ranks in the selected cohort and require shared active
crew membership.
