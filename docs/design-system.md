# Overtaek product design system

November 27, 2026

Overtaek should feel like a precise, inviting consumer fitness product: a quiet gold and silver environment, strong readable numbers, useful comparisons, and shared visuals that respond as one when explored. Athletic character comes through the data, the field, and earned moments. Everyday reading and controls remain calm.

The [consolidated project brief](reviews/product-redesign/project-brief.md) and [owner decisions](reviews/product-redesign/owner-feedback.md) govern current scope and supersede conflicting historical proposals below. The [Step 2 readiness record](reviews/product-redesign/step-2-readiness.md) distinguishes completed evidence from open gates.

This is the first design reference for mobile, consumer web, Rankings and the Observatory, Replay Studio, and their supporting flows. It takes priority over conflicting presentation guidance in [the previous guide](design-guide.md), [component guidelines](design/component-guidelines.md), historical studies, and appearance documentation. Where this guide is silent, use those documents as compatible supplements. Existing domain, authorization, privacy, integration, scoring, and period contracts remain authoritative. This document specifies the destination; it does not claim the current UI already implements it.

The [Tandem analysis and implementation plan](reviews/tandem-design-analysis-2026-11-27.md) explains the reference code, current gaps, data dependencies, and proposed delivery sequence.

## Design direction

Use Tandem's hierarchy and surface discipline, Night Lab's atmospheric depth in our own gold and silver, Halo's coordinated interaction and day overview, and Baseline's explanatory chart grammar. Learn Crew Club's consistency across type, geometry, light, icons, and press behavior. Treat these as ingredients in one system; individual pages must not become separate reference themes.

| Reference | Adopt | Adapt or leave behind |
| --- | --- | --- |
| Tandem finance | Quiet shell, selective raised surfaces, readable numerical hierarchy, inline comparisons, cohesive controls, restrained transitions | Indigo and lavender branding, desktop density on a phone, small faint labels |
| Night Lab | Broad atmospheric gradients, compact health trends, legible activity metrics, coordinated animated values | WHOOP-like three-ring dashboard, universal glow, unexplained strain/recovery scores |
| Soft Signal | Historical range band with a current marker | Serif wellness identity, large decorative orb |
| Stadium | Potential campaign or event-page energy | Default mobile chrome and poster typography |
| Crew Club | Member-by-day accountability map; consistent dimensional language | Cartoon palette, chunky universal extrusion, a new social feed |
| Halo | One meaningful day instrument; linked member focus across a shared visual and details | Concentric rings for comparing people, speculative energy curves, a decorative clock without timestamped data |
| Baseline | Range markers, reference corridors, diverging comparisons, session reports, weekly grids | Assumed bell curves, invented percentiles, clinical judgments, automatic green-good/red-bad interpretations |
| Bloom | No current adoption | Petal and garden direction |

### What makes a screen feel finished

Choose one primary question and one focal visual. Place the answer before a large bank of controls. Make every supporting number explain the same subject or lead to a clear next task. A header, a primary visualization, and quieter detail rows are often enough.

For each screen, specify its focal point, supporting information, primary action, inspectable state, and unavailable state before building. Inspect the first viewport and one scrolled viewport together. A beautiful hero above several unrelated card systems is an incomplete design.

Expression has a budget. Use one dominant visual device per viewport: the crew contribution chart, day instrument, race distribution, replay field, or athlete crest. Keep the nearby navigation, headings, buttons, and containers restrained. Gold must remain recognizable because most of the screen is neutral.

## Color and atmosphere

### Retain the gold and silver foundation

The implementation source remains `packages/shared/src/appearance.ts`, with Medal Gold defined in `brand-gold.json`. Extend that contract rather than introducing a second palette in a feature stylesheet.

| Role | Light | Dark | Meaning |
| --- | --- | --- | --- |
| Primary gold | `#FFB800` sRGB | Same | Primary action, current progress, selected quantitative subject |
| Wide gamut gold | `color(display-p3 1 0.735 0)` | Same | Existing supported wide gamut path |
| Primary text | `#142B3B` | `#F4F6F9` | Readings, headings, active labels |
| Supporting text | `#637482` | `#9BA3B4` | Units, context, secondary labels |
| Canvas | `#F8F9F6` | `#0B0C10` | Quiet base beneath atmosphere |
| Card | `#FFFFFF` | `#15171D` | Readable information surface |
| Polished Silver | `#626A74` | `#D7E3EC` | Secondary accent and focus |
| Comparison Silver | `#79838D` | `#ACBFCC` | Historical/reference series |
| Success | `#24765C` | `#8CCDAB` | Confirmed successful outcome where appropriate |
| Error | `#B93C3C` | `#F09C98` | Failure or action-required error |

