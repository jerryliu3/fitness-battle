# Fitness Battle — Admin revamp implementation plan

**Target repository:** `jerryliu3/fitness-battle`  
**Product:** Overtaek / Fitness Battle  
**Status:** Execution plan; PR 01 and PR 02 prepared for review (verification gates outstanding)  
**Delivery model:** One numbered step = one independently reviewable PR, merged in order.

## 1. Objective and scope

Transform the existing admin utilities into a dedicated, desktop-first, mobile-capable competition management studio. Borrow Tandem’s navigation, contextual editing, progressive disclosure and visual craftsmanship while preserving Overtaek’s Urbanist typography, medal gold (#FFB800), sport imagery, shared appearance tokens and light/dark modes.

The final workspaces are Overview, Waves, Courses, Special events, Athletes and Sandbox. Preserve existing capabilities and URLs wherever possible. This is not a consumer-app redesign, a scoring-engine rewrite, or an authorization redesign. Audit history is an optional follow-up, not a prerequisite for the core revamp.

## 2. Execution rules

- Branch each PR from the latest merged main; do not combine unrelated steps. Keep the application usable after every merge.
- Before editing, inspect current repository instructions, package scripts, route tree, schemas and tests. File names below are source-review anchors, not guaranteed current paths.
- Reuse existing domain logic and shared UI primitives; avoid a new UI framework or duplicate theme system.
- Preserve server-side authorization, production demo restrictions, transaction semantics, audit receipts, revision checks, confirmation requirements, frozen course snapshots and Eastern weekly scheduling semantics.
- Add API capabilities only where necessary; use additive contracts and narrowly scoped reads. Do not run destructive mutations against production during testing.
- Every PR description must include scope, screenshots where applicable (light/dark and responsive), tests run, known limitations, and rollback notes. Run repository-prescribed lint, typecheck, unit/integration tests and build; report any failures rather than claiming success.
- Use synthetic fixtures for UI verification. Never invent live counts, statuses, athlete data or geographic previews.
- For UI PRs, verify desktop (1440px), laptop (1024px), tablet (768px), and phone (390px), keyboard focus, reduced motion, loading, empty and error states as relevant.

## 3. PR sequence

### PR 01 — Baseline and regression safety
**Suggested branch:** `admin/01-baseline`

**Goal:** Establish the behavior that the redesign must preserve.

**Implementation checklist**
- [ ] Inventory existing admin routes, navigation, controls, endpoints, permissions and mutation contracts; map each control to its future workspace.
- [ ] Capture current authenticated admin screenshots in a safe development environment in both themes; document shell and responsive issues.
- [ ] Add missing focused regression tests for admin access, local versus database-backed operations, stale previews, and existing route/event/field workflows where feasible.
- [ ] Record the actual test commands and baseline failures in repository documentation.

**Acceptance:** A capability matrix covers all existing actions, including the Round lab; baseline tests and known failures are documented. No intended UI or business behavior change.

**Dependency:** None. **Rollback:** Revert documentation/tests only.

### PR 02 — Dedicated admin shell
**Suggested branch:** `admin/02-shell`

**Goal:** Remove the consumer phone-shell constraint without breaking authentication or URLs.

**Implementation checklist**
- [ ] Inspect `apps/web/src/app/app/layout.tsx`, `PhoneShell`, `packages/shared/src/product-routes.ts` and admin access guards.
- [ ] Separate consumer and admin layout boundaries using route groups or another verified Next.js layout arrangement. A nested admin layout alone cannot remove an inherited parent shell.
- [ ] Implement `AdminLayout`, `AdminSidebar` and `AdminPageHeader`; use existing appearance provider and Urbanist roles.
- [ ] Introduce responsive navigation, active state, account context and a return-to-app link. Initially link only to working destinations; retain legacy entry points.
- [ ] Remove consumer bottom navigation and phone-specific width/button constraints from admin only.

**Acceptance:** Existing admin pages work in the dedicated shell, direct links and refreshes work, unauthorized users remain blocked, consumer pages are unchanged, and mobile navigation is usable.

**Dependency:** PR 01. **Rollback:** Restore previous layout routing.

### PR 03 — Shared admin interaction primitives
**Suggested branch:** `admin/03-primitives`

**Goal:** Establish a coherent UI vocabulary before redesigning individual workspaces.

**Implementation checklist**
- [ ] Add reusable table, filter bar, detail panel, form section, confirmation dialog, notice and empty-state components under `features/admin/components/`.
- [ ] Reuse `AppText`, `AppHeading`, `SectionHeader`, `Surface`, `FocusSegments`, `SearchableCombobox`, `Sheet`, avatars and existing motion tokens where suitable.
- [ ] Use semantic theme tokens, quiet borders, restrained gold actions, accessible focus and responsive forms. Treat proposed radii and spacing as starting points, not fixed requirements.
- [ ] Separate mutation receipts from refresh/loading state in `useAdminRouteApi` or its verified successor; preserve success feedback after reload and surface conflicts clearly.
- [ ] Add component and request-state tests; migrate a small existing admin surface as proof of integration.

**Acceptance:** Consistent keyboard-accessible controls; successful mutations retain their receipts after refresh; errors and loading states are distinct; no domain logic changes.

**Dependency:** PR 02. **Rollback:** Revert primitive adoption and request-state changes together.

### PR 04 — Course catalog read model and library
**Suggested branch:** `admin/04-course-library`

**Goal:** Make saved courses discoverable and visually meaningful.

**Implementation checklist**
- [ ] Inspect `admin-routes-workspace.tsx`, route overview helpers and `/api/admin/routes`.
- [ ] Add lightweight authorized catalog summaries only for missing fields needed by search, rotation and QA filtering; avoid returning every full GPS path.
- [ ] Build searchable course library with gallery/table views, rotation and QA filters, meaningful names and copyable IDs.
- [ ] Reuse `RouteStaticPreview` with actual saved geometry; lazy-load previews and handle unavailable map tokens without fake maps.
- [ ] Keep existing editor and actions accessible during transition.

**Acceptance:** Courses can be located without knowing IDs; filters reflect authoritative data; loading/empty/error states work; existing route operations remain reachable; list payload is bounded or paginated as appropriate.

**Dependency:** PR 03. **Rollback:** Restore old catalog UI; additive read fields can remain if compatible.

### PR 05 — Course detail, GPX and geometry QA
**Suggested branch:** `admin/05-course-editor`

**Goal:** Replace the long inline editor with a map-centric course workspace.

**Implementation checklist**
- [ ] Create contextual course detail and responsive split-pane editor with map, metadata, distance, geometry and rotation status.
- [ ] Implement GPX import flow: select/drop, validate, preview, metadata, save; keep raw coordinates under Advanced.
- [ ] Expose raw versus matched geometry, matching timestamps and quality flags when available; preserve individual and bulk matching operations.
- [ ] Preserve onboarding/surface assignments and rotation management; clearly distinguish catalog changes from frozen snapshot updates.
- [ ] Add unsaved-change protection, sticky save actions, explicit errors and mutation receipts.

**Acceptance:** Create/edit/import/match/assign workflows remain functional; invalid GPX is rejected safely; geometry comparison uses real coordinates; saving a catalog route does not silently modify frozen waves.

**Dependency:** PR 04. **Rollback:** Restore prior editor while retaining catalog compatibility.

### PR 06 — Waves workspace and frozen course correctness
**Suggested branch:** `admin/06-waves`

**Goal:** Organize weekly competitions by lifecycle with authoritative course details.

**Implementation checklist**
- [ ] Inspect wave assignment and snapshot endpoints, including `/api/admin/routes/assign` and `/api/admin/routes/refresh-snapshots`.
- [ ] Build upcoming/current/past master-detail workspace with Eastern weekly windows and assignment status.
- [ ] Retrieve actual frozen geometry via existing contract or a narrowly scoped authorized read extension; label catalog previews explicitly if snapshots are unavailable.
- [ ] Expose eligible upcoming overrides and separate confirmed snapshot refresh actions according to existing server rules.
- [ ] Test started/frozen versus upcoming behavior and missing snapshot states.

**Acceptance:** Wave status and dates are accurate; frozen geometry is never misrepresented; disallowed overrides are rejected server-side; all existing assignment operations remain available.

**Dependency:** PR 05. **Rollback:** Restore old wave UI; preserve snapshot semantics.

### PR 07 — Wave fields, participants and field operations
**Suggested branch:** `admin/07-wave-fields`

**Goal:** Move competition operations into their relevant wave and field context.

**Implementation checklist**
- [ ] Inspect `admin-wave-participants.ts`, `/api/admin/fields` and `/api/admin/compete`.
- [ ] Add sport-grouped fields and searchable seated-athlete rosters, with on-demand/paginated reads if needed.
- [ ] Reuse standings/avatar patterns; prioritize names, sport and enrollment context over UUIDs.
- [ ] Move field closure/restart controls into field detail with explicit scope, eligibility and confirmation; retain legacy access until migration is verified.
- [ ] Test target switching, stale requests, permissions and mutation outcomes.

**Acceptance:** Operators can locate a field and participant without scrolling through unrelated tools; field actions affect only the confirmed target and retain existing server protections.

**Dependency:** PR 06. **Rollback:** Restore legacy field controls and roster presentation.

### PR 08 — Special events catalog and lifecycle operations
**Suggested branch:** `admin/08-events-catalog`

**Goal:** Start from existing events rather than a creation form.

**Implementation checklist**
- [ ] Inspect `/api/admin/special-events`, preset definitions and `specialEventPhase()`.
- [ ] Build lifecycle-grouped edition list and recurring-template tab; show sport, format, dates, entrants and operational state when available.
- [ ] Distinguish ended/awaiting settlement from actually settled using authoritative lifecycle fields, not end time alone.
- [ ] Contextualize existing publish, unpublish, finalize, settle and scheduler actions with eligibility, confirmation and feedback.
- [ ] Keep existing creation/edit workflow reachable pending PR 09–10.

**Acceptance:** Drafts, registration, upcoming, active, ended and settled states are accurately distinguishable; existing operations remain functional; scheduler actions are not disguised as ordinary edits.

**Dependency:** PR 03 (merge after PR 07 for sequential delivery). **Rollback:** Restore existing event list and controls.

### PR 09 — Structured event format and rules editor
**Suggested branch:** `admin/09-event-rules`

**Goal:** Make normal event configuration possible without editing JSON.

**Implementation checklist**
- [ ] Inventory all current presets (eight at source review; verify current count) and supported configuration axes.
- [ ] Build format selection and conditional rules controls using `buildSpecialEventPreset()` and existing validators.
- [ ] Cover grouping, match format, cadence, scoring, divisions and applicable relay/survivor/knockout settings.
- [ ] Keep Advanced JSON editing synchronized with one canonical validated state; preserve supported fields during round trips.
- [ ] Integrate into existing creation/edit flow without changing scheduling behavior yet.

**Acceptance:** Every supported preset can be configured and round-tripped; incompatible settings produce actionable validation; existing event configurations are not silently lost.

**Dependency:** PR 08. **Rollback:** Restore raw configuration editor.

### PR 10 — Event scheduling, preview and publishing workflow
**Suggested branch:** `admin/10-event-publish`

**Goal:** Complete the Format → Rules → Schedule → Review workflow.

**Implementation checklist**
- [ ] Add date/time inputs with explicit America/New_York timezone handling, DST validation and preset-specific registration cutoffs/durations.
- [ ] Support multi-week formats and existing repeating-template behavior; avoid requiring manual ISO timestamps.
- [ ] Add review summary and read-only athlete-facing registration preview using existing product components where feasible.
- [ ] Preserve draft/save/publish semantics and provide unsaved-change protection and clear publication confirmation.
- [ ] Test DST transitions, multi-week knockout, recurrence, invalid schedules and API payload parity.

**Acceptance:** Normal event creation needs neither JSON nor ISO timestamps; preview accurately reflects supported athlete-facing information; publish and edit operations preserve existing domain constraints.

**Dependency:** PR 09. **Rollback:** Restore prior scheduling/publishing UI without changing saved event data.

### PR 11 — Authorized athlete lookup and directory
**Suggested branch:** `admin/11-athlete-directory`

**Goal:** Replace UUID-first discovery with a restricted searchable roster.

**Implementation checklist**
- [ ] Inspect `admin-auth.ts`, `lib/auth/admin-access.ts` and existing athlete preview endpoints.
- [ ] Add narrowly scoped server-authorized, paginated athlete lookup; minimize returned fields and expose email only where justified.
- [ ] Build searchable directory and selected-athlete detail with available enrollment, field and results data.
- [ ] Retain direct UUID lookup and copyable identifiers; handle no matches and unavailable data.
- [ ] Test unauthorized access, production demo restrictions, pagination and target-switch races.

**Acceptance:** Authorized operators can find athletes by supported identifiers without repeated UUID entry; unauthorized callers receive no roster data; selected identity is unambiguous.

**Dependency:** PR 03 (merge after PR 10). **Rollback:** Remove directory UI and new read endpoint together.

### PR 12 — Contextual athlete actions and mutation safety
**Suggested branch:** `admin/12-athlete-actions`

**Goal:** Move live account administration out of the mixed Round lab.

**Implementation checklist**
- [ ] Inventory every action in `admin-scenario-controls.tsx`, `/api/admin/scenarios` and relevant compete operations; reconcile the earlier review’s approximate action count against current code.
- [ ] Group activity, registration, competition, results and settlement tasks; reveal only relevant fields for each operation.
- [ ] Keep selected athlete and sport visible; make self/other and database scope explicit. For overtake actions, show both athletes and direction.
- [ ] Preserve loaded preview, revision checks, reason, exact confirmation, authorization and audit ID receipts.
- [ ] Extend `admin-scenario-controls.test.ts` coverage for stale previews, delayed target changes, failures and confirmation gating.

**Acceptance:** All existing live athlete actions have an equivalent contextual workflow; no mutation can bypass existing confirmation or server safeguards; stale target data cannot be applied to a different account.

**Dependency:** PR 11 and PR 07. **Rollback:** Restore legacy live controls until replacement is verified.

### PR 13 — Isolated Sandbox workspace
**Suggested branch:** `admin/13-sandbox`

**Goal:** Give local simulation and experience testing their own clearly isolated home.

**Implementation checklist**
- [ ] Move existing local simulation controls into Sandbox with persistent local-only context.
- [ ] Show simulation time, sessions, registrations and settled rounds; preserve copy-account-to-local, join running, add 5 km, advance day, close round and reset capabilities where present.
- [ ] Reuse `WeekReveal` and existing results experience for preview/replay; put raw state under Advanced.
- [ ] Remove migrated live controls from the legacy Round lab; preserve legacy URLs through appropriate redirects or a transition page.
- [ ] Verify local simulation actions do not invoke production mutation endpoints.

**Acceptance:** Local simulation and database-backed operations are visually and technically distinct; all baseline lab capabilities are accounted for; reset and preview work without production writes.

**Dependency:** PR 12. **Rollback:** Restore legacy lab routing and local controls.

### PR 14 — Operational overview and final navigation
**Suggested branch:** `admin/14-overview`

**Goal:** Make the default admin landing page decision-focused.

**Implementation checklist**
- [ ] Build overview from authoritative read models: current wave, seated athletes, active courses, upcoming events and actionable issues where data supports them.
- [ ] Show actual assigned course preview and Eastern competition window; distinguish missing data from zero.
- [ ] Link route QA flags, upcoming assignments and ended/unsettled events to their relevant filtered workspace.
- [ ] Complete six-destination navigation and legacy URL compatibility; use bounded requests and independent failure states.
- [ ] Do not add decorative analytics or invent operational metrics.

**Acceptance:** Overview answers what is happening, what is next and what needs attention; every metric has a defined source and scope; links lead to actionable records.

**Dependency:** PRs 04–13. **Rollback:** Restore prior admin landing page and navigation defaults.

### PR 15 — Integration, accessibility and visual polish
**Suggested branch:** `admin/15-polish`

**Goal:** Deliver a cohesive production-ready experience rather than six unrelated screens.

**Implementation checklist**
- [ ] Reconcile the PR 01 capability matrix; verify no lost route, wave, field, event, athlete or simulation operations.
- [ ] Review all screens in both themes and target widths; fix overflow, inconsistent typography, focus, contrast, dialogs, motion and touch targets.
- [ ] Verify loading/empty/error/conflict states, unsaved changes, deep links, refreshes and back navigation.
- [ ] Run safe end-to-end workflows with synthetic fixtures; verify server authorization and consumer-app regression coverage.
- [ ] Remove obsolete admin UI/CSS only after confirming no remaining references; update operator and developer documentation.

**Acceptance:** All release gates below pass or explicitly documented blockers are resolved before rollout; no unexplained regression or lost capability.

**Dependency:** PR 14. **Rollback:** Revert polish/cleanup changes independently; retain prior working workspaces.

## 4. Release gates

- [ ] Dedicated admin shell; no consumer navigation or unrelated overlays.
- [ ] Six coherent workspaces; legacy entry points remain functional.
- [ ] All baseline capabilities preserved; normal event creation needs no raw JSON or ISO timestamps.
- [ ] Actual frozen course geometry is correctly distinguished from catalog geometry.
- [ ] Ended events are distinguished from settled events.
- [ ] Live mutations have explicit account/field/action scope, authorization, confirmation and audit feedback.
- [ ] Local Sandbox does not mutate production accounts.
- [ ] Light/dark, desktop/mobile, keyboard, reduced-motion and request-state verification complete.
- [ ] Repository-required checks pass; any pre-existing failures are documented and assessed.
- [ ] Rollout and rollback instructions are documented; no production data migration is assumed by this plan.

## 5. Optional follow-up PRs (not core scope)

- **PR 16 — Audit history:** Restricted paginated read API and searchable audit history, only after verifying the existing audit schema, retention and access policy.
- **PR 17 — Performance improvements:** Profile actual catalog, roster and overview bottlenecks; implement only evidence-backed improvements.

## 6. Source-review references

- [Fitness Battle repository](https://github.com/jerryliu3/fitness-battle) — implementation target.
- [Consumer app layout](https://github.com/jerryliu3/fitness-battle/blob/main/apps/web/src/app/app/layout.tsx) — shell separation.
- [Course workspace](https://github.com/jerryliu3/fitness-battle/blob/main/apps/web/src/features/you/admin-routes-workspace.tsx) — existing course workflows.
- [Scenario controls regression tests](https://github.com/jerryliu3/fitness-battle/blob/main/apps/web/src/features/you/admin-scenario-controls.test.ts) — preview and confirmation safeguards.
- [Route preview](https://github.com/jerryliu3/fitness-battle/blob/main/apps/web/src/components/routes/route-static-preview.tsx) — reusable geographic rendering.
- [Admin access](https://github.com/jerryliu3/fitness-battle/blob/main/apps/web/src/lib/auth/admin-access.ts) — authorization semantics.
- [Brand gold](https://github.com/jerryliu3/fitness-battle/blob/main/packages/shared/src/brand-gold.json) — visual identity.
- [Tandem](https://github.com/jerryliu3/tandem) — sidebar, top bar, cards, inputs, overlays, Setup and Home composition.
- [Goalmaxxing](https://github.com/jerryliu3/goalmaxxing) — searchable admin roster patterns.
- [Coaching](https://github.com/jerryliu3/Coaching) — dedicated workspace layout patterns.

## 7. Execution tracker

| PR | Scope | Status |
|---|---|---|
| 01 | Baseline and regression safety | In review — see [baseline and verification](admin-baseline.md) |
| 02 | Dedicated shell | Implemented on stacked branch `admin/02-shell`; CI and visual review pending |
| 03 | Shared primitives | Implemented on stacked branch `admin/03-primitives`; CI and visual review pending |
| 04 | Course library | Implemented on stacked branch `admin/04-course-library`; CI and visual review pending |
| 05 | Course editor and QA | Implemented on stacked branch `admin/05-course-editor`; CI and visual review pending |
| 06 | Waves and frozen geometry | Implemented on stacked branch `admin/06-waves`; CI and visual review pending |
| 07 | Fields and participants | Planned |
| 08 | Event catalog and lifecycle | Planned |
| 09 | Structured event rules | Planned |
| 10 | Scheduling and publishing | Planned |
| 11 | Athlete directory | Planned |
| 12 | Athlete actions | Planned |
| 13 | Sandbox | Planned |
| 14 | Overview and navigation | Planned |
| 15 | Integration and polish | Planned |

Update this tracker after each merge with the PR link, verification results and any agreed scope adjustments. Begin with PR 01; do not begin the next implementation step until its dependency is merged or the sequencing is explicitly revised.

## 8. Assumptions and open verification

This plan is derived from the preceding source-level design review, not a fresh checkout or authenticated browser test. The exact current route tree, preset/action counts, endpoint payloads, repository scripts and test environment must be verified in PR 01. Proposed component names, branch names, breakpoints and the 15-PR partition are implementation decisions for review, not existing repository conventions. API additions are conditional on verified gaps. If a step proves too large for a safe review, amend the plan and split it explicitly rather than expanding the PR silently.
