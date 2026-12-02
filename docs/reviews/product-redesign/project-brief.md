# Overtaek redesign project brief

Consolidated November 28, 2026 from the original request, roadmap discussion, and subsequent owner review. This is Step 1's authoritative scope and delivery contract. It supersedes conflicting proposals in the earlier roadmap and study notes. The owner feedback records the detailed rationale; the reconciliation records evidence and unfinished work.

## Goal and audience

Deliver a coherent, modern consumer fitness experience for everyday athletes and their crews, across native mobile, consumer web, Observatory and Replay. Achieve the references' quality through complete screen composition, purposeful comparisons, atmosphere, readable numerical hierarchy and responsive interaction. Current UI and implementation are evidence, not aesthetic constraints. Existing privacy, access, scoring, period and source meanings remain authoritative.

## Selected direction

Precision is the default: ink, gold and silver; stronger gold seeping through the upper canvas; quiet reading surfaces; consistent controls, icons and type roles. Preserve the original source recipe as the fidelity control and document deliberate departures. Reimagine a concept only when the resulting task benefit is clear.

The earlier request for two complete selectable themes was narrowed by later feedback. A full alternate theme library is not a prerequisite for Step 3. Explore dimensional treatment on selected buttons, with an actual collapsing raised base. Bright analytical secondary colors are limited to defined chart roles, not a new navigation palette. Typography is a deliberate shared-system choice, not a one-off screen override; the faithful Instrument Sans / Barlow Semi Condensed pairing is provisionally acceptable. Reimagined Spline Sans Mono numbers are rejected. Existing product roles remain operational until the faithful pairing is reviewed in the first real product slice; typography tuning is part of that slice, not another speculative direction.

## Product decisions

| Area | Implement | Preserve or exclude |
| --- | --- | --- |
| Home | Centered day instrument; current weekly chart in a card; curved gauges with typical band and current marker on an expanded domain | Preserve Latest Activity and its actions; no fabricated sleep intervals or energy curve |
| Crew | Add This Week Together, continuous daily total bars, selected-member share, member-by-day map and linked receipt | Preserve existing goal visual and other features; training leads; no segmented daily blocks |
| Activity | Clean existing sheet hierarchy and materials; add real HR trace/zones when data supports them | Preserve sheet workflow and useful detail; reject split-versus-average concept |
| Progress | Consistent type/controls and grouped reference gauges where useful | Preserve tabs, training/history and records; no isolated gauge forced into a chart |
| Health Lab | Grouped historical-reference readings, inspectable trends, explicit method/window/coverage | Descriptive ranges are not medical targets; distinguish recorded and estimated inputs |
| Compete | Shared material refinements only where beneficial | Keep current event home/field behavior; both schematic replacements rejected |
| Observatory/Replay | Align common materials/controls; investigate meaningful task improvements separately | Existing studio has not justified structural replacement |
| Supporting journeys | Carry selected system through profile, onboarding, connection/import, invitation and settings | No unrelated navigation or business-model changes |

Crew health summaries may be shared voluntarily through explicit metric/recipient grants and revocation. Raw health streams remain private. Rich telemetry includes non-GPS sensors, gaps, laps, valid zone definitions and comparable personal history. Implement actual data support rather than using averages to invent curves. No new readiness, recovery forecast or energy model is authorized by this redesign.

## Delivery sequence

1. Step 1: this brief and consolidated owner decisions.
2. Step 2: reference/product audit; full-screen review; reconciled adoption decisions; shared native-first foundation and parity evidence. The original roadmap calls these Phases A, B and C. A browser composition is evidence, not product integration.
3. Step 3: integrate complete feature slices. Home and additive Crew lead, with telemetry developed where needed. Native design/implementation leads each slice, followed by web parity. Continue through activities/Progress/Health Lab, appropriate shared chrome and supporting journeys.
4. Final product audit: all accepted ledger items implemented and verified, or explicitly excluded by an owner decision. A pilot does not close the program.

Keep PRs small by feature. Finish planned implementation and a correctness/simplification pass before local suites, per repository policy. Additive SQL only; existing authentication/RLS and period/scoring invariants remain intact.

## Acceptance and closure

For each changed journey: verify initial/scrolled composition, primary and secondary actions, selection/inspection, return state, loading/sparse/unavailable/error states, light/dark, narrow/standard phone widths, large text, keyboard/screen reader and reduced motion. Material changes also need native rendering evidence; haptics need device evidence where available.

Chart/domain work requires semantic tests: actual units and timestamps; gaps stay missing; history excludes inappropriate/current/future records; daily/weekly totals reconcile; unique contributors are not summed by day. Sharing requires owner-only raw access plus authorized, revocable summary access.

Step 2 closes only when the reconciliation identifies no unresolved design or foundation verification prerequisite. Step 3 may not be declared underway merely because some primitives compile. A native build/inspection limitation must remain visible rather than being relabeled as completion.
