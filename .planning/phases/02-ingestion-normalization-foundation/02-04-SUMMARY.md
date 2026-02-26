---
phase: 02-ingestion-normalization-foundation
plan: "04"
subsystem: ingest
tags: [opensearch, integration-tests, ocsf, dlq, replay, vitest]
requires:
  - phase: 02-ingestion-normalization-foundation
    provides: strict normalization gates, DLQ routing contracts, and replay orchestration controls from 02-02 and 02-03
provides:
  - OpenSearch templates for normalized and DLQ event stores aligned to ingest and replay contracts
  - integration tests proving mandatory-source ingest attribution and strict schema DLQ routing
  - integration tests proving replay window limits, pause/resume lifecycle, and recovery counters
affects: [phase-03-search-investigation, ingest-operations, replay-observability]
tech-stack:
  added: []
  patterns:
    - strict OpenSearch mappings for canonical and failure-path ingest documents
    - cross-service integration harnesses using in-memory stores for deterministic replay and DLQ assertions
key-files:
  created:
    - infra/opensearch/normalized-events-template.json
    - infra/opensearch/ingest-dlq-index-template.json
    - services/ingest-gateway/tests/ingestion-foundation-integration.spec.ts
    - services/ingest-ops-api/tests/replay-recovery-integration.spec.ts
  modified: []
key-decisions:
  - Normalized-event and DLQ templates use strict mappings with explicit tenant/source attribution, parser metadata, replay fields, and dedupe fingerprints.
  - Ingestion integration coverage composes ingest route + normalizer to validate source integrity and schema DLQ behavior across all mandatory source types.
  - Replay recovery integration coverage validates 72-hour scope limits, pause/resume lifecycle, and counter visibility with create-only reprocessing semantics.
patterns-established:
  - "Integration-first validation: route contracts execute directly against normalizer/replay services without external infrastructure bootstrapping."
  - "Replay observability contract: read/reprocessed/failed/deduplicated counters are asserted as operator-visible outcomes."
requirements-completed: [ING-01, ING-02, ING-03, ING-04, ING-05]
duration: 3 min
completed: 2026-02-26
---

# Phase 2 Plan 04: OpenSearch Ingest Templates and End-to-End Ingest/DLQ/Replay Integration Verification Summary

**Phase 2 is now closed with strict OpenSearch ingest templates and integration-level proof that ingest attribution, normalization DLQ routing, and replay recovery behaviors work together.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-26T22:48:38Z
- **Completed:** 2026-02-26T22:52:04Z
- **Tasks:** 3
- **Files modified:** 4

## Accomplishments
- Added `normalized-events*` and `ingest-dlq-events*` templates with strict mappings covering tenant/source attribution, canonical OCSF fields, reason taxonomy, replay metadata, and dedupe fingerprints.
- Added ingest-foundation integration tests proving `syslog`, `windows_event`, `cloud_audit`, and `edr` share the same ingest contract without source collisions and preserve attribution through normalization.
- Added replay-recovery integration tests proving max-window enforcement (72h), pause/resume lifecycle visibility, idempotent create-only replay semantics, and read/reprocessed/failed/deduplicated counter progression.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add OpenSearch templates for normalized and DLQ event stores** - `e5651cb` (feat)
2. **Task 2: Add integration test for mandatory source ingest and strict normalization** - `067b897` (test)
3. **Task 3: Add replay recovery integration test with pause/resume and progress counters** - `8d54536` (test)

## Files Created/Modified
- `infra/opensearch/normalized-events-template.json` - Strict template for canonical normalized event storage and replay attribution metadata.
- `infra/opensearch/ingest-dlq-index-template.json` - Strict template for DLQ segmented failure events with reason and replay status mappings.
- `services/ingest-gateway/tests/ingestion-foundation-integration.spec.ts` - Integration harness covering mandatory-source ingest attribution, mixed-source isolation, and schema DLQ routing.
- `services/ingest-ops-api/tests/replay-recovery-integration.spec.ts` - Integration harness covering replay scope limits, pause/resume lifecycle, dedupe behavior, and operator counters.

## Decisions Made
- Kept both OpenSearch templates strict (`dynamic: strict`) to prevent mapping drift across ingest and replay control-plane fields.
- Simulated integration via service-contract composition (ingest route -> normalizer, replay routes -> orchestrator) to validate platform behavior without introducing external infra dependencies.
- Treated replay idempotence as a first-class assertion by requiring `writeMode: "create_only"` in recovery integration checks.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Phase 2 requirements ING-01 through ING-05 are now covered by executed plan artifacts and integration checks.
- Roadmap is ready to transition from Phase 2 to Phase 3 planning/execution.

## Self-Check: PASSED
- FOUND: .planning/phases/02-ingestion-normalization-foundation/02-04-SUMMARY.md
- FOUND: e5651cb
- FOUND: 067b897
- FOUND: 8d54536

---
*Phase: 02-ingestion-normalization-foundation*
*Completed: 2026-02-26*
