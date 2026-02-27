# Phase 7 Human Runbook

Version: 1.0.0
Phase: 07-human-validation-e2e-sign-off
Matrix Source: ./07-VALIDATION-MATRIX.md

## 1. Preconditions (must pass before manual run)

1. Run tenant-scope preflight test and confirm pass.
2. Execute local prod-like setup script.
3. Confirm services healthy and seeded fixture baseline loaded.
4. Confirm tenant/source/time preconditions are stable for this run.

## 2. Locked Execution Order

Run cases strictly in this order by `order` field from matrix:
Search -> Dashboard -> Retention-Tier -> Saved-View -> Persona-Dashboard.

Do not reorder or skip without recording run as invalid.

## 3. Case Execution Rules

- Execute the case steps exactly as written for the case.
- Record full evidence package fields from the matrix contract.
- Assign outcome as one of: `pass`, `partial`, `fail`.
- Assign severity as one of: `blocker`, `major`, `minor`.
- `partial` requires explicit explanation of unmet expectation.

## 4. Scoring and Sign-off Policy (locked)

Compute metrics at run completion:

- `critical_pass_count` = critical cases with outcome `pass`
- `critical_total` = all critical cases
- `overall_pass_rate` = pass_count / total_cases * 100

Run is PASS only if:

- `critical_pass_count == critical_total`
- `overall_pass_rate >= 95`

Otherwise run is FAIL.

## 5. Outcome to Gap Conversion (automatic)

Create gap items for any case where:

- outcome == `fail`, or
- outcome == `partial` and severity == `major`

Gap item must include:

- case_id
- requirement_id
- failure summary
- evidence links
- proposed remediation owner and scope

## 6. Result Record Template

Use this per case record format:

```md
### {case_id}
- flow_id: {flow_id}
- requirement_id: {requirement_id}
- tester: {name}
- timestamp_utc: {iso8601}
- environment: {prod-like local descriptor}
- steps_executed: {numbered summary}
- expected_result: {text}
- actual_result: {text}
- outcome: {pass|partial|fail}
- severity: {blocker|major|minor}
- artifact_screenshot_or_video: {path/url}
- artifact_logs: {path/url}
- artifact_request_response_ids: {ids}
```

## 7. Determinism Guardrails

- Use same fixture baseline for each run.
- Use reset script between flow groups and reruns.
- Keep case IDs and requirement mappings immutable for this plan version.