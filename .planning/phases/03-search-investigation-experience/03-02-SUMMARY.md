---
phase: 03-search-investigation-experience
plan: "02"
subsystem: api
tags: [pivot, investigation, tenant-scope, vitest, search-state]
requires:
  - phase: 03-search-investigation-experience
    provides: tenant-safe query compiler and retention-tier routing contracts
provides:
  - deterministic pivot resolver for ordered user/host/ip/process/rule/case investigations
  - tenant-safe pivot route preserving time-range and append-only history payloads
  - frontend pivot action/history adapters that preserve investigation context
affects: [phase-03-plan-03, phase-03-plan-04, dashboards, investigation-workflow]
tech-stack:
  added: []
  patterns: [ordered pivot state machine, append-only pivot history, route-enforced tenant scope]
key-files:
  created:
    - services/query-api/src/search/pivot-resolver.ts
    - services/query-api/src/routes/pivots.ts
    - services/query-api/tests/pivot-route.spec.ts
    - apps/web/src/features/search/pivot-history.ts
    - apps/web/src/features/search/pivot-actions.ts
    - apps/web/tests/search-pivot-actions.spec.ts
  modified: []
key-decisions:
  - "Pivot progression is enforced deterministically at both backend route and frontend adapter boundaries."
  - "Case pivot returns explicit linked-case panel metadata or create-case CTA metadata when no case link exists."
patterns-established:
  - "Pivot requests always preserve the active time range across every pivot step."
  - "Pivot history is append-only and validated as ordered investigation lineage."
requirements-completed: [SRCH-02]
duration: 2 min
completed: 2026-02-27
---

# Phase 3 Plan 02: Investigation pivots and history adapters Summary

**Tenant-safe investigation pivots now execute in fixed user->host->ip->process->rule->case order with preserved time range, append-only history, and explicit case-context responses.**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-27T00:52:31+01:00
- **Completed:** 2026-02-27T00:53:39+01:00
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- Implemented deterministic pivot-to-filter resolution and route contracts for ordered pivots with tenant-safe server enforcement.
- Added backend route regression tests covering pivot order, history appends, time-range invariants, and case pivot behavior.
- Implemented frontend pivot action and history adapters that dispatch in fixed order, preserve time range, and handle linked-case/create-case metadata.

## Task Commits

Each task was committed atomically:

1. **Task 1: Implement deterministic backend pivot resolver and route contracts** - `fe1655f` (feat)
2. **Task 2: Build frontend pivot action and history state adapters** - `4f027bf` (feat)

## Files Created/Modified
- `services/query-api/src/search/pivot-resolver.ts` - Ordered pivot state machine and pivot-to-filter resolver.
- `services/query-api/src/routes/pivots.ts` - Tenant-safe pivot route contract and error mapping.
- `services/query-api/tests/pivot-route.spec.ts` - Backend pivot route regression coverage.
- `apps/web/src/features/search/pivot-history.ts` - Append-only client pivot history model with order validation.
- `apps/web/src/features/search/pivot-actions.ts` - Locked quick-action adapter and ordered pivot dispatcher.
- `apps/web/tests/search-pivot-actions.spec.ts` - Frontend pivot action/order/time-range/case metadata tests.

## Decisions Made
- Enforced strict ordered pivot progression (`user -> host -> ip -> process -> rule -> case`) in both backend and frontend to keep investigation flow deterministic.
- Preserved the active time range as an invariant in pivot route responses and frontend adapter state transitions.
- Modeled case pivot responses as explicit `linked-case` vs `create-case` metadata so UI behavior is deterministic.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Plan-target pivot files were absent and had to be created before implementation**
- **Found during:** Task 1 and Task 2
- **Issue:** All plan-designated pivot backend/frontend files did not exist yet, blocking direct modification and task verification.
- **Fix:** Created each required module and test file at the exact plan paths and implemented the specified behavior there.
- **Files modified:** `services/query-api/src/search/pivot-resolver.ts`, `services/query-api/src/routes/pivots.ts`, `services/query-api/tests/pivot-route.spec.ts`, `apps/web/src/features/search/pivot-history.ts`, `apps/web/src/features/search/pivot-actions.ts`, `apps/web/tests/search-pivot-actions.spec.ts`
- **Verification:** `npm exec --yes --package vitest -- vitest run services/query-api/tests/pivot-route.spec.ts apps/web/tests/search-pivot-actions.spec.ts`
- **Committed in:** `fe1655f`, `4f027bf`

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** No scope creep; the deviation established the required plan file surface and enabled all required behavior/tests.

## Issues Encountered
- None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Pivot contracts and frontend adapters are in place for broader search investigation UX and dashboard integration.
- No blockers identified for remaining Phase 03 plans.

---
*Phase: 03-search-investigation-experience*
*Completed: 2026-02-27*

## Self-Check: PASSED
