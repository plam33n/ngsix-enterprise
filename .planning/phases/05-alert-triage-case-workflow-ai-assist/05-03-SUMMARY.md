---
phase: 05-alert-triage-case-workflow-ai-assist
plan: "03"
subsystem: api
tags: [case-service, workflow, escalation, evidence, ui, vitest]
requires:
  - phase: 05-alert-triage-case-workflow-ai-assist
    provides: deterministic case domain transitions, append-only case timeline primitives, alert queue claim/status routes
provides:
  - canonical EvidenceRef contract reused by conversion timeline seed and citation payloads
  - alert-to-case conversion route with deterministic alert-case linking and evidence snapshot output
  - case lifecycle command routes for assign note status and escalation with stable error contracts
  - web case workflow actions with append-only timeline rendering and deterministic UI error messaging
affects: [05-04-ai-assist, case-workflow, alert-to-case]
tech-stack:
  added: []
  patterns: [evidence-ref-canonicalization, deterministic-route-errors, append-only-workflow-timeline]
key-files:
  created:
    - services/case-service/src/domain/evidence-ref.ts
    - services/case-service/src/routes/alert-case-conversion.ts
    - services/case-service/src/routes/cases.ts
    - apps/web/src/features/cases/case-workflow.ts
    - apps/web/tests/case-workflow.spec.ts
  modified:
    - services/case-service/tests/case-routes.spec.ts
key-decisions:
  - "Canonical EvidenceRef uses deterministic kind:tenant:source:v{version} IDs with tenant-safe deep-link validation."
  - "Case conversion requires deterministic alert-case linking and actor ownership preconditions before conversion."
  - "Web case workflow transitions and escalation field checks surface fixed error codes/messages for UI determinism."
patterns-established:
  - "Pattern 1: Route handlers return stable domain-mapped error contracts instead of leaking internal exceptions."
  - "Pattern 2: Workflow timeline rendering is append-only and includes evidence-link visibility from conversion seed events."
requirements-completed: [CASE-02, CASE-03, CASE-04]
duration: 4 min
completed: 2026-02-27
---

# Phase 05 Plan 03: Alert-to-case conversion, case lifecycle routes, and analyst/team-lead workflow UI Summary

**Case conversion and lifecycle workflows now run end-to-end with canonical evidence references, deterministic command contracts, and append-only UI timeline rendering.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-27T09:25:20+01:00
- **Completed:** 2026-02-27T09:29:01+01:00
- **Tasks:** 3
- **Files modified:** 6

## Accomplishments
- Added a canonical `EvidenceRef` domain contract with deterministic IDs, tenant-safe deep links, and citation payload helpers.
- Implemented alert-to-case conversion and case command route handlers with deterministic error mapping for assign, note, status, and escalation commands.
- Added web case workflow state/actions and tests for convert/assign/note/status/escalate flows, including append-only timeline evidence-link rendering.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define canonical evidence reference contract for cases and downstream AI** - `63866ad` (feat)
2. **Task 2: Implement alert-to-case conversion plus case command routes** - `9d2ea61` (feat)
3. **Task 3: Wire case workflow UI actions for analysts and team leads** - `1c46237` (feat)

## Files Created/Modified
- `services/case-service/src/domain/evidence-ref.ts` - Canonical evidence reference and citation contract with deterministic identifiers.
- `services/case-service/src/routes/alert-case-conversion.ts` - One-click conversion handler with alert/case linkage and evidence timeline seed payload.
- `services/case-service/src/routes/cases.ts` - Assign, note, status, and escalation command handlers with deterministic error response mapping.
- `services/case-service/tests/case-routes.spec.ts` - Evidence ref and route contract regression coverage for conversion + case commands.
- `apps/web/src/features/cases/case-workflow.ts` - UI workflow action/state model and append-only timeline view mapping.
- `apps/web/tests/case-workflow.spec.ts` - Analyst/lead workflow regressions and deterministic UI error semantics.

## Decisions Made
- Used one canonical EvidenceRef shape for timeline seed and citation payloads to avoid schema drift for future AI outputs.
- Required conversion actor ownership preconditions (`AlertNotClaimedByActor`) to keep one-click conversion behavior deterministic.
- Kept UI workflow errors explicit and stable (`CASE_WORKFLOW_STATUS_INVALID_TRANSITION`, `CASE_WORKFLOW_ESCALATION_FIELDS_REQUIRED`) for testable product behavior.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Phase 05-04 can now consume canonical EvidenceRef citations and case workflow timeline semantics for grounded AI summary/suggestion outputs.

## Self-Check: PASSED
- FOUND: `.planning/phases/05-alert-triage-case-workflow-ai-assist/05-03-SUMMARY.md`
- FOUND: `63866ad`
- FOUND: `9d2ea61`
- FOUND: `1c46237`

---
*Phase: 05-alert-triage-case-workflow-ai-assist*
*Completed: 2026-02-27*
