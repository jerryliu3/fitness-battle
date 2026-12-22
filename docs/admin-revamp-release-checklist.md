# Admin revamp release checklist

The default admin URL is /app/admin. Use Routes for course catalog, geometry and QA; Waves for stored assignments and field-wide operations; Special events for editions, rules, scheduling and recurring templates; Athletes for account lookup and account-specific operations; Sandbox for in-memory simulation. The legacy lab remains at /app/admin/legacy until parity is verified.

## Capability reconciliation (source inventory, not acceptance evidence)

| Capability | Destination | Remaining verification |
| --- | --- | --- |
| Catalog, GPX, geometry QA, onboarding assignment | Routes | Import, revision conflict, preview and activation |
| Frozen geometry, upcoming override, refresh | Waves | Stored snapshots and past-wave rejection |
| Field roster, close and restart | Waves | Target lock, eligibility, audit and conflict |
| Editions, templates, scheduler, finalize, settle | Special events | All presets, DST, publishing and recurrence |
| Directory, direct UUID, account results | Athletes | Pagination, auth, target switching |
| Nine scenario operations and two settlements | Athletes | Confirmation, revision, receipts and opponent scope |
| Local activity, clock, round close, recap, reset | Sandbox | Network isolation and parity with legacy |
| Current/next/attention summaries | Overview | Missing sources, bounded counts and deep links |

## Release gates — not yet signed off

- [ ] CI green on final stack and each mergeable dependency; reconcile latest main.
- [ ] Run pnpm typecheck, pnpm lint:ui, pnpm test from repository root.
- [ ] Authenticated synthetic-fixture browser walkthrough at 1440, 1024, 768, 390 CSS pixels, light and dark.
- [ ] Keyboard focus, dialog dismissal and restoration, reduced motion, contrast and touch targets.
- [ ] Loading, empty, error, conflict, back navigation, unsaved changes and refresh.
- [ ] Verify no production writes from Sandbox and no consumer hydration outside legacy.
- [ ] Verify authorization and demo rejection, transaction receipts and stale revision handling.
- [ ] Consumer web and Expo regression coverage; capture screenshots without personal data.
- [ ] Confirm exact route QA deep links, named opponent lookup, and full athlete-facing registration preview or explicitly accept limitations.
- [ ] Remove legacy controls only after parity and rollback review.

## Verification record

PR14 CI run 51195606336, job 158125432811, failed six tests: two shell expectations, four wave component tests accessing window, and legacy page test (seven named failures in logs; count by individual test names). PR15 updates affected expectations and browser guard; fresh CI required. Local checkout blocked by github.com DNS resolution in execution environment. No authenticated browser or production operations performed.

Rollback: revert PR15 independently; retain legacy fallback. Do not merge or deploy based solely on draft PR count.