Keep numerical text neutral by default. Gold on a light canvas is unsuitable for small text or a thin trace that fails contrast; preserve the brand fill and add a contrasting edge/marker or use a separately reviewed darker data stroke role. Test actual marks against their immediate backgrounds. Do not silently substitute a different brand gold. Gold-filled actions retain dark `textOnAction` in both modes.

### Atmospheric canvas recipe

Translate Night Lab's actual structure: a large top-center light source, a quieter side source, a distant lower source, and a base that settles back to neutral. Avoid a small gradient inside every card.

The November 28 [product redesign studio](design-studies/product-redesign/index.html) supersedes the earlier subdued wash values below for fidelity exploration: it retains the source three-radial-layer geometry, original per-mode alpha values and vertical base. Final colors remain under review. The following earlier values are historical tuning notes:

| Layer | Geometry | Light color and opacity | Dark color and opacity |
| --- | --- | --- | --- |
| Main wash | Ellipse `85% 38%` at `50% 2%`, transparent by 70% | Medal Gold at 12% | Medal Gold at 14% |
| Silver wash | Ellipse `70% 40%` at `105% 40%`, transparent by 70% | `#ACBFCC` at 18% | `#ACBFCC` at 8% |
| Lower wash | Ellipse `60% 30%` at `-10% 75%`, transparent by 70% | Medal Gold at 4% | Medal Gold at 3% |
| Base | Top to neutral by halfway down | Existing canvas | Existing canvas |

Blend over the canvas, behind opaque reading surfaces. The light result should read as neutral silver with sunlight, not beige paper. The dark result should read as ink with reflected gold, not a yellow fog. Place light sources consistently across pages. Full-width desktop surfaces use larger elliptical dimensions while retaining the same relative locations and hierarchy.

Implement the recipe once per platform from shared plain data. A native SVG gradient backdrop is sufficient; do not add a dependency just for this. The backdrop ignores touch, does not animate continuously, and stays out of Mapbox/Three.js scenery. Canvas atmosphere must not tint maps, create inferred geographic signals, or obscure attribution. Reduce Transparency uses opaque reading/HUD surfaces.

### Secondary color has a job

Gold and silver remain the default. Existing success and error colors retain their meanings. A warmer orange marker or a sage reference band can be explored as a limited analytical variant, especially for current-versus-usual comparisons. Neither is a new universal brand accent yet.

For an initial implementation, use a Silver reference band, Gold current marker, and neutral text. If a richer analytical palette is later selected, introduce explicit `chartReferenceBand`, `chartCurrentMarker`, and directional status roles with accessible light/dark pairs. Do not color every chart differently. Heart-rate zones need a labeled ordered scale; participant identity needs stable mappings; neither should borrow unrelated success/error meanings.

## Surfaces and geometry

Use three reading levels: open canvas for continuous information, a quiet card for a meaningful bounded task, and a floating material surface for controls over content. Large opaque surfaces can still have a subtle highlight and shadow. Glass is useful when it communicates layering, especially on a map; blur is not a requirement for every card.

Retain 20-unit cards, 24-unit sheets, 12-unit fields, and pill buttons/short choice controls. Use the existing spacing scale: 4, 8, 12, 16, 20, 24, and 28. Mobile page gutters are 20. Card padding is usually 16 or 20. Related rows share a surface and use internal spacing or a quiet divider. Separate tasks with a larger gap before adding another border.

As an initial surface study, use a light inset top highlight and a broad low-opacity shadow displaced downward. Dark cards use a fine top edge and subtle elevation through luminance. Avoid a dark drop shadow and strong outline on the same ordinary card. Keep list rows flat. Controls may have a small press displacement; information panels should not look permanently pressable.

Depth follows a common light direction: highlights above, contact shadows below. The athlete crest, earned results, and selected interactive objects can be more dimensional than ordinary data panels. A proposed dimensional theme must change press, edge, shadow, icon weight, and type together; adding an extruded button to the default theme is insufficient.

## Typography and icons

