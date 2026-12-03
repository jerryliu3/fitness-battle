# Product redesign audit and coverage ledger

Start with the [consolidated project brief](project-brief.md) and [Step 2 reconciliation](step-2-readiness.md). These supersede the historical proposals in this audit where they conflict.

November 28, 2026. Phase A establishes the evidence and Phase B provides complete mobile reading compositions. Current implementation is evidence, not a constraint on the destination. Existing scoring and access semantics remain constraints on truthful behavior.

## Evidence and review entry

Open the [composition studio](../../design-studies/product-redesign/index.html). It has eight destinations, faithful and reimagined compositions using identical records, Precision and Dimensional material treatments, light/dark appearance, sparse/disconnected review states, shared selection, and replay transport. The material switch is an early visual comparison; the full production theme library is superseded by Precision plus selective dimensional buttons.

The pinned source is Tandem PR 4, commit `a334576e9113cdf080a07a85cce5a150a78ba2be`. Its original seven direction implementations, shared kit, data and styles are preserved in [reference-source](../../design-studies/product-redesign/reference-source/). The source is unchanged and attributed to jerryliu3/tandem. These TSX files are reference evidence, not part of the production build. Finance analysis also used the pinned `src/index.css`, Card/Metric/StatRow, AnimatedNumber, inputs, charts and HomePage source, linked in the [initial source analysis](../tandem-design-analysis-2026-11-27.md).

The eleven supplied screenshots establish finance Home/Setup; Night Lab dark monitor/crew/activity and light Home/Crew; Soft Signal range; Crew Club accountability/Moments; Halo selection; and Baseline overview/vitals/report. The original PNGs were located during final stack packaging. They remain outside this public repository because they include named financial and health values; their analysis and the pinned reference code are preserved here. Source-derived atmosphere specimens reproduce Night Lab's gradient geometry and opacity directly.

**Evidence limitation:** release-device native rendering has not been exercised in this checkout. The original seven-direction application was built locally from the pinned source and visited in Light and Dark. Halo member selection and Baseline window selection were exercised. Browser observations establish interaction behavior, not release-device performance. Static source inspection is distinguished from runtime evidence throughout. The installed iPhone 17 Pro Home and Components baseline was visually inspected through DeviceHub on November 28. It still uses an older gallery bundle, so new foundation device acceptance remains open; the studio does not substitute for that check.

## Product and code audit

| Surface and task | Current implementation evidence | Design finding | Destination |
| --- | --- | --- | --- |
| Home: understand day/week | Native daily-health/week-chart; web today-screen and daily-health | Several normalized radial gauges compete with the weekly story; expanded corridor contains useful context hidden from the first read | Day instrument, existing weekly chart in a card, curved typical-range gauges; retain Latest Activity |
| Activity: understand session | Platform session-stage/activity-comparison and activity-context | Summary, route and comparison systems exist but use different hierarchies; stream evidence is not fully exposed | Clean existing sheet; add supported trace/zones; split-delta concept rejected |
| Compete: enter and inspect field | Native compete-experience; web arena/event-home | Event discovery and immersive competition are different tasks; preserve spatial field interaction but unify entry/receipt chrome | Keep current Compete; schematic replacements rejected |
| Crew: understand shared progress | Platform crew-overview and shared crew-overview/relay | Existing contract/totals and event replay are strong; member selection does not yet coordinate an overview matrix and chart | Aggregate + stable member focus + participation map |
| Progress: compare training | Native performance-space/journey-space; web progress/you | Many useful models already exist; repeated headings/controls give them similar visual priority | Period result first, then meaningful reference, records and history |
| Health Lab: inspect observations | Native health-lab-space/telemetry-details; shared home-health/analytics-lab-state | Rich detail exists; descriptive readings and derived analytics need clear evidence boundaries | Current marker, historical corridor, source/window/count and detail |
| Observatory: find result | Native observatory-tab; web pace shell/explorer | Dense scope/filter chrome competes with data; web local palette forces light and duplicates shared roles | Common materials only; structural changes require further task study |
| Replay: explore participant | Native replay-studio-view; web replay-player | Picker/filter shelves precede course; selected athlete and transport should organize the screen | Common materials only; structural changes require further task study |
| Profile/settings | Athlete preferences/profile/crest and shared appearance | Shared roles exist but theme identity and appearance have competing implementations | One complete visual contract; independent theme/mode |
| Setup/auth/import/invite | Existing onboarding, provider connect/import, crew invite flows | These complete the experience and must inherit the same control/material system | Later product-wide adoption; no independent mini-theme |

