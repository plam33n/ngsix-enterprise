---
phase: 02-ingestion-normalization-foundation
plan: "05"
subsystem: ingest
tags: [source-quality, normalization, operator-routes, regression-tests, vitest]
requires:
  - phase: 02-ingestion-normalization-foundation
    provides: strict normalization and source-quality monitor baseline from 02-02, plus ingest and replay integration harnesses from 02-04
provides:
  - runtime source-quality outcome recording across normalized/retry/dlq paths
  - operator source-quality route exposing source snapshot and auto-pause alert context
  - cross-service regression proving degraded runtime outcomes surface as operator-visible alerts
affects: [phase-03-search-investigation, ingest-operations, detection-safety]
tech-stack:
  added: []
  patterns:
    - runtime quality telemetry emitted at terminal normalization branches
    - operator read-model routes over monitor-backed source quality state
    - integration assertions for alert threshold and failure-mix observability
key-files:
  created:
    - services/ingest-ops-api/src/routes/source-quality.ts
  modified:
    - services/ingest-normalizer/src/normalizer.ts
    - services/ingest-normalizer/src/source-quality-monitor.ts
    - services/ingest-normalizer/tests/strict-normalization.spec.ts
    - services/ingest-ops-api/tests/source-quality-routes.spec.ts
    - services/ingest-gateway/tests/ingestion-foundation-integration.spec.ts
key-decisions:
  - Normalizer records source-quality outcomes at each terminal branch so quality telemetry follows production runtime behavior rather than test-only monitor writes.
  - SourceQualityMonitor persists the most recent auto-pause alert per source key so operator APIs can expose deterministic threshold/failure-mix context.
  - Cross-service regression validates operator alert observability through ingest route plus normalizer wiring instead of direct monitor internals.
patterns-established:
  - "Normalization branch telemetry: normalized/retry/dlq branches all emit source-quality outcomes keyed by tenant/source/sourceId and event timestamp."
  - "Operator source-quality contract: missing sources map to deterministic 404 payloads; existing sources return snapshot plus latest alert context."
requirements-completed: [ING-01, ING-02, ING-03, ING-04, ING-05]
duration: 4 min
completed: 2026-02-26
---

# Phase 2 Plan 05: Source-Quality Runtime Wiring and Operator Alert Visibility Summary

**Runtime normalization now emits source-quality outcomes for every terminal path, and operators can retrieve auto-pause alert context (threshold, observed success rate, failed count, and failure mix) from route contracts.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-26T23:07:33Z
- **Completed:** 2026-02-26T23:12:10Z
- **Tasks:** 3
- **Files modified:** 6

## Accomplishments
- Wired `normalizeEnvelope` so success/retry/dlq outcomes feed `SourceQualityMonitor.recordOutcome` with tenant/source/sourceId identity and envelope timestamp.
- Added operator `source-quality` routes that expose source snapshots and the latest auto-pause alert, with deterministic not-found error contracts.
- Added regression coverage proving degraded ingest->normalize outcomes trigger source-level auto-pause that is retrievable through operator route responses.

## Task Commits

Each task was committed atomically:

1. **Task 1: Wire normalization runtime outcomes into SourceQualityMonitor** - `0e963b6` (feat)
2. **Task 2: Expose source-quality alerts on operator API path** - `b81b945` (feat)
3. **Task 3: Add cross-service regression proving gap closure truth** - `3ef1f97` (test)

## Files Created/Modified
- `services/ingest-normalizer/src/normalizer.ts` - Emits source-quality monitor outcomes across normalized, retry, and dlq branches.
- `services/ingest-normalizer/src/source-quality-monitor.ts` - Persists latest auto-pause alert and exposes `getLatestAlert` for operator read paths.
- `services/ingest-normalizer/tests/strict-normalization.spec.ts` - Verifies monitor recording on success and failure normalization outcomes.
- `services/ingest-ops-api/src/routes/source-quality.ts` - Adds operator source-quality read route with deterministic 404 mapping.
- `services/ingest-ops-api/tests/source-quality-routes.spec.ts` - Validates route retrieval of snapshot and alert payload from runtime-emitted outcomes.
- `services/ingest-gateway/tests/ingestion-foundation-integration.spec.ts` - Adds cross-service degraded-quality regression asserting operator-visible auto-pause context.

## Decisions Made
- Normalization outcomes now drive quality telemetry at runtime, ensuring auto-pause and alert state are based on production execution paths.
- Operator quality observability is delivered via a route-layer contract over monitor state instead of exposing monitor internals directly.
- Alert payload shape includes threshold, observed success rate, failed count, window, and failure mix to support operator triage.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- `gsd-tools` state helpers could not fully parse this repository's existing `STATE.md` template for `advance-plan`, `update-progress`, and `record-session`; state fields were updated directly in `STATE.md` and roadmap progress was updated manually for plan count alignment.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Phase 2 verification gap for quality-degradation alert wiring is closed with runtime integration and route-level observability assertions.
- The ingest normalization foundation now has regression guards for source auto-pause alert visibility and can safely support downstream search and detection phases.

## Self-Check: PASSED
- FOUND: .planning/phases/02-ingestion-normalization-foundation/02-05-SUMMARY.md
- FOUND: 0e963b6
- FOUND: b81b945
- FOUND: 3ef1f97

---
*Phase: 02-ingestion-normalization-foundation*
*Completed: 2026-02-26*