Treat the existing Urbanist family and 12 shared semantic roles as implementation evidence, not aesthetic constraints. The November 28 product review compares Barlow Semi Condensed with Instrument Sans against Spline Sans Mono with Instrument Sans in complete screen compositions. The owner provisionally accepts faithful Instrument Sans text / Barlow numbers and rejects reimagined Spline Sans Mono numbers. Refine the faithful hierarchy in the first real product slice, then centralize it in semantic adapters. Preserve Nunito Sans Black for existing racing identity artwork. Baseline's monospaced precision is a reference for alignment and numerical clarity, not an instruction to add another product typeface.

| Role | Size and line height | Weight | Use |
| --- | --- | --- | --- |
| display | 32 / 38 | 700 | Main page title |
| heading | 20 / 26 | 700 | Section heading |
| body | 16 / 24 | 500 | Explanatory text |
| label | 14 / 20 | 600 | Controls |
| caption | 13 / 18 | 500 | Axes, units, metadata |
| hero | 48 / 54 | 800 | One focal reading |
| metric | 28 / 34 | 700 | Supporting metric |
| row | 17 / 24 | 600 | List identity/title |
| value | 20 / 26 | 700 | Aligned row reading |
| support | 14 / 20 | 500 | Row context |
| field | 13 / 18 | 600 | Input label |
| nav | 12 / 18 | 600 | App navigation |

Use `SHELL_TYPOGRAPHY` and platform adapters; keep tracking there. A screen should need only a subset of the roles. Keep large figures spacious, units smaller and aligned, and decimal precision stable during transitions. Use tabular figures for animated readings and aligned tables. Do not turn all headings into uppercase tracking or bold every number.

Use the existing Tabler catalog for native chrome, with consistent stroke and optical sizes; use the corresponding existing web icon system consistently. Provider logos, flags, crest artwork, and maps have their own rendering needs. Never mix emoji, heavy filled symbols, and thin utility outlines as peers. Icons accompany clear labels when their meaning is ambiguous.

Retain native font scaling, web rem sizing, and real text semantics. At large text sizes, reflow hero and controls vertically, and allow units/labels to wrap. Charts reserve more label room or fewer ticks rather than shrinking text below the contract.

## Component rules

| Component | Visual and behavioral contract |
| --- | --- |
| Page header | One title; time/scope context only when needed; one clear action group; allow actions to wrap |
| Metric readout | Label, value, unit, relevant date/reference; one stable reading location during inspection |
| Card | Meaningful task boundary; quiet edge; optional heading/action; no required subtitle template |
| Data row | Identity on left, aligned value on right, optional comparison below; selection and navigation are distinct actions |
| Primary button | Gold with dark label, 48-unit native minimum height, specific verb; reserve emphasis for the next meaningful action |
| Secondary action | Neutral surface or text/chevron destination; no competing gold pills |
| Segmented choice | One moving neutral highlight for short mutually exclusive choices; accessible selected state; no gold control fill |
| Section tabs | Quiet underline or existing tab treatment for content destinations; preserve state when returning |
| Filters | Compact scope summary, common choices nearby, advanced choices in a sheet/popover; expose active scope and clearing |
| Sheet/dialog | Preserve parent and selection through exit; Back/Escape and return focus; scrollable body and safe-area action |
| Chart | Stable scale and identity, units, relevant reference, inspection, accessible equivalent, honest gaps |
| Member selector | Label/avatar and clear selected state; update the shared visual and detail together; provide All/Crew to clear focus |
| Empty state | Describe the actual missing input and useful next action; preserve the composition without fabricated readings |

Build composition from these pieces rather than creating a universal dashboard-card component with many unrelated variants. A chart and its comparison rows belong together; a map needs its own viewport and floating controls.

## Chart language

### Match geometry to the question

| Question | Preferred form | Required context |
| --- | --- | --- |
| How much this week | Equal-spaced daily bars or existing cumulative line | Dates, units, elapsed/future distinction |
| Where am I versus my history | Current marker over an observed reference band | Reference window, sample availability, method |
| How did a metric change | Open line with optional quiet corridor | Actual dates, gaps, comparable source/units |
| Who contributed to the crew | Stacked daily bars or one linear contribution rail | Additive shared unit, fixed member identity, totals |
| Who showed up on which day | Member rows by seven date columns | Recorded/missing/future states; no invented commitment |
| How far above or below a reference | Diverging bars around a labeled zero | Signed units and what zero means |
| How did a session compare | Summary comparison rows and scatterplots now; trace/corridor later | Matching sport, cohort and comparison basis |
| Where is a race result in the field | Empirical distribution with selected result | Edition, category, clock, coverage and eligibility |
| What happened during a replay | Geographic field plus linked linear timeline | Replay clock and interpolation meaning |

