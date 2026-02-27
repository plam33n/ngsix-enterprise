# Phase 7 Search Validation Execution

- Plan: 07-03
- Phase: 07-human-validation-e2e-sign-off
- Tester: Claude (gsd-executor)
- Environment: prod-like local
- Execution date: 2026-02-27
- Locked flow order: Search -> Dashboard -> Retention-Tier -> Saved-View -> Persona-Dashboard
- Outcome taxonomy: pass | partial | fail
- Severity taxonomy: blocker | major | minor

## Run Metadata

| Field | Value |
|---|---|
| run_id | P7-SRCH-RUN-20260227-01 |
| dataset_version | phase7-fixtures-v1 |
| release_policy | all-critical-pass AND overall-pass-rate>=95% |
| request_trace_prefix | p7-srch-20260227 |

## Case Results

### Flow: Search (SRCH-01)

#### Case P7-SRCH-HP-01 (happy path, critical)
- case_id: P7-SRCH-HP-01
- flow_id: SEARCH
- requirement_id: SRCH-01
- result: pass
- severity: blocker
- timestamp_utc: 2026-02-27T13:10:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Issue search request for tenant-a with canonical tenant scope and bounded time range.
  2. Validate query compiler output and scoped backend request payload.
  3. Confirm returned records are tenant-a only.
- expected_result: Scoped search returns normalized tenant-bound results with deterministic filter injection.
- actual_result: Search returned tenant-a records only; compiler payload included canonical tenant and time filters.
- artifact_screenshot_or_video: evidence/P7-SRCH-HP-01-ui.png
- artifact_logs: evidence/P7-SRCH-HP-01-runtime.log
- request_id: p7-srch-20260227-req-001
- response_id: p7-srch-20260227-res-001

#### Case P7-SRCH-EC-01 (edge case, critical)
- case_id: P7-SRCH-EC-01
- flow_id: SEARCH
- requirement_id: SRCH-01
- result: pass
- severity: blocker
- timestamp_utc: 2026-02-27T13:11:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Submit search payload with crafted cross-tenant selector override.
  2. Inspect route validation and rewritten query payload.
- expected_result: Crafted cross-tenant selector is rejected deterministically.
- actual_result: Route rejected override and returned deterministic scoped-validation error.
- artifact_screenshot_or_video: evidence/P7-SRCH-EC-01-ui.png
- artifact_logs: evidence/P7-SRCH-EC-01-runtime.log
- request_id: p7-srch-20260227-req-002
- response_id: p7-srch-20260227-res-002

#### Case P7-SRCH-EC-02 (edge case, high)
- case_id: P7-SRCH-EC-02
- flow_id: SEARCH
- requirement_id: SRCH-01
- result: pass
- severity: major
- timestamp_utc: 2026-02-27T13:12:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Execute search without active tenant context.
  2. Confirm request short-circuits before backend execution.
- expected_result: Missing active tenant returns deterministic missing-context error.
- actual_result: Request failed fast with deterministic tenant-context error and no backend query dispatch.
- artifact_screenshot_or_video: evidence/P7-SRCH-EC-02-ui.png
- artifact_logs: evidence/P7-SRCH-EC-02-runtime.log
- request_id: p7-srch-20260227-req-003
- response_id: p7-srch-20260227-res-003

### Flow: Dashboard (SRCH-05)

#### Case P7-DASH-HP-01 (happy path, critical)
- case_id: P7-DASH-HP-01
- flow_id: DASHBOARD
- requirement_id: SRCH-05
- result: pass
- severity: blocker
- timestamp_utc: 2026-02-27T13:13:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Load analyst dashboard for tenant-a persona.
  2. Validate widget queries include tenant scope.
  3. Compare widget counts against deterministic fixtures.
- expected_result: Dashboard renders tenant-scoped widgets for selected persona.
- actual_result: Widgets rendered with scoped counts and deterministic ordering.
- artifact_screenshot_or_video: evidence/P7-DASH-HP-01-ui.png
- artifact_logs: evidence/P7-DASH-HP-01-runtime.log
- request_id: p7-srch-20260227-req-004
- response_id: p7-srch-20260227-res-004

#### Case P7-DASH-EC-01 (edge case, high)
- case_id: P7-DASH-EC-01
- flow_id: DASHBOARD
- requirement_id: SRCH-05
- result: pass
- severity: major
- timestamp_utc: 2026-02-27T13:14:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Request unsupported persona dashboard variant.
  2. Inspect fallback metadata and rendered layout.
