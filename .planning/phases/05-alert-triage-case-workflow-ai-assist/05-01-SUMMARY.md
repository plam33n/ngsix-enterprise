---
phase: 05-alert-triage-case-workflow-ai-assist
plan: "01"
subsystem: case-workflow
tags: [postgres, case-service, workflow, timeline, escalation, vitest]
requires:
  - phase: 04-detection-correlation-engine
    provides: deterministic alert evidence contracts and tenant-scoped alert context for case conversion
provides:
  - deterministic case status transition guards with stable error codes
  - append-only timeline contracts for assignment, status, note, and escalation events
  - transactional case-head plus timeline mutation behavior with optimistic concurrency
affects: [05-02-alert-queue, 05-03-case-routes-ui, 05-04-ai-assist]
tech-stack:
  added: []
  patterns: [mutable-case-head-plus-append-only-timeline, optimistic-concurrency-versioning]
key-files:
  created:
    - infra/postgres/migrations/0004_case_workflow.sql
    - services/case-service/src/domain/case.ts
    - services/case-service/src/store/case-store.ts
    - services/case-service/src/store/case-timeline-store.ts
    - services/case-service/tests/case-domain.spec.ts
  modified:
    - services/case-service/tests/case-store.spec.ts
key-decisions:
  - "Case statuses are enforced by a fixed domain transition graph and stable CASE_STATUS_TRANSITION_INVALID error semantics."
  - "Case writes use optimistic concurrency on head.version and always append immutable timeline events."
  - "Escalation requires reason, targetSeverity, destination.owner, and destination.tier in both schema and domain validation."
patterns-established:
  - "Pattern 1: Validate domain transitions before persistence mutation."
  - "Pattern 2: Represent investigation actions as append-only timeline events with monotonically increasing sequence_no."
requirements-completed: [CASE-02, CASE-03, CASE-04]
duration: 3 min
completed: 2026-02-27
---

# Phase 5 Plan 01: Case Workflow Foundation Summary

**Deterministic case workflow foundation with fixed status guards, immutable timeline event contracts, and atomic case-head mutation behavior.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-27T09:15:31+01:00
- **Completed:** 2026-02-27T09:18:06+01:00
- **Tasks:** 3
- **Files modified:** 6

## Accomplishments
- Added Postgres migration for `cases` and `case_timeline_events` with fixed workflow statuses, versioning, and append-only timeline enforcement.
- Implemented case domain transition and escalation invariant guards with stable error codes for route-layer mapping.
- Implemented case-store and timeline-store contracts that enforce optimistic concurrency and one-event-per-mutation timeline writes.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add case workflow schema with immutable timeline and escalation payload constraints** - `0936c03` (feat)
2. **Task 2: Implement case domain transition graph and escalation invariants** - `e6eb57c` (feat)
3. **Task 3: Build transactional case head and append-only timeline store contracts** - `c299226` (feat)

## Files Created/Modified
- `infra/postgres/migrations/0004_case_workflow.sql` - Case head/timeline schema and append-only constraints.
- `services/case-service/src/domain/case.ts` - Status transition graph and escalation payload validation.
- `services/case-service/src/store/case-store.ts` - Optimistic-concurrency case store with mutation+timeline contracts.
- `services/case-service/src/store/case-timeline-store.ts` - Append-only timeline event persistence interface and in-memory implementation.
- `services/case-service/tests/case-domain.spec.ts` - Domain transition/escalation regression tests.
- `services/case-service/tests/case-store.spec.ts` - Schema assertions, atomic write behavior, timeline event shape coverage.

## Decisions Made
- Enforced status transitions through a domain-level adjacency map to keep route/store behavior deterministic.
- Required escalation payload fields in both domain and migration constraints to prevent malformed escalation records.
- Modeled all investigation mutations as immutable timeline events with `sequenceNo` ordering for downstream audit and AI evidence consumers.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Case workflow core invariants are in place and regression-covered.
Ready for `05-02-PLAN.md` alert queue prioritization and claim/status mutation wiring.

---
*Phase: 05-alert-triage-case-workflow-ai-assist*
*Completed: 2026-02-27*

## Self-Check: PASSED