Lines are usually unfilled; use a restrained fill for a real reference corridor or a deliberately selected area chart. Keep grid lines quiet, axes readable, and the current marker distinct. Preserve the existing Open line and StandardLineChart inspection contracts. The range overlay extends those charts rather than starting a competing chart library.

Use equal distances for equal time or quantity. Concentric rings have different circumferences, which makes cross-person lengths hard to compare. A clock dial is appropriate for one person's time of day; a shared comparison uses equal-spaced axes, rows, or bars. Do not use a ring to imply percent completion when no denominator exists. Do not normalize unrelated health readings to seven-day maxima and present them as goal completion.

### Comparison meaning

Recorded value, historical reference, target, and forecast are separate concepts. Label the one actually shown. Existing health corridor calculations are descriptive historical ranges; they are not medical definitions of normal, readiness, or safety. Preserve their method until a separately tested domain change is approved. Prefer copy such as “within your recorded range” or “versus your previous four weeks” with dates and coverage.

Never draw a bell curve because it looks elegant. Use an empirical distribution when the underlying sample and method support it. Percentiles require a real population/window and a specified tie rule. Do not copy Baseline's fixed distributions, ±10% bands, health judgments, or future recovery estimates into production.

Percent change is unsuitable for zero baselines and some measurements. Use absolute deltas with units when more interpretable. A higher resting heart rate and longer training duration cannot share a universal “up is good” treatment. A missing reading is a gap or unavailable value, not zero. Curves must not overshoot measured extrema or bridge unobserved gaps misleadingly.

### One selection across multiple views

Own `selectedMemberId`, `selectedDay`, and the active metric/time window at their nearest shared screen parent. The chart, row highlight, contribution receipt, and applicable map marker consume that selection. Tapping a member focuses their existing marks while retaining aggregate context. Provide a visible All/Crew control and support selecting the same person again to clear where appropriate.

The default crew proposal is a shared weekly chart with seven equal-spaced day columns. Member contributions stack in an existing additive unit such as sessions or hours. Focusing Sophia highlights her existing segments, leaves total bar heights and the scale fixed, and shows her contribution for that scope. Peer marks stay visible in quieter silver. The adjacent member-by-day matrix highlights the same row. A day selection opens only authorized recorded activities for that date. For a unique-contributors contract, use participation marks and a distinct weekly count; daily contributor counts cannot be summed into a weekly unique total.

Keep participants in a stable order during selection. A separate explicit ranking/metric change may reorder rows with animation, while preserving the selected person and keyboard focus. Contribution share is not a health ranking, personal commitment score, or competition score. Mixed sports use an existing compatible metric; do not sum unlike sport distances into an unexplained total.

## Motion and haptics

Motion should make a state change understandable. The active control, numerical receipt, data geometry, and selected detail move together. Do not remount an entire screen to replay its entrance whenever a filter changes.

| Change | Starting timing | Behavior |
| --- | --- | --- |
| Press/release | 100–140 ms | Small compression or displacement with immediate response |
| Segment or member focus | 220–280 ms | Measured highlight and data emphasis move together |
| Number and chart update | 280–420 ms | Continue from the currently displayed value/geometry |
| Sheet/navigation | 220–320 ms | Preserve spatial origin and retained parent |
| Earned event | Existing dedicated choreography | Reserved for authoritative outcomes |

These are initial tuning ranges, not reasons to add a new animation framework. Reuse Motion on web, existing native animation primitives, and the shared timing contract. Add semantic timing roles only when the first pilot demonstrates a need. Each transform has one owner.

Rapid taps cancel or retarget the previous transition. Interpolate only compatible geometry; crossfade incompatible datasets or resample by a valid common domain. Changing metric units must never tween through readings that pretend to be the other unit. Logical state updates immediately; animation is presentation. Screen readers receive the final meaningful selection/readout once, not every animation frame.

