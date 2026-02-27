---
phase: 05-alert-triage-case-workflow-ai-assist
plan: "04"
subsystem: api
tags: [ai-assist, case-workflow, citations, versioning, ui, vitest]
requires:
  - phase: 05-alert-triage-case-workflow-ai-assist
    provides: canonical EvidenceRef contract and deterministic case workflow routes
provides:
  - strict AI summary and suggestion contracts with required evidence citations and explicit uncertainty fields
  - evidence-scoped AI summary/suggestion pipeline with immutable version history and regenerate citation deltas
  - case AI assist panel state/view model with structured summary sections, suggestion cards, and version diff visibility
affects: [phase-06-reliability, analyst-ui, ai-assist-runtime]
tech-stack:
  added: []
  patterns: [strict-ai-schema-validation, case-evidence-scoped-generation, immutable-ai-version-snapshots]
key-files:
  created:
    - services/ai-assist-service/src/contracts.ts
    - services/ai-assist-service/src/summary.ts
    - services/ai-assist-service/src/suggestions.ts
    - services/ai-assist-service/src/store/ai-output-store.ts
    - services/ai-assist-service/src/routes/case-ai-assist.ts
    - services/ai-assist-service/tests/case-ai-assist.spec.ts
    - apps/web/src/features/cases/ai-assist-panel.ts
    - apps/web/tests/case-ai-assist-panel.spec.ts
  modified: []
key-decisions:
  - "AI model outputs are accepted only after strict schema validation and citation-in-snapshot enforcement."
  - "Regenerate writes immutable incrementing versions and stores evidence delta metadata per version."
  - "UI panel remains advisory-only by exposing autonomousActionsEnabled=false for every rendered version."
patterns-established:
  - "Pattern 1: Summary and suggestion outputs share canonical citation contracts derived from case EvidenceRef snapshots."
  - "Pattern 2: Version selection and citation-diff display operate on immutable AI output records."
requirements-completed: [AI-01, AI-02, AI-03]
duration: 4 min
completed: 2026-02-27
---

# Phase 05 Plan 04: Evidence-grounded AI summary/suggestions with versioned citations and UI diff view Summary

**Case AI assist now produces strict schema-validated summary/suggestion outputs grounded only in case evidence snapshots with immutable versioned citation diffs rendered in the analyst panel.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-27T09:34:35+01:00
- **Completed:** 2026-02-27T09:38:10+00:00
- **Tasks:** 3
- **Files modified:** 8

## Accomplishments
- Added strict contracts for summary and suggestion payloads with required evidence citations and explicit uncertainty structure.
- Implemented an evidence-scoped generation route/pipeline with immutable summary/suggestion version stores and regenerate delta metadata.
- Added case AI panel view-model logic and tests for structured section rendering, advisory suggestion cards, and version diff selection.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define strict AI output contracts and validation for summaries and suggestions** - `ecba243` (feat)
2. **Task 2: Implement evidence-scoped AI summary/suggestion pipeline with versioned persistence** - `e5987d1` (feat)
3. **Task 3: Add case AI panel for summary, suggestions, evidence refs, and version diff** - `a50aaad` (feat)

## Files Created/Modified
- `services/ai-assist-service/src/contracts.ts` - Summary/suggestion schema contracts and machine validators.
- `services/ai-assist-service/src/summary.ts` - Evidence-scoped summary generation and citation-bound validation.
- `services/ai-assist-service/src/suggestions.ts` - Evidence-scoped suggestion generation with per-item citation checks.
- `services/ai-assist-service/src/store/ai-output-store.ts` - Immutable versioned AI output persistence with evidence diff metadata.
- `services/ai-assist-service/src/routes/case-ai-assist.ts` - Route orchestration that snapshots evidence, validates model outputs, and persists new versions.
- `services/ai-assist-service/tests/case-ai-assist.spec.ts` - Contract, pipeline, and regenerate/version-diff regression tests.
- `apps/web/src/features/cases/ai-assist-panel.ts` - Case AI panel state, generate/regenerate request builders, and version selection view model.
- `apps/web/tests/case-ai-assist-panel.spec.ts` - UI state/view-model tests for structured sections, evidence links, and citation diff behavior.

## Decisions Made
- Enforced strict schema validation before persistence for both summaries and suggestions to guarantee deterministic contracts.
- Bound model citations to the active case evidence snapshot so cross-case/cross-tenant refs are rejected.
- Kept AI outputs explicitly advisory by exposing non-executable panel state and suggestion metadata only.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Corrected sibling-service import paths for new ai-assist tests/contracts**
- **Found during:** Task 1 (contract validation test run)
- **Issue:** Initial relative paths to `case-service` were incorrect, preventing the test suite from loading.
- **Fix:** Updated imports in `contracts.ts` and `case-ai-assist.spec.ts` to use correct sibling-relative paths.
- **Files modified:** `services/ai-assist-service/src/contracts.ts`, `services/ai-assist-service/tests/case-ai-assist.spec.ts`
- **Verification:** `vitest run ... --testNamePattern "schema|citation|uncertainty"` passed.
- **Committed in:** `ecba243`

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Blocking fix only; no scope expansion and all planned outputs delivered.

## Issues Encountered

None.

## User Setup Required

Set `OPENAI_API_KEY` in the `ai-assist-service` runtime environment before integrating live model calls.

## Next Phase Readiness

AI-01/AI-02/AI-03 contracts, persistence, and UI consumption paths are complete and ready for phase 06 reliability/compliance hardening.


## Self-Check: PASSED
- FOUND: .planning/phases/05-alert-triage-case-workflow-ai-assist/05-04-SUMMARY.md
- FOUND: ecba243
- FOUND: e5987d1
- FOUND: a50aaad

---
*Phase: 05-alert-triage-case-workflow-ai-assist*
*Completed: 2026-02-27*
