---
phase: 10-search-productization-e2e-real-ui-real-api-opensearch
plan: "01"
subsystem: api
tags: [search, opensearch, tenancy, contract, vitest]
requires:
  - phase: 09-product-runtime-hardening
    provides: runtime route hardening baseline and anti-mock guard pattern
provides:
  - OpenSearch-only runtime search execution envelope with deterministic schema-versioned success/error contracts
  - deterministic tenant-denial behavior for context failures and payload override attempts
  - backend regression suites for runtime path, contract stability, and tenant safety
affects: [phase-10-plan-02, phase-10-plan-03, web-search-client]
tech-stack:
  added: []
  patterns: [schema-versioned search envelope, compile-validate-scope-execute pipeline]
key-files:
  created:
    - services/query-api/src/search/runtime-contract.ts
    - services/query-api/tests/search-runtime-path.spec.ts
    - services/query-api/tests/search-contract.spec.ts
    - services/query-api/tests/search-tenant-guards.spec.ts
  modified:
    - services/query-api/src/routes/search.ts
    - services/query-api/src/search/query-compiler.ts
    - services/query-api/tests/runtime-anti-mock.spec.ts
    - services/query-api/tests/search-query-routing.spec.ts
    - services/query-api/tests/search-tenant-scope.spec.ts
key-decisions:
  - "Search route now emits one fixed schema-versioned envelope format (`search.v1`) for both success and failure paths."
  - "All tenant-context and tenant-override failures map to deterministic `TENANT_ACCESS_DENIED` envelopes."
patterns-established:
  - "Runtime path is fail-closed: malformed backend payloads and missing runtime index patterns return `SEARCH_BACKEND_UNAVAILABLE`."
  - "Default search ordering is locked to `@timestamp desc`, tie-break `event.id asc`."
requirements-completed: [SRCH-01, SRCH-03]
duration: 1 min
completed: 2026-02-27
---

# Phase 10 Plan 01: Backend search runtime productization Summary

**Search backend now executes through deterministic OpenSearch-only runtime paths with fixed tenant-safe contracts and fail-closed error envelopes.**

## Performance

- **Duration:** 1 min
- **Started:** 2026-02-27T16:54:48+01:00
- **Completed:** 2026-02-27T16:55:40+01:00
- **Tasks:** 3
- **Files modified:** 9

## Accomplishments
- Replaced route output with a schema-versioned runtime envelope (`ok`, `trace_id`, `tenant_id`, `schema_version`, `page`, `sort`, `items`).
- Enforced runtime fail-closed behavior for backend malformation, missing index patterns, query syntax faults, and timeout paths.
- Added dedicated tests for runtime path hardening, deterministic contract behavior, and tenant override/cross-tenant regression safety.

## Task Commits

Each task was committed atomically:

1. **Task 1: Remove fallback seams and enforce OpenSearch-only runtime query path** - `8302c79` (feat)
2. **Task 2: Lock deterministic search response and error envelopes** - `8fb4022` (test)
3. **Task 3: Preserve strict tenant enforcement and reject tenant override injection** - `71452f5` (test)

## Files Created/Modified
- `services/query-api/src/routes/search.ts` - Implements deterministic runtime envelope mapping and robust search execution/error handling.
- `services/query-api/src/search/runtime-contract.ts` - Centralizes envelope/error contracts and runtime payload normalization.
- `services/query-api/src/search/query-compiler.ts` - Adds query validation and locked default sort behavior.
- `services/query-api/tests/search-runtime-path.spec.ts` - Verifies OpenSearch-only execution and fail-closed malformed backend behavior.
- `services/query-api/tests/search-contract.spec.ts` - Verifies fixed contract fields and deterministic error code mapping.
- `services/query-api/tests/search-tenant-guards.spec.ts` - Verifies tenant override rejection and cross-tenant payload hard-fail behavior.

## Decisions Made
- Unified all runtime search failures into deterministic code-mapped envelopes to keep web/client rendering stable.
- Treated missing tenant context as an authorization failure envelope (`TENANT_ACCESS_DENIED`) for deterministic denial semantics.
- Migrated range filtering to `@timestamp` to align with productized search field expectations.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Legacy anti-mock guard path to case-service route was incorrect**
- **Found during:** Task 1
- **Issue:** Runtime anti-mock test referenced a non-existent relative path (`case-service/src/routes/cases.ts` from wrong directory depth).
- **Fix:** Corrected path to `../../case-service/src/routes/cases.ts`.
- **Files modified:** `services/query-api/tests/runtime-anti-mock.spec.ts`
- **Verification:** `npm exec --yes --package vitest -- vitest run services/query-api/tests/runtime-anti-mock.spec.ts`
- **Committed in:** `8302c79`

**2. [Rule 3 - Blocking] Planned verification command style (`pnpm test -- ...`) is not runnable in this repo shape**
- **Found during:** Tasks 1-3 verification
- **Issue:** Repository has no root `package.json`/pnpm importer command path for `pnpm test -- ...`.
- **Fix:** Executed equivalent deterministic vitest commands via `npm exec --yes --package vitest -- vitest run ...`.
- **Files modified:** None (execution-path deviation only)
- **Verification:** All plan-target suites passed with npm exec vitest.
- **Committed in:** N/A (workflow execution choice)

---

**Total deviations:** 2 auto-fixed (2 blocking)
**Impact on plan:** No scope creep; all deviations were required to execute and verify the planned runtime hardening safely in this repository layout.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Backend search contract and tenant guards are stable for web productization wiring.
- Deterministic backend error code map is now available for UI error-state mapping in Plan 02.

## Self-Check: PASSED
- FOUND: `services/query-api/tests/search-runtime-path.spec.ts`
- FOUND: commit grep `git log --oneline --all --grep="10-01"` -> `8302c79`, `8fb4022`, `71452f5`

