---
phase: 04-detection-correlation-engine
plan: "02"
subsystem: api
tags: [correlator, event-time, watermark, opensearch, vitest]
requires:
  - phase: 04-detection-correlation-engine
    provides: rule lifecycle and active version pointer contracts
provides:
  - Event-time runtime evaluation with global watermark gating and deterministic late-event disposition
  - Sequence and threshold pattern evaluators stable under out-of-order arrival
  - Correlation runner metadata contract with strict OpenSearch mappings for run observability
affects: [phase-04-dedupe-suppression, phase-04-alert-explainability, alerting-runtime]
tech-stack:
  added: []
  patterns:
    - Deterministic event-time ordering with ingest-order tie-breaks
    - Explicit accepted-late and dropped-late accounting per correlation run
    - Active rule version loading before runtime evaluation
key-files:
  created:
    - services/correlator/src/runtime/watermark-policy.ts
    - services/correlator/src/runtime/patterns.ts
    - services/correlator/src/runtime/correlation-runner.ts
    - services/correlator/tests/late-event-watermark.spec.ts
    - infra/opensearch/correlation-runs-template.json
  modified:
    - services/correlator/src/runtime/event-time-engine.ts
    - services/correlator/tests/event-time-correlation.spec.ts
key-decisions:
  - "Runner extracts correlation patterns from active rule version definitions and rejects unsupported pattern types."
  - "Run identity is deterministic from rule/version/evaluation inputs so repeated executions are auditable."
patterns-established:
  - "Watermark contract: beyond-watermark events are excluded and recorded with explicit reason metadata."
  - "v1 matcher contract: only ordered sequence and threshold evaluators are supported."
requirements-completed: [DET-02]
duration: 5 min
completed: 2026-02-27
---

# Phase 04 Plan 02: Event-time correlator runtime with global watermark and late-event handling Summary

**Correlator runtime now evaluates by event time with deterministic watermark semantics, stable sequence/threshold matching, and persisted run-level late-event telemetry.**

## Performance

- **Duration:** 5 min
- **Started:** 2026-02-27T00:50:00Z
- **Completed:** 2026-02-27T00:54:48Z
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments
- Implemented global watermark policy and event-time ordering primitives with explicit accepted-late and dropped-late branches.
- Added deterministic v1 correlation pattern evaluators for ordered sequence and count threshold semantics.
- Added a correlation runner that loads active rule versions and writes per-run metadata including watermark, late counters, and drop reasons.

## Task Commits

Each task was committed atomically:

1. **Task 1: Build event-time engine and global watermark policy contracts** - `ba0da2e` (feat)
2. **Task 2: Implement sequence and threshold correlation pattern evaluators** - `310a061` (feat)
3. **Task 3: Add correlation runner and run-metadata persistence** - `e2313e2` (feat)

## Files Created/Modified
- `services/correlator/src/runtime/watermark-policy.ts` - Global watermark evaluator with deterministic late-drop reason output.
- `services/correlator/src/runtime/event-time-engine.ts` - Event-time ordering pipeline and combined correlation entrypoint.
- `services/correlator/src/runtime/patterns.ts` - Deterministic sequence and threshold match evaluators.
- `services/correlator/src/runtime/correlation-runner.ts` - Active-version-driven execution and run metadata writing contract.
- `services/correlator/tests/late-event-watermark.spec.ts` - Watermark boundary and late/discard regression coverage.
- `services/correlator/tests/event-time-correlation.spec.ts` - Sequence/threshold/out-of-order + runner metadata tests.
- `infra/opensearch/correlation-runs-template.json` - Strict mapping for run identity, watermark, and late-event counters.

## Decisions Made
- Kept watermark handling global and deterministic at runtime boundaries (no per-rule lateness overrides in this phase).
- Runner persists dropped-late reason codes as part of run metadata so DET-02 behavior is auditable without replay.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Correlator runtime baseline files were missing**
- **Found during:** Task 1 (Build event-time engine and global watermark policy contracts)
- **Issue:** All target correlator runtime and test paths in the plan did not exist yet, which blocked implementation and verification.
- **Fix:** Created correlator runtime module/test structure and implemented the required event-time primitives in those new paths.
- **Files modified:** services/correlator/src/runtime/event-time-engine.ts, services/correlator/src/runtime/watermark-policy.ts, services/correlator/tests/late-event-watermark.spec.ts
- **Verification:** `npm exec --yes --package vitest -- vitest run services/correlator/tests/late-event-watermark.spec.ts`
- **Committed in:** ba0da2e

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Blocking fix was required to execute planned work and did not change DET-02 scope.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

DET-02 runtime semantics are implemented and test-covered with deterministic late-event accounting and run metadata output.
No blockers identified for Plan 04-03 dedupe/suppression state integration.

---
*Phase: 04-detection-correlation-engine*
*Completed: 2026-02-27*

## Self-Check: PASSED