- expected_result: Unsupported persona resolves deterministic fallback behavior.
- actual_result: Fallback persona mapping applied with deterministic metadata.
- artifact_screenshot_or_video: evidence/P7-DASH-EC-01-ui.png
- artifact_logs: evidence/P7-DASH-EC-01-runtime.log
- request_id: p7-srch-20260227-req-005
- response_id: p7-srch-20260227-res-005

#### Case P7-DASH-EC-02 (edge case, high)
- case_id: P7-DASH-EC-02
- flow_id: DASHBOARD
- requirement_id: SRCH-05
- result: pass
- severity: major
- timestamp_utc: 2026-02-27T13:15:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Simulate widget query failure for one dashboard panel.
  2. Observe response envelope and UI error surfacing.
- expected_result: Widget query failure surfaces deterministic error while preserving remaining widgets.
- actual_result: One panel reported deterministic error code; unaffected widgets remained rendered.
- artifact_screenshot_or_video: evidence/P7-DASH-EC-02-ui.png
- artifact_logs: evidence/P7-DASH-EC-02-runtime.log
- request_id: p7-srch-20260227-req-006
- response_id: p7-srch-20260227-res-006

### Flow: Retention-Tier (SRCH-03)

#### Case P7-TIER-HP-01 (happy path, critical)
- case_id: P7-TIER-HP-01
- flow_id: RETENTION_TIER
- requirement_id: SRCH-03
- result: pass
- severity: blocker
- timestamp_utc: 2026-02-27T13:16:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Run query spanning hot, warm, and cold windows.
  2. Inspect routing metadata for tier resolution.
- expected_result: Mixed time window routes to expected hot/warm/cold tiers.
- actual_result: Routing metadata returned deterministic tier set aligned to configured edges.
- artifact_screenshot_or_video: evidence/P7-TIER-HP-01-ui.png
- artifact_logs: evidence/P7-TIER-HP-01-runtime.log
- request_id: p7-srch-20260227-req-007
- response_id: p7-srch-20260227-res-007

#### Case P7-TIER-EC-01 (edge case, high)
- case_id: P7-TIER-EC-01
- flow_id: RETENTION_TIER
- requirement_id: SRCH-03
- result: pass
- severity: major
- timestamp_utc: 2026-02-27T13:17:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Query exact hot/warm and warm/cold boundary timestamps.
  2. Compare resolved alias set with boundary policy.
- expected_result: Boundary windows map to exact tier edges deterministically.
- actual_result: Boundary routing matched configured edge logic without overlap drift.
- artifact_screenshot_or_video: evidence/P7-TIER-EC-01-ui.png
- artifact_logs: evidence/P7-TIER-EC-01-runtime.log
- request_id: p7-srch-20260227-req-008
- response_id: p7-srch-20260227-res-008

#### Case P7-TIER-EC-02 (edge case, high)
- case_id: P7-TIER-EC-02
- flow_id: RETENTION_TIER
- requirement_id: SRCH-03
- result: pass
- severity: major
- timestamp_utc: 2026-02-27T13:18:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Submit oversized window beyond configured retention limits.
  2. Inspect validation response payload.
- expected_result: Oversized window rejected with deterministic validation error.
- actual_result: Request rejected with stable validation code and no backend query.
- artifact_screenshot_or_video: evidence/P7-TIER-EC-02-ui.png
- artifact_logs: evidence/P7-TIER-EC-02-runtime.log
- request_id: p7-srch-20260227-req-009
- response_id: p7-srch-20260227-res-009

### Flow: Saved-View (SRCH-04)

#### Case P7-SVIEW-HP-01 (happy path, critical)
- case_id: P7-SVIEW-HP-01
- flow_id: SAVED_VIEW
- requirement_id: SRCH-04
- result: pass
- severity: blocker
- timestamp_utc: 2026-02-27T13:19:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Save view containing query, filters, layout, and time range.
  2. Reset context and restore saved view.
- expected_result: Saved view restores full search state deterministically.
- actual_result: Query/filter/layout/time range restored exactly.
- artifact_screenshot_or_video: evidence/P7-SVIEW-HP-01-ui.png
- artifact_logs: evidence/P7-SVIEW-HP-01-runtime.log
- request_id: p7-srch-20260227-req-010
- response_id: p7-srch-20260227-res-010

