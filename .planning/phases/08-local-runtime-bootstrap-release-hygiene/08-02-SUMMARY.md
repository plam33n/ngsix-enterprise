---
phase: 08-local-runtime-bootstrap-release-hygiene
plan: 02
subsystem: infra
tags: [powershell, smoke-test, release-hygiene, verification, docs]
requires:
  - phase: 08-local-runtime-bootstrap-release-hygiene
    provides: canonical docker compose bootstrap and deterministic reset metadata flow
provides:
  - semiautomated frontend runtime smoke checks over live-service URLs
  - release-hygiene evidence script with strict closure gate evaluation
  - verification ledger and operator-facing troubleshooting/checklist documentation
affects: [phase-08-closure, milestone-audit, ops-03-traceability]
tech-stack:
  added: [powershell scripts]
  patterns: [fail-fast smoke classes, deterministic evidence ledger, strict consistency gate]
key-files:
  created:
    - infra/scripts/dev-smoke.ps1
    - infra/scripts/dev-evidence.ps1
    - docs/local-runtime/FRONTEND-SMOKE.md
    - docs/local-runtime/TROUBLESHOOTING.md
    - docs/local-runtime/RELEASE-CHECKLIST.md
    - .planning/phases/08-local-runtime-bootstrap-release-hygiene/08-VERIFICATION.md
  modified: []
key-decisions:
  - "Smoke path validates required surfaces via deterministic live URL checks and explicit failure classes."
  - "Release closure remains blocked unless stack-up, smoke, and planning consistency gates all pass together."
patterns-established:
  - "Smoke script emits deterministic non-zero failures by class for unreachable or malformed runtime surfaces."
  - "Evidence script writes latest+timestamped JSON and updates verification ledger from the same gate evaluation."
requirements-completed: [OPS-03]
duration: 25 min
completed: 2026-02-27
---
# Phase 08 Plan 02: Live-service frontend smoke path plus release hygiene consistency and verification evidence gates Summary

**Phase 8 now has deterministic frontend smoke coverage and a strict release-hygiene evidence gate that records stack, smoke, and planning-consistency outcomes in one verification ledger.**

## Performance

- **Duration:** 25 min
- **Started:** 2026-02-27T13:00:00Z
- **Completed:** 2026-02-27T13:25:00Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- Added a semiautomated smoke script for shell, tenant switcher, search path, alert detail path, and case panel path checks.
- Added strict release-hygiene evidence generation that captures dataset version, run timestamp, stack health, smoke result, and consistency result.
- Added runtime troubleshooting and release checklist documentation aligned to the same closure-gate policy.

## Task Commits

Each task was committed atomically:

1. **Task 1: Build frontend runtime smoke path over live services** - `06cd04f` (feat)
2. **Task 2: Add release hygiene consistency checks and closure evidence outputs** - `c1f7cdb` (feat), `3e66a48` (fix)

## Files Created/Modified
- `infra/scripts/dev-smoke.ps1` - Semiautomated live runtime smoke checks with explicit failure classes.
- `docs/local-runtime/FRONTEND-SMOKE.md` - Manual validation checklist including loading/empty/error assertions.
- `infra/scripts/dev-evidence.ps1` - Structured evidence emitter and closure gate evaluator.
- `docs/local-runtime/TROUBLESHOOTING.md` - Runtime failure-class guidance and gate policy.
- `docs/local-runtime/RELEASE-CHECKLIST.md` - Blocker-first closure checklist requiring all gates green.
- `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-VERIFICATION.md` - Verification ledger written by evidence run.

## Decisions Made
- Kept smoke assertions deterministic and fail-fast by class so failures are actionable for local runtime operators.
- Unified closure eligibility under one script-driven gate across stack-up, smoke, and planning consistency checks.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Fixed PowerShell template parsing and smoke-failure capture in evidence script**
- **Found during:** Task 2
- **Issue:** Initial evidence script failed to parse here-string content and stopped on smoke command stderr before producing ledger output.
- **Fix:** Reworked verification template generation to placeholder formatting and updated smoke invocation handling to capture failure status deterministically.
- **Files modified:** `infra/scripts/dev-evidence.ps1`
- **Verification:** `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-evidence.ps1` completed and generated evidence outputs/verification ledger.
- **Committed in:** `c1f7cdb`, `3e66a48`

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Required for task completion and deterministic evidence emission; no scope creep.

## Issues Encountered
- Live stack was not running in this execution context, so smoke and evidence gates reported blocked status as designed.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Runtime smoke and release-hygiene gate artifacts are in place for closure verification reruns once stack-up is green.
- Planning state/roadmap/requirements synchronization is required to clear consistency gate.

## Self-Check: PASSED

- Verified summary exists: `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-02-SUMMARY.md`
- Verified task commits exist: `06cd04f`, `c1f7cdb`
