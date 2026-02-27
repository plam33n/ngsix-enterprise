---
phase: 04-detection-correlation-engine
plan: "01"
subsystem: api
tags: [rules, detection, opensearch, vitest]
requires:
  - phase: 03-search-investigation-experience
    provides: tenant-safe service route patterns and deterministic error handling
provides:
  - Immutable rule and rule-pack version storage with CAS active pointers
  - Draft-first rule and rule-pack APIs with explicit activate/deactivate boundaries
  - Activation validation and dry-run gates with deterministic failure codes
affects: [phase-04-correlator-runtime, detection-content-management, alerting]
tech-stack:
  added: []
  patterns:
    - Immutable version records with metadata-enriched transitions
    - Compare-and-set pointer updates for active version selection
    - Preflight syntax plus dry-run gating before activation mutation
key-files:
  created:
    - services/rule-service/src/rules/rule-version-store.ts
    - services/rule-service/src/rules/rule-validation.ts
    - services/rule-service/src/routes/rule-packs.ts
    - services/rule-service/tests/rule-pack-versioning.spec.ts
    - services/rule-service/tests/rule-lifecycle.spec.ts
    - infra/opensearch/detection-rules-template.json
  modified:
    - services/rule-service/src/routes/rules.ts
key-decisions:
  - "Route activation path validates syntax and dry-run coverage before any active pointer mutation."
  - "Rule and pack active selection uses seqNo/primaryTerm compare-and-set tokens for concurrency safety."
patterns-established:
  - "Draft-first lifecycle: create/edit produce immutable draft versions and never auto-activate."
  - "Deterministic error contracts: blocked writes and activation failures return stable machine-readable codes."
requirements-completed: [DET-01, DET-04]
duration: 4 min
completed: 2026-02-27
---

# Phase 04 Plan 01: Rule lifecycle and versioned rule-pack control plane with activation gates Summary

**Draft-first rule and pack lifecycle now uses immutable version history, CAS active pointers, and activation preflight validation plus dry-run gating.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-27T00:42:43Z
- **Completed:** 2026-02-27T00:46:21Z
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments
- Added immutable rule and rule-pack version stores with metadata-rich transition history and concurrency-safe active pointers.
- Implemented explicit draft/create/edit/activate/deactivate route contracts for rules and rule packs with deterministic failure responses.
- Enforced syntax validation and bounded dry-run activation gates so failed preflight checks never mutate active state.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add immutable rule and rule-pack version store contracts** - `f99fb31` (feat)
2. **Task 2: Implement draft-first rule lifecycle with explicit activate/deactivate APIs** - `bc83edb` (feat)
3. **Task 3: Enforce activation validation plus minimum dry-run gate** - `25fe82b` (feat)

## Files Created/Modified
- `services/rule-service/src/rules/rule-version-store.ts` - Immutable rule/pack draft history and active pointer CAS operations.
- `services/rule-service/src/routes/rules.ts` - Draft-first rule lifecycle APIs with deterministic activation/deactivation error contracts.
- `services/rule-service/src/routes/rule-packs.ts` - Rule-pack draft/version activation/deactivation route contract.
- `services/rule-service/src/rules/rule-validation.ts` - Rule syntax validation and bounded dry-run evaluation gate.
- `services/rule-service/tests/rule-pack-versioning.spec.ts` - Version immutability and pointer conflict regression coverage.
- `services/rule-service/tests/rule-lifecycle.spec.ts` - Rule lifecycle, blocked write, and activation preflight regression coverage.
- `infra/opensearch/detection-rules-template.json` - Detection rule template with deterministic version and active pointer metadata fields.

## Decisions Made
- Activation returns `RULE_VALIDATION_FAILED` or `RULE_DRY_RUN_FAILED` before activation attempts to keep active state deterministic and safe.
- Route dependencies default to in-memory version storage but accept injected stores/events so correlator integration can wire runtime services later without API churn.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Plan 04-01 outputs are complete and validated; correlator runtime planning can now consume explicit active version selection contracts.
No blockers identified for progressing to Plan 04-02.

---
*Phase: 04-detection-correlation-engine*
*Completed: 2026-02-27*

## Self-Check: PASSED

