---
phase: 10-search-productization-e2e-real-ui-real-api-opensearch
plan: "03"
subsystem: testing
tags: [fixtures, integration, e2e, pagination, search-contract, vitest]
requires:
  - phase: 10-01
    provides: deterministic backend search contracts and tenant guard behavior
  - phase: 10-02
    provides: explicit web search state model and deterministic UI error mapping
provides:
  - deterministic fixture dataset and expected-result manifests for search acceptance
  - integration contract checks for required field envelopes and deterministic error classes
  - e2e checks for query correctness and pagination non-overlap assertions
affects: [phase-10-verification, release-signoff, runtime-acceptance]
tech-stack:
  added: []
  patterns: [fixture-backed deterministic acceptance, pagination non-overlap assertions, contract-first integration checks]
key-files:
  created:
    - infra/fixtures/search/deterministic-search-fixtures.json
    - infra/fixtures/search/expected-search-results.json
    - infra/scripts/search-fixture-bootstrap.ps1
    - tests/integration/search/fixture-runtime.ts
    - tests/integration/search/search-fixtures-deterministic.spec.ts
    - tests/integration/search/search-integration-contract.spec.ts
    - tests/e2e/search/search-e2e-deterministic.spec.ts
  modified: []
key-decisions:
  - "Fixture expectations explicitly encode page-1/page-2 IDs to fail-closed on pagination overlap regressions."
  - "Integration contract checks validate deterministic error-code mapping and required field presence/nullability."
  - "E2E suite combines fixture-backed route checks with web-store error UX assertions."
patterns-established:
  - "Fixture runtime helper acts as deterministic pseudo-backend for both integration and e2e tests."
  - "Acceptance checks reference immutable fixture IDs rather than derived counts only."
requirements-completed: [SRCH-01, SRCH-03]
duration: 1 min
completed: 2026-02-27
---

# Phase 10 Plan 03: Deterministic search acceptance and contract validation Summary

**Search acceptance is now fixture-backed and deterministic, with integration and e2e checks proving query correctness, strict envelopes, and pagination non-overlap.**

## Performance

- **Duration:** 1 min
- **Started:** 2026-02-27T17:04:50+01:00
- **Completed:** 2026-02-27T17:05:37+01:00
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments
- Seeded deterministic fixture dataset/manifest pair and bootstrap script for repeatable acceptance runs.
- Added integration contract assertions for success envelope stability and deterministic runtime error code mappings.
- Added e2e deterministic checks for fixture-backed query correctness, page non-overlap, and UI timeout/tenant-denial behavior.

## Task Commits

Each task was committed atomically:

1. **Task 1: Seed deterministic fixture dataset and expected search assertions** - `8340942` (feat)
2. **Task 2: Add integration checks for contract stability and deterministic errors** - `bc77333` (test)
3. **Task 3: Add E2E checks for pagination non-overlap and query correctness** - `94ec2b7` (test)

## Files Created/Modified
- `infra/fixtures/search/deterministic-search-fixtures.json` - Deterministic seeded events across tenant-alpha and tenant-bravo.
- `infra/fixtures/search/expected-search-results.json` - Query expectation manifests with ordered/page-bounded event IDs.
- `infra/scripts/search-fixture-bootstrap.ps1` - Fixture bootstrap metadata manifest generator.
- `tests/integration/search/fixture-runtime.ts` - Fixture-backed deterministic query evaluator used by integration/e2e suites.
- `tests/integration/search/search-fixtures-deterministic.spec.ts` - Fixture integrity and script contract checks.
- `tests/integration/search/search-integration-contract.spec.ts` - Contract and deterministic-error integration checks.
- `tests/e2e/search/search-e2e-deterministic.spec.ts` - End-to-end deterministic query correctness and page overlap protection.

## Decisions Made
- Kept fixture dataset versioned (`search-fixtures-v1`) and expectation-manifest coupled to enforce stable acceptance baselines.
- Used direct route invocation for non-overlap checks with fixed page windows (`from/size`) to keep pagination assertions deterministic.
- Included timeout and tenant-denial UX checks in e2e scope to ensure API/UI contract integrity remains synchronized.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Fixture runtime evaluator initially dropped bool arrays when parsing compiled query**
- **Found during:** Task 3 e2e acceptance verification
- **Issue:** Query parser coerced `must`/`filter` arrays to object records, causing unfiltered result sets and broken expected page windows.
- **Fix:** Corrected parser extraction to read bool arrays directly before applying query/range filters.
- **Files modified:** `tests/integration/search/fixture-runtime.ts`
- **Verification:** `npm exec --yes --package vitest -- vitest run tests/integration/search/search-fixtures-deterministic.spec.ts tests/integration/search/search-integration-contract.spec.ts tests/e2e/search/search-e2e-deterministic.spec.ts`
- **Committed in:** `8340942` (task foundation), validated through `94ec2b7`

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** No scope creep; fix was required to keep deterministic acceptance assertions truthful and fail-closed.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Phase-level verification can now rely on fixture-backed deterministic evidence for SRCH-01/SRCH-03 must-haves.
- No blockers for phase verification and roadmap completion update.

## Self-Check: PASSED
- FOUND: `tests/e2e/search/search-e2e-deterministic.spec.ts`
- FOUND: commit grep `git log --oneline --all --grep="10-03"` -> `8340942`, `bc77333`, `94ec2b7`