### Architecture findings

- `packages/shared/src/appearance.ts` and `shell.ts` already centralize color/type semantics. New themes should express a whole grammar; existing values and twelve roles are candidates for redesign, not immutable aesthetic requirements.
- Web theme-provider/catalog and appearance-provider independently set theme metadata. Resolve ownership before exposing a second product theme; preserve old preferences through a compatibility mapping.
- `apps/web/src/app/app/pace/pace.css` overrides namespaced roles and declares light-only backgrounds. Replace its visual contract, rather than masking individual panels.
- UI primitives, chart inspection and haptics should be reused for reliable behavior. Their current visual recipes may be replaced. Large screen files should be separated by real task/state ownership during feature work, not mechanically split first.
- Shared crew models already provide meaningful totals and metric semantics. New presentations consume those models; they must not create a competing score or sum unique contributors over days.
- Stored `routeReplay` includes elapsed time, HR, speed and cadence. Strava fetches streams; Garmin details and file imports populate sensor values. The earlier summary-only characterization was too broad.
- Sensor retention is coupled to valid GPS points in routeMetadata, Strava iteration and FIT record extraction. Add independent time-based telemetry; do not invent coordinates for indoor activity.
- `/api/fitness/replay` already performs owner-only lazy reads and optional enrichment. Extend compatible detail reads rather than bloating account hydration. Current enrichment persistence is conditional on a detailed polyline, which must be decoupled for sensor-only records.
- Health history already preserves missing days and source distinctions in some paths. Audit all analytics adapters for provider/method consistency and unavailable-state behavior before promoting their conclusions.

## Reference coverage ledger

“Composed” means a review composition exists. It does not mean native production, source connectivity, or final acceptance is complete.

| ID | Reference capability | Product destination | Phase B evidence | Remaining delivery |
| --- | --- | --- | --- | --- |
| F01 | Finance calm hierarchy and large useful chart | All eight screens, especially Observatory | Result/visual before supporting rows | C, E–H production adoption |
| F02 | Finance grouped setup and inline controls | Preferences, scope, import/setup | Scope entry and contextual detail | H full forms, errors and keyboard behavior |
| F03 | Shared numerical transitions/segments | Selected chart/choice changes | Retain existing number-tween, chart-tween, FocusSegments and haptic primitives; no competing framework | Step 3 binds these to new feature models; verify interruptions per slice |
| N01 | Night Lab exact atmospheric layering | Product canvas | Source/adaptation specimens; three radial + vertical base | C native rendering and gamut review |
| N02 | Night Lab translucent panels/highlights | Shared surfaces | Source alpha, edge, blur and shadow recipe | C accessibility/performance/device parity |
| N03 | Compact health-monitor graphs | Health Lab; Home retains curved shape | Superseded for Home by curved band/current marker | E connect observations and preserve inspection |
| N04 | Activity HR trace | Activity report | Full-width trace composition | D/E actual lazy sensor series |
| N05 | Time in zones | Activity report | Labeled duration/percentage rows | D zone settings, intervals and coverage |
| S01 | Soft Signal range today | Health and training detail | Marker/band composition | E real prior reference model |
| ST01 | Stadium event energy | No current adoption | Optional idea; not selected for this release | No implementation prerequisite |
| C01 | Crew Club weekly accountability map | Crew | Seven-day member matrix with linked focus | F actual authorized day buckets |
| C02 | Crew Club physical consistency | Selected dimensional buttons | Raised-base mechanics in native/web foundation | No full alternate theme selected |
| H01 | Halo large daily instrument | Home | Day dial and alternative activity-first layout | D/E actual intervals and day inspection |
| H02 | Halo day energy chart idea | Home/Progress | Existing moving-time chronology used instead | New energy model excluded; no evidence basis |
| H03 | Halo participant focus | Crew and Replay | Linked contribution focus; replay athlete selection | F/G production shared selection/state retention |
| H04 | Equal-distance shared visualization | Crew | Fixed day columns and linear contribution alternative | F units, privacy and stable totals |
| H05 | Motion-mapped haptics | Deliberate selection and earned events | Browser composition only | C/E–G native cues, cancellation, device test |
| B01 | Baseline personal range rows | Health Lab | All three observed-health row compositions | D/E provider/method/window evidence |
| B02 | Baseline distributions | Observatory and personal history | Race distribution and selected result | E/G real empirical distributions, no assumed Gaussian |
| B03 | Baseline diverging comparisons | Suitable grouped training comparisons | Activity split-delta rejected; no forced single Progress gauge | D/E/F valid comparison model |
| B04 | Baseline HR vs usual corridor | Activity | Alternative trace/corridor composition | D comparable prior streams and alignment |
| B05 | Baseline weekly consistency grid | Crew and Progress | Recorded participation matrix | F actual participation, future/missing distinctions |
| B06 | Baseline emphasis colors | Analytical charts | Gold/Silver plus sage reference/copper marker | C deliberate role/contrast selection |
| BL01 | Bloom | None | Excluded per request | None |
| T01 | Two complete selectable themes | Superseded | Precision default; selected raised buttons only | Full theme library excluded from current delivery |
| P01 | Training-first crew + optional health sharing | Crew settings | Sharing entry and explanation | F explicit grants, summaries and revocation |

