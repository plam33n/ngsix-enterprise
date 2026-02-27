---
phase: 04-detection-correlation-engine
plan: "04"
subsystem: api
tags: [alerts, explainability, evidence, deep-link, query-api, web]
requires:
  - phase: 04-detection-correlation-engine
    provides: deterministic dedupe/suppression alert records with correlation metadata
provides:
  - Alert list/detail contracts with explainability metadata and evidence payloads
  - Tenant-scoped evidence deep links and compact/expanded evidence mapping helpers
  - Web alert-detail view model with compact-first evidence cards and expand/collapse state
affects: [phase-05-alert-triage, analyst-alert-detail, query-api-alert-contract]
tech-stack:
  added: []
  patterns:
    - Query routes resolve active tenant context first and return deterministic 400/403/404 error contracts
    - Evidence payload defaults to compact cards while preserving deterministic expanded detail shape
key-files:
  created:
    - services/query-api/src/alerts/alert-evidence.ts
    - services/query-api/src/routes/alerts.ts
    - apps/web/src/features/alerts/alert-detail.ts
    - apps/web/tests/alert-detail-explainability.spec.ts
  modified:
    - services/query-api/tests/alerts-route.spec.ts
key-decisions:
  - "Alert detail contracts normalize persisted rule_pack_id into analyst-facing metadata.rule_pack while preserving version/run/evaluated fields."
  - "Evidence deep links are generated per evidence event with tenantId/eventIds/time range query params to keep pivots tenant-scoped."
patterns-established:
  - "Alert detail mapping pattern: persisted alert record -> buildAlertDetailContract -> route/UI view model."
  - "Compact-first evidence UX pattern: collapsed by default with explicit event-id keyed expansion toggles."
requirements-completed: [DET-05]
duration: 3 min
completed: 2026-02-27
---

# Phase 04 Plan 04: Explainable alert detail contracts, evidence deep links, and analyst UI rendering Summary

**Alert detail now ships explainable rule causality and tenant-scoped evidence pivots end-to-end from query API contracts to compact-first web detail rendering.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-27T01:10:23Z
- **Completed:** 2026-02-27T01:14:15Z
- **Tasks:** 3
- **Files modified:** 5

## Accomplishments
- Added query-api explainability/evidence mapping utilities with required alert metadata fields and deterministic deep-link generation.
- Implemented tenant-safe alert list/detail route handlers that map persisted correlation alerts into analyst-facing contracts.
- Added web alert-detail view model state for metadata, sequence explanation, compact evidence cards, and deterministic expand/collapse behavior.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define alert-detail explainability and evidence mapping contracts** - `70c8a76` (feat)
2. **Task 2: Implement query API alert detail/list routes using explainability contract** - `94301f5` (feat)
3. **Task 3: Add web alert-detail view with compact evidence default and expand behavior** - `e3f3135` (feat)

## Files Created/Modified
- `services/query-api/src/alerts/alert-evidence.ts` - Explainability metadata, deep-link generation, and compact/expanded evidence mapping helpers.
- `services/query-api/src/routes/alerts.ts` - Alert list/detail route contracts and tenant-scope/error handling.
- `services/query-api/tests/alerts-route.spec.ts` - Regression coverage for explainability/evidence contracts and route tenant/error behavior.
- `apps/web/src/features/alerts/alert-detail.ts` - Alert detail view model/state module with evidence expansion toggles and deep-link accessors.
- `apps/web/tests/alert-detail-explainability.spec.ts` - Web alert-detail explainability and compact/expand evidence behavior tests.

## Decisions Made
- Used a shared contract-builder (`buildAlertDetailContract`) at route boundaries so API and UI consume one deterministic explainability/evidence shape.
- Kept evidence deep-link generation scoped to `tenantId` and event IDs (plus bounded time range when available) to preserve tenant-safe pivots.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Planned alert route/evidence modules and tests were missing**
- **Found during:** Task 1 and Task 2
- **Issue:** Plan-target files (`alert-evidence.ts`, `alerts.ts`, and related tests) did not exist in repository.
- **Fix:** Created missing modules/tests, then implemented planned contracts and route behavior directly in those targets.
- **Files modified:** services/query-api/src/alerts/alert-evidence.ts, services/query-api/src/routes/alerts.ts, services/query-api/tests/alerts-route.spec.ts
- **Verification:** `npm exec --yes --package vitest -- vitest run services/query-api/tests/alerts-route.spec.ts`
- **Committed in:** 70c8a76, 94301f5

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Required bootstrap only; implementation scope and outcomes stayed aligned with DET-05.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

DET-05 explainability/evidence coverage is complete with API and web regression tests passing.
No blockers identified for Phase 5 alert triage/case workflow planning.

---
*Phase: 04-detection-correlation-engine*
*Completed: 2026-02-27*

## Self-Check: PASSED
