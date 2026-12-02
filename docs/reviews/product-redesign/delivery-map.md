# Redesign delivery map

December 1, 2026. This is an inventory of delivered work, not a claim that the product redesign has shipped. Read the stack from bottom to top; later PRs target the preceding branch. Each layer's links may resolve only after that later layer is applied.

| Stack layer | Pull request / branch | What reviewers can inspect |
| --- | --- | --- |
| 1. Investigation and delivery decisions | [#1026](https://github.com/jerryliu3/fitness-battle/pull/1026) · `codex/redesign-01-investigation` | Pinned Tandem/PR 4 analysis, architecture audit, concept-to-product coverage, owner feedback and consolidated Step 1 brief |
| 2. Priority design system | [#1027](https://github.com/jerryliu3/fitness-battle/pull/1027) · `codex/redesign-02-design-system` | Gold/silver principles, chart and motion rules, per-surface direction, accessibility and implementation guidance; precedence pointers in existing guides and AGENTS |
| 3. Reference and composition lab | [#1028](https://github.com/jerryliu3/fitness-battle/pull/1028) · `codex/redesign-03-study-lab` | Original seven concepts, eight destination compositions, the earlier Crew-only prototypes, atmosphere comparison, interactive states, source archive and reproducible preview tooling |
| 4. Native/web foundation | [#1029](https://github.com/jerryliu3/fitness-battle/pull/1029) · `codex/redesign-04-foundation` | Shared materials and chart geometry, seven semantic tests, native/web renderers, real depressed-face buttons, galleries and native accessibility fixes; actual validation ledger |

## Start here

- [Original source analysis](../tandem-design-analysis-2026-11-27.md): how the finance app and fitness concepts are built, and why they work.
- [Product/code audit and coverage ledger](README.md): each concept's adoption, rejection or later work.
- [Project brief](project-brief.md): scope, delivery sequence and acceptance requirements consolidated as Step 1.
- [Owner decisions](owner-feedback.md): the user's per-page feedback and provisional typography choice.
- [Priority design system](../../design-system.md): the long-term presentation contract, with latest feedback taking precedence.
- [Composition lab](../../design-studies/product-redesign/index.html): review artifacts, not production pages. Run instructions are in the audit.
- [Phase C foundation](phase-c.md) and [readiness record](step-2-readiness.md): implementation, checks, limitations and exact local commands.

## What is implemented

Shared gold/silver canvas recipes and personal-range/day geometry now have native and web renderers. Both existing component galleries exercise the new surfaces, curved gauges, day instrument, raised-face buttons and missing-data cases. Native review also fixed invalid SVG stops, header/safe-area overlap, fixed instrument width, truncated large-text appearance choices and chart-readout reflow. The appearance-control large-text fix also benefits its existing product consumers.

## What has been reviewed

The original seven-concept lab and composition studio were browser-reviewed. The signed-in web foundation was reviewed at desktop and 320/390/430 widths, in light/dark, with mouse/Enter/Space, disabled focus behavior and nullable evidence. The current-worktree iOS bundle was rendered in DeviceHub in light/dark; active/disabled buttons and maximum-size appearance/control reflow were exercised. Settings were restored. The detailed ledger distinguishes these observations from unperformed checks.

Before the stack was rebased to current main, seven shared tests, mobile/web typechecks and the UI contract check passed. Final current-main verification is reported in the top PR. Actual browser 200% zoom, narrow-device native review, direct enlarged chart-readout inspection and physical haptic fidelity remain acceptance work; they are not passed by inference.

## What is not implemented

The redesigned Home, additive Crew charts/map, Activity zone/telemetry additions, Progress/Health Lab adoption, Observatory/Replay refinements and supporting journeys have not been integrated into production screens. The galleries are foundation code, not evidence that those features shipped. Compete's two proposed replacements were rejected. A full alternate-theme library is outside the selected scope. Instrument Sans/Barlow is provisional; the product's global typography has not been migrated.

## Next product slice

Home integration comes first: supported day instrument, existing weekly chart in its own card, curved typical-range health cards and unchanged Latest Activity/actions, native first and then web parity. Crew follows additively. Keep remaining runtime checks on the acceptance ledger during implementation; do not use either a compile result or a composition screenshot as proof of complete product integration.