## Selected compositions after owner review

| Screen | Selected direction | Reconciliation |
| --- | --- | --- |
| Home | Centered day instrument, existing week chart in a card, expanded curved health range gauges | Latest Activity stays; activity-first alternative not selected |
| Crew | Existing goal plus This Week Together and member/day map | Continuous daily aggregate bars; selected member highlights their share |
| Activity | Existing bottom sheet with cleaner hierarchy; supported zones/trace | Both plates now use zones; split-delta rejected |
| Progress | Existing Performance/Journey/Health Lab tabs and useful charts | Group reference gauges where related metrics warrant them |
| Health Lab | Grouped historical reference metrics and inspectable trends | Source/method/window/coverage remain explicit |
| Compete | Current product | Both replacements rejected; no redesign prerequisite |
| Observatory | Current product with common material alignment | New UX exploration needed before structural replacement |
| Replay | Current product with common material alignment | New UX exploration needed before structural replacement |

The owner called this direction sufficient to begin C, then requested consolidation and completion of Step 2. This constitutes composition direction, not native rendering acceptance or a blanket selection of all ideas in the original ledger. See the readiness record for unfinished evidence. Connected data and production error handling belong to the subsequent feature slices, rather than requiring new live-data pipelines to close the design study.

## Run locally

From `/Users/jerryliu/.codex/worktrees/9959/fitness-battle`:

```sh
python3 -m http.server 8766 --bind 127.0.0.1 --directory docs/design-studies/product-redesign
```

Open `http://127.0.0.1:8766/`. This standalone review avoids installing a second app framework and does not modify product runtime behavior. Production web remains `pnpm dev:web`; native development remains `pnpm --filter @fitness-battle/mobile dev --port 8081` from the same worktree after dependency/device setup.

## Runtime observations

The original source renders all seven direction controls and paired appearances locally at `/reference-preview/`. It preserves CountUp, DrawPath and ring motion rather than recreating them in the study. Halo selection retains the shared clock while focusing a participant; Baseline exposes actual window controls that change its supplied distribution. These are visual mechanisms to reuse; source fixture health judgments are not product evidence.

The composition studio was browser-checked for shared Crew selection, dark appearance, dimensional material and Replay athlete selection. The Home screenshot review confirmed complete cards and unclipped text at desktop review width. Further source-matched motion work and native physical rendering remain Phase C work.

### Rebuild the original reference

The checked-in preview runs immediately, without installing reference dependencies. To rebuild JS, fonts, utility CSS and HTML together, use the pinned standalone manifest (not a monorepo package):

```sh
reference_runtime=$(mktemp -d)
cp docs/design-studies/product-redesign/reference-runtime.package.json "$reference_runtime/package.json"
npm install --prefix "$reference_runtime" --package-lock=false
node docs/design-studies/product-redesign/build-reference.mjs "$reference_runtime"
```

The original TSX/CSS archive stays unchanged. Generated output belongs only to this review environment. Non-Inter source typefaces use Google Fonts and therefore require network access; browser fallback typefaces apply otherwise.

## Owner review incorporated

See [binding composition decisions](owner-feedback.md). The studio now explores stronger gold, curved health gauges, continuous aggregate bars, retained Progress tabs and a raised button whose base collapses on press. Both Activity plates use zones. Compete's rejected sketches are replaced by an explicit keep-current decision. Current Latest Activity, weekly-chart behavior and native sheets are retained by the production specification; this standalone study is not their runtime implementation. Observatory/Replay remain unselected studies.
