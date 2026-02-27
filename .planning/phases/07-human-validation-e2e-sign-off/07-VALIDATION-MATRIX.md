# Phase 7 Validation Matrix

Version: 1.0.0
Phase: 07-human-validation-e2e-sign-off
Execution Order (locked): Search -> Dashboard -> Retention-Tier -> Saved-View -> Persona-Dashboard
Outcome taxonomy (locked): pass | partial | fail
Severity taxonomy (locked): blocker | major | minor

## Evidence Package (required per case)

- case_id
- flow_id
- requirement_id
- tester
- timestamp_utc
- environment
- steps_executed
- expected_result
- actual_result
- outcome
- severity
- artifact_screenshot_or_video
- artifact_logs
- artifact_request_response_ids

## Cases

| order | case_id | flow_id | requirement_id | criticality | scenario |
| --- | --- | --- | --- | --- | --- |
| 1 | P7-SRCH-HP-01 | SEARCH | SRCH-01 | critical | Happy path: scoped search returns tenant-bound results |
| 2 | P7-SRCH-EC-01 | SEARCH | SRCH-01 | critical | Edge: reject crafted cross-tenant selector |
| 3 | P7-SRCH-EC-02 | SEARCH | SRCH-01 | high | Edge: missing active tenant returns deterministic error |
| 4 | P7-DASH-HP-01 | DASHBOARD | SRCH-05 | critical | Happy path: dashboard renders tenant-scoped widgets |
| 5 | P7-DASH-EC-01 | DASHBOARD | SRCH-05 | high | Edge: unsupported persona resolves deterministic fallback |
| 6 | P7-DASH-EC-02 | DASHBOARD | SRCH-05 | high | Edge: widget query failure returns deterministic error surface |
| 7 | P7-TIER-HP-01 | RETENTION_TIER | SRCH-03 | critical | Happy path: mixed time window routes to expected tiers |
| 8 | P7-TIER-EC-01 | RETENTION_TIER | SRCH-03 | high | Edge: boundary window maps to exact tier edges |
| 9 | P7-TIER-EC-02 | RETENTION_TIER | SRCH-03 | high | Edge: oversized window rejected with deterministic validation |
| 10 | P7-SVIEW-HP-01 | SAVED_VIEW | SRCH-04 | critical | Happy path: save and restore query/filter/layout/time-range |
| 11 | P7-SVIEW-EC-01 | SAVED_VIEW | SRCH-04 | critical | Edge: cross-user access denied |
| 12 | P7-SVIEW-EC-02 | SAVED_VIEW | SRCH-04 | high | Edge: restore preserves right-panel context |
| 13 | P7-PDASH-HP-01 | PERSONA_DASHBOARD | SRCH-02 | critical | Happy path: pivot progression Search->Dashboard->Detection |
| 14 | P7-PDASH-EC-01 | PERSONA_DASHBOARD | SRCH-02 | high | Edge: invalid pivot sequence is blocked deterministically |
| 15 | P7-PDASH-EC-02 | PERSONA_DASHBOARD | SRCH-02 | critical | Edge: dedupe/idempotent alert detail does not duplicate outcomes |

## Run-Level Policy (locked)

- All critical cases must be `pass`.
- Overall pass rate must be >= 95%.
- Any `fail` is a gap candidate.
- Any `partial` with `major` severity is a gap candidate.