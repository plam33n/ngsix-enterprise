# Phase 7 Gap Input (Unified Sign-off Blocker)

- Plan: 07-04
- Source checkpoint: Task 2 (checkpoint:human-verify)
- Created: 2026-02-27
- Status: open

## Trigger

- reviewer_decision: NOT APPROVED
- blocker_type: architecture_and_runtime_drift
- reviewer_feedback: "stack implementation diverges materially from agreed STACK.md baseline (OpenSearch 2.14.0 vs 3.5.0, PostgreSQL 16-alpine vs 18.3, Redis 7-alpine vs 8.6.1, Kafka via ZooKeeper/cp 7.6.1 instead of Kafka 4.1.1 KRaft target, missing Flink), and web runtime serves nginx default placeholder instead of real frontend app flow. Sign-off cannot be approved until runtime stack and frontend behavior align with target architecture and smoke validates real application paths."

## Impacted Requirements

| requirement_id | impact_summary | blocked_validation_scope |
|---|---|---|
| SRCH-01 | Search validation cannot be trusted on a non-baseline runtime stack and placeholder frontend. | Search runtime and tenant-scoped query flow |
| SRCH-02 | Pivot behavior cannot be accepted while runtime/frontend path diverges from target architecture. | Investigation pivot execution path |
| SRCH-03 | Retention-tier behavior is not sign-off eligible until stack components match baseline architecture. | Hot/warm/cold routing validation |
| SRCH-04 | Saved-view behavior cannot be approved on placeholder web runtime. | Saved-view runtime behavior |
| SRCH-05 | Persona dashboard verification is invalid without real frontend application flow. | Dashboard persona runtime validation |
| DET-03 | Detection/idempotency outcomes require validation on target architecture services. | Detection runtime and dedupe flow |
| DET-05 | Alert-detail explainability requires real frontend app rendering and baseline stack alignment. | Alert detail UI and explainability |

## Root Gap Statement

The rerun produced passing SRCH+DET case math, but explicit human approval was rejected because the running environment does not match the agreed STACK.md architecture baseline and frontend smoke does not exercise real application routes.

## Remediation Inputs

1. Align runtime stack versions and topology to STACK.md baseline (OpenSearch 3.5.0, PostgreSQL 18.3, Redis 8.6.1, Kafka 4.1.1 KRaft, and required Flink component).
2. Replace placeholder nginx default page behavior with the actual frontend application runtime for sign-off flows.
3. Rerun smoke with evidence proving real application paths (search, alert detail, case flow) on aligned architecture.
4. Re-execute Phase 7 human gate checkpoint and capture explicit approval or non-approval decision.

## Acceptance Criteria for Gap Closure

- Runtime stack versions/topology match STACK.md baseline.
- Frontend runtime serves real app flow, not nginx placeholder page.
- Smoke evidence validates real application paths on aligned stack.
- 07-SIGNOFF-RESULT.md records `reviewer_decision: APPROVED` and `milestone_closure_blocked: false` only after successful rerun.

## Owner and Priority

- owner: runtime architecture alignment and release sign-off workstream
- priority: blocker
- target_phase_link: 08-local-runtime-bootstrap-release-hygiene
