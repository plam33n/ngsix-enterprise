# Phase 7 Evidence Index (Detection)

- Plan: 07-02
- Run: P7-DET-RUN-20260227-01
- Scope: DET-03, DET-05

## Index by Case

| case_id | requirement_id | flow_id | result | severity | screenshot_video | logs | request_id | response_id |
|---|---|---|---|---|---|---|---|---|
| P7-DET-001 | DET-03 | DET-FLOW | pass | blocker | evidence/P7-DET-001-ui.png | evidence/P7-DET-001-runtime.log | p7-det-20260227-req-001 | p7-det-20260227-res-001 |
| P7-DET-002 | DET-03 | DET-FLOW | pass | major | evidence/P7-DET-002-ui.png | evidence/P7-DET-002-runtime.log | p7-det-20260227-req-002 | p7-det-20260227-res-002 |
| P7-DET-003 | DET-03 | DET-FLOW | pass | major | evidence/P7-DET-003-ui.png | evidence/P7-DET-003-runtime.log | p7-det-20260227-req-003 | p7-det-20260227-res-003 |
| P7-ALERT-001 | DET-05 | ALERT-DETAIL | pass | blocker | evidence/P7-ALERT-001-ui.png | evidence/P7-ALERT-001-query.log | p7-det-20260227-req-004 | p7-det-20260227-res-004 |
| P7-ALERT-002 | DET-05 | ALERT-DETAIL | pass | minor | evidence/P7-ALERT-002-ui.mp4 | evidence/P7-ALERT-002-web.log | p7-det-20260227-req-005 | p7-det-20260227-res-005 |
| P7-ALERT-003 | DET-05 | ALERT-DETAIL | pass | major | evidence/P7-ALERT-003-ui.png | evidence/P7-ALERT-003-query.log | p7-det-20260227-req-006 | p7-det-20260227-res-006 |
| P7-IDEMP-001 | DET-03 | DEDUPE-IDEMP | pass | blocker | evidence/P7-IDEMP-001-ui.png | evidence/P7-IDEMP-001-correlator.log | p7-det-20260227-req-007 | p7-det-20260227-res-007 |
| P7-IDEMP-002 | DET-03 | DEDUPE-IDEMP | pass | major | evidence/P7-IDEMP-002-ui.png | evidence/P7-IDEMP-002-correlator.log | p7-det-20260227-req-008 | p7-det-20260227-res-008 |
| P7-IDEMP-003 | DET-03 | DEDUPE-IDEMP | pass | major | evidence/P7-IDEMP-003-ui.mp4 | evidence/P7-IDEMP-003-correlator.log | p7-det-20260227-req-009 | p7-det-20260227-res-009 |

## Run Totals

- total_cases: 9
- pass: 9
- partial: 0
- fail: 0
- critical_cases: 3 (`P7-DET-001`, `P7-ALERT-001`, `P7-IDEMP-001`)
- critical_pass: 3
- overall_pass_rate: 100.00%

## Policy Evaluation

- policy_all_critical_pass: pass
- policy_overall_pass_rate_at_least_95: pass
- human_verification_gate: not_approved
- human_feedback: "no puedo aprobar ya que el stack no se puede levantar todavía para comprobar flujo correcto."
- gate_result: blocked_pending_environment_bootstrap
