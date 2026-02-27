# Phase 7 Gap Input (Detection Sign-off Blocker)

- Plan: 07-02
- Source checkpoint: Task 3 (checkpoint:human-verify)
- Created: 2026-02-27
- Status: open

## Trigger

- reviewer_decision: NOT APPROVED
- reviewer_feedback: "no puedo aprobar ya que el stack no se puede levantar todavía para comprobar flujo correcto."
- blocker_type: environment_readiness

## Impacted Requirements

| requirement_id | impact_summary | blocked_validation_scope |
|---|---|---|
| DET-03 | Dedupe/idempotency flow cannot be revalidated in end-to-end runtime when stack is not bootstrapped. | Detection and dedupe runtime verification |
| DET-05 | Alert detail explainability flow cannot be human-verified without runnable web/query stack path. | Alert detail UI and explainability verification |
| SRCH-01 | Tenant-scoped search path cannot be confirmed as part of integrated stack validation readiness. | Search route/runtime sanity path |
| SRCH-02 | Pivot behavior cannot be reconfirmed in live environment without stack startup. | Pivot execution and route wiring |
| SRCH-03 | Hot/warm/cold retention behavior cannot be checked in local end-to-end bootstrapped stack. | Retention-tier execution path |
| SRCH-04 | Saved-view restore behavior cannot be validated in runtime UI session without stack availability. | Saved-view runtime behavior |
| SRCH-05 | Role-dashboard persona runtime checks are blocked without web/service startup path. | Dashboard persona runtime validation |

## Root Gap Statement

Environment bootstrap for the local/prod-like validation stack is not currently reliable enough to start the full flow required for human verification, so sign-off cannot be approved despite passing deterministic case math.

## Remediation Inputs

1. Define and document a single authoritative bootstrap path for Phase 7 validation (services, dependencies, seed data, and web shell).
2. Add deterministic startup verification checks (health endpoints + minimal smoke flow) and fail-fast diagnostics for missing prerequisites.
3. Record bootstrap evidence artifacts (startup logs, service health snapshots, smoke run IDs) in the phase evidence directory.
4. Rerun Task 3 human verification after bootstrap success and update sign-off decision with explicit approval/non-approval.

## Acceptance Criteria for Gap Closure

- Local/prod-like stack starts successfully from clean state using documented bootstrap steps.
- Required services report healthy status for validation flows.
- Human reviewer can execute end-to-end flow checks and provide explicit approval decision.
- 07-SIGNOFF-RESULT.md updated from `blocked` only after successful revalidation.

## Owner and Priority

- owner: Phase 8 local runtime bootstrap workstream
- priority: blocker
- target_phase_link: 08-local-runtime-bootstrap-and-release-hygiene
