---
phase: 08-local-runtime-bootstrap-release-hygiene
plan: 01
subsystem: infra
tags: [docker-compose, bootstrap, local-runtime, powershell, deterministic-seed]
requires:
  - phase: 07-human-validation-e2e-sign-off
    provides: local runtime blocker context and sign-off gap
provides:
  - canonical docker compose topology with strict service healthchecks
  - single bootstrap wrapper command with deterministic pass/fail contract
  - deterministic reset and reseed flow with version-stamped run metadata
affects: [phase-08-plan-02, release-hygiene, local-validation]
tech-stack:
  added: [docker compose, powershell wrappers]
  patterns: [single-bootstrap-command, health-gated-startup, versioned-seed-manifest]
key-files:
  created:
    - infra/compose/compose.yaml
    - infra/compose/.env.example
    - infra/scripts/dev-up.ps1
    - infra/scripts/dev-reset.ps1
    - infra/fixtures/phase8-v1/seed-manifest.json
    - docs/local-runtime/BOOTSTRAP.md
  modified:
    - docs/local-runtime/BOOTSTRAP.md
key-decisions:
  - "Enforced one canonical startup path via infra/scripts/dev-up.ps1 and documented no alternative bootstrap entrypoints."
  - "Reset flow writes deterministic run metadata under infra/fixtures/phase8-v1/runs using datasetVersion from seed-manifest.json."
patterns-established:
  - "Bootstrap wrapper performs compose contract preflight and health aggregation before success."
  - "Reset script validates manifest coverage and stamps reproducible dataset metadata each run."
requirements-completed: [OPS-03]
duration: 20 min
completed: 2026-02-27
---
# Phase 08 Plan 01: Canonical local runtime bootstrap contract with deterministic reset Summary

**Canonical docker compose bootstrap and deterministic reset wrappers now provide a single health-gated local runtime path with version-stamped seed metadata for reproducible OPS-03 evidence flows.**

## Performance

- **Duration:** 20 min
- **Started:** 2026-02-27T13:00:00Z
- **Completed:** 2026-02-27T13:20:00Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- Added a single authoritative compose topology with strict service healthchecks and dependency gating.
- Implemented one canonical bootstrap wrapper that validates compose contract, starts stack, and fails fast on unhealthy services.
- Implemented deterministic reset/reseed workflow with explicit dataset contract and run metadata stamping.

## Task Commits

1. **Task 1: Build canonical docker compose bootstrap path and wrapper command** - `cfbffc7` (feat)
2. **Task 2: Implement deterministic seed/reset dataset flow with version stamping** - `d43efd1` (feat)

## Files Created/Modified
- `infra/compose/compose.yaml` - Canonical local stack definition with required services and healthchecks.
- `infra/compose/.env.example` - Canonical compose environment defaults.
- `infra/scripts/dev-up.ps1` - Single bootstrap command wrapper with preflight and health aggregation.
- `infra/scripts/dev-reset.ps1` - Deterministic full reset/reseed wrapper with metadata stamping.
- `infra/fixtures/phase8-v1/seed-manifest.json` - Versioned fixture contract and coverage definition.
- `docs/local-runtime/BOOTSTRAP.md` - Runbook documenting canonical command path and reset flow.

## Decisions Made
- Enforced one official startup command path through `infra/scripts/dev-up.ps1` and documented only that path.
- Defined deterministic reset output as stamped JSON artifacts under `infra/fixtures/phase8-v1/runs` keyed by manifest dataset version.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- `CLAUDE.md` and `.agents/skills/` were not present in repository root despite being listed in startup reads; execution continued with repository defaults.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Local runtime bootstrap and deterministic reset contract are in place for Phase 08 Plan 02 live-service smoke and release hygiene checks.
- No blockers identified for continuing to the next plan.

## Self-Check: PASSED

- Verified summary exists: `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-01-SUMMARY.md`
- Verified task commits exist: `cfbffc7`, `d43efd1`

