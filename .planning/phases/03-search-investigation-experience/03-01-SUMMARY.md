---
phase: 03-search-investigation-experience
plan: "01"
subsystem: api
tags: [opensearch, query-dsl, tenant-scope, retention-tier, vitest]
requires:
  - phase: 02-ingestion-normalization-foundation
    provides: normalized event mappings and tenant/source attribution contracts
provides:
  - canonical tenant-safe query scoping on normalized event search
  - deterministic search compiler from free query plus quick filters
  - hot/warm/cold retention tier routing metadata in route responses
affects: [phase-03-plan-02, phase-03-plan-03, phase-03-plan-04, dashboards, pivots]
tech-stack:
  added: []
  patterns: [compiler-then-scope query pipeline, boundary-spanning tier alias routing]
key-files:
  created:
    - services/query-api/src/search/query-compiler.ts
    - services/query-api/src/search/tier-router.ts
    - infra/opensearch/normalized-events-ism-policy.json
    - services/query-api/tests/search-query-routing.spec.ts
  modified:
    - services/query-api/src/search/query-scope.ts
    - services/query-api/src/routes/search.ts
    - infra/opensearch/normalized-events-template.json
key-decisions:
  - "Canonical tenant filter injection uses tenantId while still rejecting override payloads across tenant_id and plural variants."
  - "Tier routing resolves index aliases by overlap against 7d/30d/90d windows and returns routing metadata to callers."
patterns-established:
  - "Compile -> tenant-scope -> execute sequence is mandatory in search route handling."
  - "Retention routing uses alias fan-out for boundary-spanning windows to avoid data gaps."
requirements-completed: [SRCH-01, SRCH-03]
duration: 3 min
completed: 2026-02-26
---

# Phase 3 Plan 01: Tenant-safe search compiler, canonical scope alignment, and retention-tier routing foundation Summary

**Tenant-scoped search now compiles deterministic DSL and routes across hot/warm/cold aliases with explicit routing metadata.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-26T23:43:10Z
- **Completed:** 2026-02-26T23:45:52Z
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments
- Aligned canonical tenant filter enforcement to `tenantId` while retaining strict override defense for known tenant key variants.
- Added deterministic query compilation and tier routing contracts with 7/30/90-day lifecycle policy artifacts.
- Integrated compiler and tier routing into search route execution and exposed routing metadata in successful responses.

## Task Commits

Each task was committed atomically:

1. **Task 1: Align canonical tenant field and preserve strict tenant override defense** - `28c2214` (feat)
2. **Task 2: Implement search query compiler and retention-tier router contracts** - `19840d9` (feat)
3. **Task 3: Integrate compiler and tier routing into search route response path** - `a6d59e8` (feat)

## Files Created/Modified
- `services/query-api/src/search/query-scope.ts` - Canonical tenant filter injection with strict override detection.
- `infra/opensearch/normalized-events-template.json` - Added `tenant_id` alias to canonical `tenantId` mapping.
- `services/query-api/src/search/query-compiler.ts` - Deterministic free query + quick-filter compiler into OpenSearch DSL.
- `services/query-api/src/search/tier-router.ts` - Time-range overlap routing across hot/warm/cold aliases.
- `infra/opensearch/normalized-events-ism-policy.json` - 7d/30d/90d retention transitions for normalized events.
- `services/query-api/src/routes/search.ts` - Compiler, tenant scope, and tier routing integrated into execution path.
- `services/query-api/tests/search-query-routing.spec.ts` - Regression tests for scope defense, compiler determinism, and tier boundaries.

## Decisions Made
- Canonicalized server-injected tenant filters to `tenantId` to match normalized-event mappings.
- Preserved and tested payload override rejection across `tenant_id`, `tenantId`, and plural key variants.
- Added routing metadata (`indexPattern`, `tiers`, `requestedRange`) to successful search responses for retention observability.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added missing plan-referenced regression spec file path**
- **Found during:** Task 1
- **Issue:** `services/query-api/tests/search-query-routing.spec.ts` did not exist, blocking plan verification command.
- **Fix:** Created the expected regression suite at the plan-defined location and migrated scope-routing tests into it.
- **Files modified:** `services/query-api/tests/search-query-routing.spec.ts`
- **Verification:** `npm exec --yes --package vitest -- vitest run services/query-api/tests/search-query-routing.spec.ts`
- **Committed in:** `28c2214`

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** No scope creep; deviation restored plan command compatibility and enabled all verifications.

## Issues Encountered
- Plan referenced a test file path that was not present in the repository; resolved inline as a blocking fix.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Query foundation for tenant-safe compiler and retention-tier routing is complete for pivot/state and dashboard plans.
- No blockers identified for subsequent Phase 03 plans.

## Self-Check: PASSED