Numbers start at their actual reading on initial load. Routine tab changes do not count up from zero or wait for staggered decoration before becoming usable. A deliberate first reveal can draw the focal chart once if it remains immediately readable. No continuously breathing numeric indicators or glowing chart loops. Retained hidden scenes pause their clocks; reduced motion snaps geometry/readings and uses immediate highlights.

Use existing `playCue`, `playPattern`, preferences, cancellation, and throttling. One light selection cue corresponds to a committed tab/member choice; bounded selection ticks follow actual chart sample changes during scrubbing. An earned pattern belongs to a confirmed overtake or milestone. Do not vibrate on every tween frame, passive refresh, entry stagger, or camera animation. Align cues with the interaction/crossing event, and cancel stale patterns on interruption or backgrounding. Web remains usable when haptics are unavailable.

## Apply the system to each product surface

### Home and the day instrument

Home remains an overview of recorded activity, weekly training, and available health readings. Start by simplifying the existing weekly chart and supporting health cards with the new material and coordinated inspection. Keep Sync and Manual actions accessible without creating a new recording destination.

Develop a Halo-inspired day instrument as a focused design pilot. Its valid near-term input is timestamped recorded activity. A linear 24-hour ribbon is the safest initial form; a single circular dial is an alternative when it makes daily rhythm easier to read. Gold marks movement, silver provides time structure, and a clear Now marker locates the day. Show sleep intervals only where actual bed/wake timestamps are available; a duration alone is insufficient. Unknown time stays unknown.

The center/readout reports an existing quantity such as today's moving time or selected activity. It does not imply readiness, energy remaining, a prescribed strain target, or percent of day successfully completed. Place the centered day instrument on Home, retain the weekly chart in its own card, and preserve current Latest Activity, following owner review.

### Crew

Lead with the existing crew metric/contract and one shared contribution visualization. Add the member-by-day accountability map beneath or within its detail. Recorded participation can ship without commitments. A planned/resting/target state requires actual supporting records and an agreed feature contract.

Keep the existing relay/crew model as the source of totals. Introduce linked focus across bars, member rows, receipt, and existing member detail. Flat rows and restrained avatars provide social identity; reserve dimensional treatment for the shared goal or selected object. Preserve block behavior, authorized reads, and the distinction between visible identity and authoritative totals. Expose no hidden member detail through a tooltip or matrix.

Baseline-style personal-reference comparisons are suitable for a person's own training and progress. Shared health-baseline comparisons require explicit sharing and comparable historical data. Crew membership alone does not authorize private health access. Do not introduce health ranking or a Moments feed as a styling change.

### Activities and Progress

Make activity detail a readable report: identity and time, one primary result, quiet summary rows, an actual comparison, then optional route/replay. Retain the existing session scatterplots, five-session trends, relative Speed/HR index, and seven-day contribution; improve the visual relationship among them before adding charts.

Use small open-line trends for available health series, current-marker range rows, and existing corridors in Health Lab. Keep Performance, Journey, and Health Lab recognizable but use the same headers, controls, surfaces, and chart inspection. The body scan can remain the expressive focal element where selected; its sheet and telemetry must follow the same reading system.

Night Lab's within-session heart-rate trace and zone bars, and Baseline's split-delta chart, are strong future components. They require the corresponding stored samples/splits and valid zone definitions. Session average heart rate cannot generate a trace or time-in-zone. A comparative corridor “at this pace” additionally needs comparable historical streams and a specified alignment method. Do not ship recovery forecasts or inferred VO₂ max as visual filler.

### Rankings and the Observatory

Use the same appearance roles, typography, and controls as the consumer app. Replace local light-only palette overrides. Give the main result distribution, result list, or selected athlete comparison the most visual space. Consolidate distance, edition, category, and clock into one understandable scope area; keep secondary filters available in a sheet/popover.

Desktop can use a wide reading canvas with one secondary inspector column. Small screens stack the visual and results, with a compact scope trigger and selected-result receipt. Dense result tables remain useful; align values, retain headers, and progressively reveal less important columns. Treat results and race coverage as data, not a set of equally emphasized promotional cards.

Selecting a result highlights it on the empirical distribution and opens the matching receipt. Changing category or edition visibly updates scope, data, and selected-result validity together. Preserve official placement, eligibility, clock semantics, coverage disclosures, and real missing-result behavior. Restrict Stadium's poster style to a separately scoped event/campaign concept.

### Replay Studio and Compete

