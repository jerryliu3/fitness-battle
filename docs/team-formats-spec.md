# Team vs team and duo formats (product spec)

## Goals

- Support **duo** registration (two athletes, one combined standing) without breaking individual weekly events.
- Support **team vs team** brackets where crews compete on aggregate volume, not head-to-head GPS matchmaking.

## Non-goals (v1)

- Live relay handoffs, mixed-sport teams, or cross-crew chat inside the field map.
- Automatic SQL enrollment until enrollment UX and matching rules are signed off.

## Existing building blocks

- `weeklyTeamEntries` in `packages/shared/src/special-events.ts` for special-week team metadata.
- Crew derby UI and private crew boards (member pacing, invite codes).
- Individual `compete` enrollments + field boards per sport/track/week.

## Duo format

| Area | Proposal |
|------|----------|
| Enrollment | Athlete invites one partner; pair shares one `team_id` on the enrollment row. |
| Standing | Sum of both athletes' counted volume for the active track; single rank on the field board. |
| Map | Selected athlete still drives gold trail; partner shown as linked dot/callout. |
| Edge cases | Partner drops mid-week → pair continues as solo with frozen team label; partner joins late → volume from join time only. |

## Team vs team format

| Area | Proposal |
|------|----------|
| Unit | Existing **crew** as team container; captain registers crew for a team bracket event. |
| Standing | Aggregate crew volume (sum of opted-in members) vs other crews in the same bracket. |
| Matching | Bracket size caps (e.g. 4–8 crews); fill with bye weeks when under-subscribed. |
| UI | Crew tab shows team bracket chip; field stage can switch to team standings tab. |

## Data / SQL (follow-up implementation)

1. Additive migration: `team_enrollments` linking `crew_id` or `pair_id` to `compete_enrollment`.
2. RLS: members read own team; crew captains write registration; no cross-team volume writes.
3. RPCs: `register_team_for_week`, `team_standings_for_period` (security definer, `search_path = ''`).

## Open questions

1. Can an athlete be on an individual field **and** a duo/team entry the same week?
2. Per-sport team caps (running vs walking step totals)?
3. Promotion/relegation for crew brackets or flat weekly reset?

## Suggested delivery order

1. Duo pair enrollment + combined standing (smaller surface).
2. Crew bracket registration using existing crew IDs.
3. Field/map UX polish and replay markers for team members.