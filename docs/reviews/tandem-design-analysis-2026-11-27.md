# Tandem reference analysis and Overtaek redesign plan

November 27, 2026

Tandem's strongest transferable quality is its consistency. A quiet canvas, deliberate numerical hierarchy, shared controls, and coordinated data transitions make the product feel designed as a whole. Overtaek can achieve that while retaining Medal Gold, Silver, its athletic identity, and its existing data model.

The recommended direction combines Tandem's calm composition, Night Lab's atmosphere, Halo's linked exploration, and Baseline's comparison vocabulary. Crew Club supplies a useful standard for completeness: every detail belongs to the same visual world. The governing rules are in the new [product design system](../design-system.md).

The November 28 [audit and composition studio](product-redesign/README.md) updates this initial review, including runtime reference inspection and the correction that some provider paths already retain sensor streams.

## Evidence and scope

Tandem [PR 4](https://github.com/jerryliu3/tandem/pull/4) was inspected at head [`a334576e9113cdf080a07a85cce5a150a78ba2be`](https://github.com/jerryliu3/tandem/tree/a334576e9113cdf080a07a85cce5a150a78ba2be). It adds 14 files under `prototypes/fitness/`, with seven directions and light/dark modes. The finance application remains separate. The supplied finance screenshots show its light treatment; the fitness screenshots show selected Night Lab, Soft Signal, Crew Club, Halo, and Baseline states.

This review combines those screenshots, the PR implementation, Tandem finance source, and the current Overtaek checkout. Motion observations describe code behavior and the user's reported experience; this review did not run Tandem's prototype or establish release-device performance. Reference comments and design descriptions are evidence, not instructions to change Overtaek's product behavior.

## Why Tandem finance feels coherent

### The canvas supports the information

[Tandem's stylesheet](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/src/index.css) layers three broad radial glows over a neutral base. Daylight combines lavender at the upper left, peach at the upper right, and distant teal. Cards share translucent white, a thin boundary, a top highlight, and a broad low shadow. The page has atmosphere without filling every widget with an unrelated gradient.

The sidebar, header, goal card, smaller cards, controls, and charts all use those roles. Color concentrates in a few meaningful places. Translate this layering and light placement into gold and silver; importing lavender would miss the underlying lesson.

### Numerical hierarchy follows the task

The [Home page](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/src/ui/pages/HomePage.tsx) composes goal status, current-month spending, year comparison, investment chart, and insights on a twelve-column grid. The goal is the first read. Section labels are quieter than amounts; units and explanations stay close to what they explain. The chart gets substantial space.

Setup repeats the grammar in a denser context: category icon, label, compact frequency choice, aligned amount, and currency. Grouped sections and inline editing reduce form chrome. This is useful for Overtaek filters and settings, provided essential input affordances and mobile target sizes remain clear.

### Small components carry the system

[`Card.tsx`](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/src/ui/components/Card.tsx) contains Card, Metric, and StatRow, encoding repeated relationships without forcing pages into one layout. [`inputs.tsx`](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/src/ui/components/inputs.tsx) centralizes editable fields, segmented choices, switches, selects, and buttons. [`charts.tsx`](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/src/ui/components/charts.tsx) shares axes, grid, and tooltip recipes. Theme metadata and CSS variables keep colors out of most page decisions.

The broader structure separates `engine/` calculations, `model/` definitions, `store/` state/selectors/repository, and `ui/` composition. Pages obtain derived values through selectors and render familiar primitives. Some page-specific calculation remains in Home; this is a practical separation rather than an entirely pure architecture.

### Motion is part of the control language

[`AnimatedNumber`](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/src/ui/components/AnimatedNumber.tsx) transitions changed values over 550 ms and honors reduced motion. Segmented choices move a shared highlight with a component-specific layout ID. The app transitions pages with short opacity/vertical movement. The useful lesson is coordinated feedback, rather than copying every entrance or duration.

## How PR 4 is built

[`App.tsx`](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/prototypes/fitness/App.tsx) provides a direction registry, mode and URL state, palettes, type specimens, visual-DNA notes, and three phone screens per direction. [`data.ts`](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/prototypes/fitness/data.ts) supplies the same day, people, and run to the alternatives. Holding content constant makes design differences easier to assess.

[`kit.tsx`](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/prototypes/fitness/kit.tsx) supplies CountUp, Ring, DrawPath, path utilities, a phone frame, shared easing, and a static/reduced-motion path. Direction files define paired palettes and local cards, avatars, labels, navigation, charts, and screen compositions. The fixed 390-by-844 phone viewport is a presentation frame, not a production responsive-layout contract.

This structure works well for comparing complete directions quickly. Adopt its constant content and whole-system specimens. Its local theme factories, large direction files, inline styles, fixed geometry, and illustrative calculations should not become Overtaek's production architecture. Use our real token adapters, existing UI layers, and a small gallery of representative components and screens.

## Direction analysis

### Night Lab

The [source](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/prototypes/fitness/directions/nightlab.tsx) uses a top green wash, side blue wash, and faint lower violet wash over a settling base. Light cards have a top highlight and broad shadow; dark cards use a faint edge and luminance separation. Barlow Semi Condensed numbers and Inter text give metrics a distinct optical role.

Health-monitor cards repeat one sequence: name, reading and units, short comparison, open-line trend. The activity result sits beside quiet summary rows, while the heart-rate trace gets real space. Zone bars have aligned labels and readings. The colors serve interpretation.

Retain this atmospheric structure and trend composition. Translate into gold/silver. Avoid the WHOOP-like three-ring signature and unexplained strain/recovery metrics. Several unrelated scales should not look like equivalent completion percentages.

### Soft Signal and Stadium

Soft Signal's useful element is the line against a shaded range: history, context, and current marker share one view. Adopt it without the serif headline, orb, or paper identity. Stadium's graphic energy may suit a campaign/event surface; it should not drive everyday mobile chrome.

### Crew Club

The [source](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/prototypes/fitness/directions/crew.tsx) carries one physical model throughout: rounded substantial lettering, thick soft boundaries, a consistent lower edge, stable colored avatar tokens, and buttons that depress toward their shadow. Progress segments, calendar cells, reactions, avatars, navigation, and illustrations repeat those decisions.

Its completeness comes from relationships: the same corner softness at different scales, the same light direction, stable identity, and press movement matching visible depth. Even without the illustration it remains recognizable. A future mature dimensional theme needs those coordinated choices, with less extrusion and fewer saturated surfaces.

The member-by-day map is immediately relevant. Equal-width date columns reveal group rhythm; selecting a row can expose a person's contribution. Adapt it using calmer type, flatter rows, and existing identity. Do not import freezes, commitments, resting states, reactions, or a feed as a styling change.

### Halo

The [source](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/prototypes/fitness/directions/halo.tsx) makes time the organizing idea across the day dial, energy curve, upcoming windows, and crew clock. Selecting a person dims other clock rows to 15% while retaining aggregate context. That coordinated focus is the transferable interaction.

For crew comparison, use seven equal-spaced daily bars with linked member rows. Concentric rings have unequal path lengths, so equal durations look unequal. Keep scale, aggregate heights, and member order fixed while focusing a contribution.

A single day dial is a promising view of recorded movement and actual sleep intervals. Halo's illustrative energy shape and future windows do not establish that Overtaek can calculate them. Compare a linear day ribbon and single dial against identical real inputs before choosing Home placement.

### Baseline

The [source](https://github.com/jerryliu3/tandem/blob/a334576e9113cdf080a07a85cce5a150a78ba2be/prototypes/fitness/directions/baseline.tsx) uses Instrument Sans, Spline Sans Mono, white cards, a quiet green canvas, green reference bands, neutral traces, and an orange current marker. The useful principle is the separation of reference, reading, and emphasis.

Range rows combine observations, band, and current marker. Crew uses diverging bars around a common zero and moving rows when the metric changes. The activity report repeats that comparison vocabulary in a trace/corridor and split deltas. Different chart forms belong to the same system.

Apply this grammar to Health Lab, Progress, activities, and suitable crew metrics. Begin with Silver reference bands and Gold current markers; compare a limited orange/sage variant if distinction suffers. Retain our typeface initially and improve alignment before adding fonts.

The prototype's `DIST` windows and crew deviations are supplied constants. Its bell curve and percentile calculation assume a Gaussian model. Do not copy those claims, fixed ±10% bands, health judgments, or recovery forecasts into production. Use observed distributions and our actual descriptive range method.

## Current Overtaek structure and gaps

| Foundation | Current source | Reuse |
| --- | --- | --- |
| Appearance | `packages/shared/src/appearance.ts`, platform providers/adapters | Semantic light/dark, Gold/P3, Silver comparisons |
| Type and spacing | `packages/shared/src/shell.ts`, platform `ui/section.tsx` | Twelve Urbanist roles, section spacing, scalable text |
| Controls | Native `ui/focus.tsx`, existing web UI/sheets | Buttons, choices, retained parent and focus |
| Charts | Platform OpenLineChart, StandardLineChart, ChartFrame, ChartScrubber | Inspection, units, accessible receipts, corridors |
| Animation | Web NumberTicker/useChartTween; native MotionStep and existing primitives | Retargeted transitions, coordinated focus |
| Crew | `packages/shared/src/crew-overview.ts`, relay model and platform CrewOverview | Real totals, contracts, replay, member identity |
| Health | `packages/shared/src/home-health.ts`, DailyHealth, HealthLabSpace | Recorded series and descriptive corridors |
| Feedback | Shared cues and platform haptics | Preferences, throttling, interruption cancellation |

The redesign is primarily composition and consistent adoption. Replacing these layers with a new UI framework would increase divergence.

Start code review at [shared appearance](../../packages/shared/src/appearance.ts), [shared shell tokens](../../packages/shared/src/shell.ts), [health ranges](../../packages/shared/src/home-health.ts), and [crew aggregation](../../packages/shared/src/crew-overview.ts). Platform examples are [web typography](../../apps/web/src/ui/section.tsx), [web chart transitions](../../apps/web/src/ui/use-chart-tween.ts), [native controls](../../apps/mobile/src/ui/focus.tsx), and [native Health Lab](../../apps/mobile/src/features/health-lab-space.tsx). The main Rankings/Replay targets are [web shell styling](../../apps/web/src/app/app/pace/pace.css), [web replay composition](../../apps/web/src/app/app/pace/replay/replay-player.tsx), [native shell](../../apps/mobile/src/features/observatory-replay-shell.tsx), and [native replay composition](../../apps/mobile/src/features/replay-studio-view.tsx).

The existing [guide](../design-guide.md) contains many dated selections: former fonts, five-role versus twelve-role rules, overlapping chart directions, and later appearance corrections. History should not compete with one current contract. The new system has explicit precedence while the older guide retains behavior and historical context.

Web `apps/web/src/app/app/pace/pace.css` defines local `--ovt-*` colors, overrides several `--app-*` roles with light values, sets `color-scheme: light`, and uses fixed white backgrounds. This is a concrete exception to shared appearance. Its masthead, utility pills, and replay surfaces also carry local recipes. Repairing this is a prerequisite for coherent light/dark Rankings and Replay.

Web `replay/replay-player.tsx` presents a filter card, race controls, and a race shelf before much of the selected experience. Native `replay-studio-view.tsx` and `observatory-tab.tsx` also own substantial controls, state, and styling. Simplify reading order first, then extract stable sections during those edits. File splitting alone will not improve the experience.

Home DailyHealth has radial signal cards while expanded detail already contains a historical corridor. Surface the reading/trend/reference relationship earlier. Native Health Lab already selects recorded HRV, resting-HR, and sleep series by time lens; it can adopt Baseline's clarity without creating readiness.

CrewOverview already supplies an aggregate, replay controls, and selection callbacks. Add persistent parent-owned focus connecting the chart, weekly matrix, and receipt. Preserve existing aggregation and authorized activity reads rather than adding a parallel write/model path.

Some replay controls combine fixed colors and themed values. Audit in context: artwork/map colors may be intentional; ordinary controls should consume semantic roles. Avoid a global replacement that damages map contrast.

## Data readiness

| Experience | Current evidence | Safe next step |
| --- | --- | --- |
| Atmosphere and surfaces | Shared reactive colors | Shared canvas/material recipes and platform backdrops |
| Health trends and ranges | Recorded series and corridor model | Recompose with sparse/missing states preserved |
| Personal corridor | Existing helper requires seven finite readings; selects approximately the 10th/90th ordered values | Label the actual window and method; retain calculation |
| Crew contributions and weekly map | Additive metrics and authorized timestamped activity | Derive day buckets once; coordinate focus; show recorded participation |
| Day instrument | Activity timestamps/duration; sleep duration is not necessarily a bed/wake interval | Movement-only pilot; intervals only where present |
| Progress comparisons | Training, authoritative Effort Score history, session summaries | Explicit references and units |
| HR trace and zones | Session averages exist; current detail lacks a general stored stream pipeline | Specify ingestion/storage/coverage and zone definitions first |
| Split deltas | Some race replay results have splits; imported workout coverage varies | Use only available source-specific splits |
| HR versus usual at pace | Needs comparable streams and alignment | Separate data/model proposal |
| Shared health baselines | Private health is not shared by crew membership | Explicit sharing and comparable history first |
| Energy and recovery forecast | No validated equivalent established here | Separate product/model decision |

Check capabilities for the exact account, source, edition, and record. The [activity-detail review](activity-detail/README.md) and project context describe the current summary charts and future stream work.

## Immediate delivery sequence

Use small feature PRs with coherent web/mobile slices. No production styles or logic changed in this documentation task.

### Foundation and component specimens

Align appearance, platform adapters, and the existing galleries around a canvas, quiet card, metric row, choice control, sheet, and chart/reference treatment. Include sparse and unavailable states. Keep current type roles and dependencies initially. Adapt Rankings aliases to shared roles, including portals/scrims; audit map colors separately.

Acceptance: System/Light/Dark updates shell, controls, and dialogs together without resetting selection or playback. The same primitive has the same hierarchy in the consumer app and Observatory.

### Crew pilot

Use existing crew models and reads for one weekly contribution visual and member-by-day matrix. Keep current metric/contract behavior. Add parent-owned member/day focus, one contribution receipt, and coordinated mark/row motion; keep member detail navigation a distinct action.

Acceptance: focus changes neither total nor scale/day/member positions. Check sparse weeks, late sync, multiple sessions/day, absent targets, blocked identities, units, and real period boundaries. Add focused shared tests for any new day bucketing and total reconciliation, plus linked-selection interaction checks.

This is the best first feature pilot: it combines the strongest social request with reusable surfaces, charts, focus, and motion using existing data.

### Observatory and Replay Studio

Consolidate scope/filter presentation, prioritize distribution/results in Overview, and prioritize the selected course in Replay. Replace competing boxes with a scope header, stage, transport, and inspector. Reuse replay engines and preserve route/query behavior.

Acceptance: athlete selection coordinates visual/list/receipt; Overview/Replay retain relevant scope and playback state. Check clock semantics, unsupported coverage, empty results, camera/seek interruption, sheet/map behavior, and keyboard focus.

### Activity reports and Health Lab

Use range rows and small trends with existing history. Recompose summary comparisons around a selected reading and evidence. Preserve the body scan and crest as dedicated expressive objects with quieter adjacent chrome.

Acceptance: references have a real window/method, missing readings stay missing, and changing metric never animates through the previous unit. No readiness, forecasts, or stream-derived measures enter this slice.

### Home day instrument and additional themes

Review a single dial and linear ribbon using identical timestamped records. Select its placement before implementation. Explore additional complete themes after the default works across pilot screens.

## Decisions before dependent implementation

| Decision | Recommended option | Alternative |
| --- | --- | --- |
| Day placement | Pilot in expanded Today; retain weekly Home chart | Make it Home's focal element after paired review |
| Analytical colors | Gold/silver first; compare limited sage/orange | Select richer analytical roles after visual review |
| Accountability meaning | Recorded participation | Commitments/rest plans with real supporting records |
| Shared health | Personal comparisons remain private | Separate opt-in sharing/access contract |
| Theme library | Default plus restrained dimensional study | Broader catalog after complete component coverage |

These do not block foundation or recorded Crew work. They prevent styling changes from silently introducing goals, obligations, health claims, or sharing behavior.

## Local implementation review

Working directory: `/Users/jerryliu/.codex/worktrees/9959/fitness-battle`.

```sh
cd /Users/jerryliu/.codex/worktrees/9959/fitness-battle
pnpm dev:web
```

Review `http://localhost:3000/app/today`, `/app/field`, `/app/you`, `/app/pace`, and `/app/pace/replay`, with access and connected data following the current environment.

For an installed iOS development build, run Metro from this worktree and press `i` to open the simulator:

```sh
cd /Users/jerryliu/.codex/worktrees/9959/fitness-battle
pnpm --filter @fitness-battle/mobile dev --port 8081
```

Stop stale Metro from another checkout before using 8081. If a fresh native build is needed, follow dependency/Mapbox setup in AGENTS.md, then run `pnpm --filter @fitness-battle/mobile ios`. Native material, haptics, and wide gamut require device review.