Replay leads with the race/course stage once a race is selected. Compress repeated filter cards and picker shelves into a scope header or expandable race chooser. Keep one primary transport area with play/pause, timeline, and speed; camera/presentation settings are secondary. On desktop place participant inspection beside the stage; on mobile use the existing sheet without shrinking the map as the sheet moves.

Clicking an athlete coordinates map focus, row highlight, timeline annotations, and receipt. Shared state owns selection and camera commands; a visual refactor must preserve pause, seek, clock mode, and retained viewport. Keep race-result interpolation distinct from recorded GPS history and asynchronous competition replay.

Preserve geographic 3D defaults and existing points-field behavior. Gold and silver style the chrome and selected marks while scenery keeps its own palette. Avoid applying the background wash or generic card shadows inside the renderer. Quiet chrome should let the field carry the athletic identity.

## Theme library

Separate appearance mode from theme identity. System/Light/Dark resolves brightness; a future theme defines a complete visual grammar. The first production target is the gold and silver system above. Additional themes remain studies until selected.

The owner narrowed dimensional exploration to selected buttons with a fixed raised base and a depressing face. A second complete theme and Stadium campaign theme are outside current delivery. Do not mix these treatments arbitrarily across screens or implement automatic theme rotation without a separate product decision.

A theme must define colors, canvas layers, surfaces/elevation, radii, type-role mapping, icon weight, data-mark treatments, and motion/press recipes for both appearances. It must cover primary/secondary actions, fields, choices, sheets, charts, rows, empty/loading/error states, and map HUDs. The theme cannot change navigation meaning, access, scoring, units, chart geometry, or data eligibility.

Extend the existing shared token modules and platform providers when a second theme is actually ready. Keep plain token data in shared; retain React/CSS/native adapters in their apps. Do not create a speculative theme engine or copy every screen per theme. Switching a theme should update consumers without resetting navigation, selection, scroll, or playback.

## Engineering and review contract

Reuse the existing UI and chart layers. Centralize visual recipes and calculation/formatting rules; keep page composition and platform interaction native to each app. Extract a new primitive after it solves a real repeated need in the pilot. Do not introduce DOM, Next, React Native, or renderer code into `@fitness-battle/shared`.

Every visual PR includes the following evidence at its actual affected routes:

- Light and dark, narrow and standard phones, and desktop where supported; native large text and web 200% zoom.
- Initial and scrolled composition, selected/inspected state, rapid switching, and return navigation with state retained.
- Recorded, sparse, empty, loading, disconnected, and error states relevant to the component.
- Keyboard/focus, accessible names/readouts, reduced motion, and Reduce Transparency where material is used.
- Correct units, time zones, gaps, baselines, privacy filtering, and unchanged authoritative totals.

Evaluate coherence: do headers, row values, charts, buttons, sheets, shadows, icons, and backgrounds feel authored together? Remove extra controls, repeated readings, unnecessary wrappers, and one-off overrides before adding polish. A CSS-token change alone does not complete a redesign.

Follow the repository verification policy: finish planned implementation before running the relevant local checks, unless the user explicitly requests otherwise. Presentation changes need focused component/interaction checks; changes to calculations, periods, SQL, or scoring also require semantic tests. Visual inspection remains necessary for actual layout and motion.

Product copy stays identical across production and debug builds. Data provenance and isolation remain in the data layer. An unavailable integration shows its actual connection state. Visual prototypes do not establish new rewards, health guidance, consent, scoring, or source capabilities.


## November 28 product redesign review

The [audit and coverage ledger](reviews/product-redesign/README.md) and [full-screen studio](design-studies/product-redesign/index.html) take priority over earlier restrictions on retaining the current typography or layout. Design from the user task and selected reference principles; current code and UI are evidence, not a ceiling. Review faithful and reimagined compositions with the same records before choosing production recipes. The eight-screen browser study specifies composition and interaction direction; it is not native production integration or device validation.

## Owner review of the A and B compositions

The [owner feedback and Phase C decisions](reviews/product-redesign/owner-feedback.md) supersede conflicting proposals above. Precision leads with stronger gold atmosphere. Home keeps the day instrument, existing weekly chart in a card, and current Latest Activity. Health uses curved gauges with a typical-range segment and current marker. Crew adds continuous aggregate bars and a weekly member map alongside existing features. Retain activity sheets and Progress tabs; drop split-delta graphics. Keep current Compete. Observatory and Replay need further task-based exploration before structural changes.