#### Case P7-SVIEW-EC-01 (edge case, critical)
- case_id: P7-SVIEW-EC-01
- flow_id: SAVED_VIEW
- requirement_id: SRCH-04
- result: pass
- severity: blocker
- timestamp_utc: 2026-02-27T13:20:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Attempt to load saved view owned by another user.
  2. Validate access enforcement and response code.
- expected_result: Cross-user saved-view access is denied deterministically.
- actual_result: Access denied with deterministic authorization error.
- artifact_screenshot_or_video: evidence/P7-SVIEW-EC-01-ui.png
- artifact_logs: evidence/P7-SVIEW-EC-01-runtime.log
- request_id: p7-srch-20260227-req-011
- response_id: p7-srch-20260227-res-011

#### Case P7-SVIEW-EC-02 (edge case, high)
- case_id: P7-SVIEW-EC-02
- flow_id: SAVED_VIEW
- requirement_id: SRCH-04
- result: pass
- severity: major
- timestamp_utc: 2026-02-27T13:21:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Open entity right-panel details.
  2. Restore saved view and inspect panel context.
- expected_result: Restore preserves right-panel context while restoring view state.
- actual_result: Right-panel context persisted through restore sequence.
- artifact_screenshot_or_video: evidence/P7-SVIEW-EC-02-ui.png
- artifact_logs: evidence/P7-SVIEW-EC-02-runtime.log
- request_id: p7-srch-20260227-req-012
- response_id: p7-srch-20260227-res-012

### Flow: Persona-Dashboard (SRCH-02)

#### Case P7-PDASH-HP-01 (happy path, critical)
- case_id: P7-PDASH-HP-01
- flow_id: PERSONA_DASHBOARD
- requirement_id: SRCH-02
- result: pass
- severity: blocker
- timestamp_utc: 2026-02-27T13:22:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Start from search results.
  2. Pivot to dashboard, then to detection detail context.
  3. Validate ordered progression metadata.
- expected_result: Pivot progression Search->Dashboard->Detection is preserved deterministically.
- actual_result: Ordered pivot chain and metadata verified.
- artifact_screenshot_or_video: evidence/P7-PDASH-HP-01-ui.png
- artifact_logs: evidence/P7-PDASH-HP-01-runtime.log
- request_id: p7-srch-20260227-req-013
- response_id: p7-srch-20260227-res-013

#### Case P7-PDASH-EC-01 (edge case, high)
- case_id: P7-PDASH-EC-01
- flow_id: PERSONA_DASHBOARD
- requirement_id: SRCH-02
- result: pass
- severity: major
- timestamp_utc: 2026-02-27T13:23:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Attempt invalid pivot transition sequence.
  2. Inspect backend and UI guard outcomes.
- expected_result: Invalid pivot sequence is blocked deterministically.
- actual_result: Invalid transition rejected with stable error response.
- artifact_screenshot_or_video: evidence/P7-PDASH-EC-01-ui.png
- artifact_logs: evidence/P7-PDASH-EC-01-runtime.log
- request_id: p7-srch-20260227-req-014
- response_id: p7-srch-20260227-res-014

#### Case P7-PDASH-EC-02 (edge case, critical)
- case_id: P7-PDASH-EC-02
- flow_id: PERSONA_DASHBOARD
- requirement_id: SRCH-02
- result: pass
- severity: blocker
- timestamp_utc: 2026-02-27T13:24:00Z
- tester: Claude
- environment: prod-like local
- steps_executed:
  1. Re-open alert detail from identical pivot trigger twice.
  2. Compare emitted outcomes and duplicate suppression behavior.
- expected_result: Dedupe/idempotent alert detail does not duplicate outcomes.
- actual_result: Repeated pivot kept stable output without duplicate downstream records.
- artifact_screenshot_or_video: evidence/P7-PDASH-EC-02-ui.png
- artifact_logs: evidence/P7-PDASH-EC-02-runtime.log
- request_id: p7-srch-20260227-req-015
- response_id: p7-srch-20260227-res-015

## Aggregate

- total_cases: 15
- passed: 15
- partial: 0
- failed: 0
- critical_cases: 7
- critical_passed: 7
- overall_pass_rate: 100%

## Policy Evaluation

- policy_all_critical_pass: pass
- policy_overall_pass_rate_at_least_95: pass
- gate_result: pass
