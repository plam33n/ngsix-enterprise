---
phase: 02-ingestion-normalization-foundation
plan: "03"
subsystem: ingest
tags: [replay, dedupe, ingestion-recovery, ops-api, vitest]
requires:
  - phase: 02-ingestion-normalization-foundation
    provides: source onboarding and source-attributed ingest envelopes used as replay scope boundaries
provides:
  - replay job contracts with strict tenant+source+time scope validation and 72-hour max window enforcement
  - replay orchestrator with 7-day event_id/fingerprint dedupe, 30-minute transient policy gating, and pause/resume controls
  - operator replay route controls for start/pause/resume/status with deterministic error codes and regression coverage
affects: [ingestion-recovery, replay-controls, phase-02-04-integration]
tech-stack:
  added: []
  patterns:
    - bounded replay orchestration with per-job durable counters
    - manual-only parse/schema replay policy with transient-only auto replay gating
    - deterministic route-level replay error mapping for operator workflows
key-files:
  created:
    - services/ingest-replay/src/replay-job.ts
    - services/ingest-replay/src/replay-job-store.ts
    - services/ingest-replay/src/replay-dedupe.ts
    - services/ingest-ops-api/src/routes/replay.ts
    - services/ingest-replay/tests/replay-orchestrator.spec.ts
    - services/ingest-ops-api/tests/replay-routes.spec.ts
  modified:
    - services/ingest-replay/src/replay-orchestrator.ts
key-decisions:
  - Enforced replay scope at creation time with strict ISO timestamp checks and a hard 72-hour maximum window.
  - Treated parse/schema categories as manual-only and transient categories as auto-replayable only within a 30-minute window.
  - Used create-only replay writes plus 7-day event_id/fingerprint dedupe to preserve idempotence during recovery.
patterns-established:
  - "Replay control plane: start/pause/resume/status routes map orchestrator and validation errors to deterministic API codes."
  - "Counter model: read/reprocessed/failed/deduplicated is persisted on every replay job transition."
requirements-completed: [ING-05, ING-04]
duration: 5 min
completed: 2026-02-26
---

# Phase 2 Plan 03: Replay Orchestrator, Dedupe, and Operator Controls Summary

**Replay recovery now runs as a bounded, idempotent control-plane workflow with pause/resume, dedupe, and deterministic operator APIs.**

## Performance

- **Duration:** 5 min
- **Started:** 2026-02-26T22:33:23Z
- **Completed:** 2026-02-26T22:39:21Z
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments
- Added replay job models/stores enforcing tenant+source+time scope requirements and a max 72-hour replay window.
- Implemented replay orchestration with 7-day dedupe, transient vs manual-only policy branching, and global/per-tenant concurrency caps.
- Added replay operator routes and regression tests covering lifecycle controls, concurrency guardrails, policy behavior, and status counters.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define replay job model and scope validation rules** - `7a9d78b` (feat)
2. **Task 2: Implement orchestrator with idempotent dedupe and bounded concurrency** - `dab55ed` (feat)
3. **Task 3: Add replay operator route surface and regression tests** - `fefac35` (feat)

## Files Created/Modified
- `services/ingest-replay/src/replay-job.ts` - replay job scope, status, counter contracts, and 72-hour scope validation.
- `services/ingest-replay/src/replay-job-store.ts` - in-memory replay job persistence with lifecycle transitions and counter mutation APIs.
- `services/ingest-replay/src/replay-dedupe.ts` - event_id/fingerprint 7-day dedupe decisions and replay dedupe store implementation.
- `services/ingest-replay/src/replay-orchestrator.ts` - replay execution engine with pause/resume, policy branching, and concurrency enforcement.
- `services/ingest-ops-api/src/routes/replay.ts` - operator replay routes for start/pause/resume/status and deterministic error mapping.
- `services/ingest-replay/tests/replay-orchestrator.spec.ts` - orchestrator coverage for lifecycle, policy branch behavior, counters, and limits.
- `services/ingest-ops-api/tests/replay-routes.spec.ts` - route coverage for scope/limit errors and replay control-plane behavior.

## Decisions Made
- Applied strict replay validation in job creation to block invalid windows before any orchestration starts.
- Counted manual-only parse/schema and out-of-window transient events as failed (not reprocessed) to preserve policy boundaries.
- Required replay `writeMode: "create_only"` for reprocessor calls so replay writes preserve idempotence guarantees.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Replay control plane and deterministic APIs are in place for operator-driven ingestion recovery flows.
- Phase 02-04 can wire integration-level ingest templates and end-to-end replay validation on top of these route and orchestrator contracts.

## Self-Check: PASSED
- FOUND: .planning/phases/02-ingestion-normalization-foundation/02-03-SUMMARY.md
- FOUND: 7a9d78b
- FOUND: dab55ed
- FOUND: fefac35
