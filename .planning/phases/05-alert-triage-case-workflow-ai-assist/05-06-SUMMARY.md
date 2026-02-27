---
phase: 05-alert-triage-case-workflow-ai-assist
plan: "06"
subsystem: ui
tags: [case-workflow, ai-assist, runtime-wiring, fetch-client, vitest]
requires:
  - phase: 05-alert-triage-case-workflow-ai-assist
    provides: runtime route composition for case-service and ai-assist-service handlers
provides:
  - shared web case API client for conversion, command, and AI assist route calls
  - case workflow runtime actions driven by backend response envelopes
  - AI panel generate/regenerate runtime execution with versioned citation hydration
affects: [phase-05-verification, web-runtime-integration, phase-06]
tech-stack:
  added: []
  patterns:
    - typed-client-envelope-mapping
    - runtime-workflow-state-hydration
    - advisory-ai-panel-runtime-actions
key-files:
  created:
    - apps/web/src/features/cases/case-api-client.ts
    - apps/web/tests/case-runtime-wiring.spec.ts
  modified:
    - apps/web/src/features/cases/case-workflow.ts
    - apps/web/src/features/cases/ai-assist-panel.ts
    - apps/web/tests/case-workflow.spec.ts
    - apps/web/tests/case-ai-assist-panel.spec.ts
    - apps/web/tests/case-runtime-wiring.spec.ts
key-decisions:
  - "Case workflow actions now depend on backend command responses for case head/timeline updates, preserving deterministic UI error mappings."
  - "AI panel generate/regenerate actions execute through a shared client and hydrate version/citation state from runtime envelopes while remaining advisory-only."
patterns-established:
  - "Pattern 1: Web feature modules execute route commands through a shared typed client instead of constructing local-only state transitions."
  - "Pattern 2: Runtime wiring tests validate request paths and envelope payload mapping for both success and deterministic error flows."
requirements-completed: [CASE-01, CASE-02, CASE-03, CASE-04, AI-01, AI-02, AI-03]
duration: 6 min
completed: 2026-02-27
---

# Phase 05 Plan 06: Runtime web wiring for case workflow and AI assist Summary

**Web case workflow and AI assist panel actions now execute against runtime service routes through a shared typed client, with deterministic payload/error hydration into UI state.**

## Performance

- **Duration:** 6 min
- **Started:** 2026-02-27T10:38:42Z
- **Completed:** 2026-02-27T10:44:30Z
- **Tasks:** 3
- **Files modified:** 6

## Accomplishments
- Added a shared `case-api-client` with deterministic request builders and success/error envelope mapping across case-service and ai-assist-service runtime routes.
- Rewired case workflow convert/assign/note/status/escalate actions to execute backend commands and hydrate case head/timeline state from route responses.
- Rewired AI panel generate/regenerate flows to execute runtime AI assist requests and hydrate version/citation diff state from live response payloads.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add shared typed case API client for workflow and AI calls** - `da1fe31` (feat)
2. **Task 2: Wire case workflow actions to case-service runtime routes** - `88cbfa8` (feat)
3. **Task 3: Wire AI assist panel generate/regenerate to ai-assist runtime route** - `2110607` (feat)

## Files Created/Modified
- `apps/web/src/features/cases/case-api-client.ts` - Shared typed API client methods for case conversion/commands and AI assist generate/regenerate.
- `apps/web/src/features/cases/case-workflow.ts` - Runtime-backed workflow actions that call route commands and apply response-driven state.
- `apps/web/src/features/cases/ai-assist-panel.ts` - Runtime generate/regenerate action helpers that hydrate panel versions and citation deltas.
- `apps/web/tests/case-workflow.spec.ts` - Workflow runtime tests validating convert/assign/note/status/escalate behavior and deterministic errors.
- `apps/web/tests/case-ai-assist-panel.spec.ts` - AI panel runtime tests validating generate/regenerate, version selection, citation diff, and deterministic errors.
- `apps/web/tests/case-runtime-wiring.spec.ts` - Client and runtime wiring tests proving route path payload mapping and hydration behavior.

## Decisions Made
- Kept a single shared typed client for both case workflow and AI panel requests to prevent per-feature hand-rolled endpoint calls.
- Preserved deterministic UI-level error codes by mapping backend error envelopes into stable workflow/panel error contracts.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Phase 05 web runtime wiring gaps are closed for case workflow and AI assist panel flows; verifier truths #9 and #10 now have concrete route-invocation evidence in web modules and tests.

## Self-Check: PASSED
- FOUND: .planning/phases/05-alert-triage-case-workflow-ai-assist/05-06-SUMMARY.md
- FOUND: da1fe31
- FOUND: 88cbfa8
- FOUND: 2110607

---
*Phase: 05-alert-triage-case-workflow-ai-assist*
*Completed: 2026-02-27*
