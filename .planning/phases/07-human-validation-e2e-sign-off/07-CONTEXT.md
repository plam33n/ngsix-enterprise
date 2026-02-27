# Phase 7: Human Validation & E2E Sign-off - Context

**Gathered:** 2026-02-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 7 closes remaining human-needed verification debt for v1.0 by executing a deterministic, evidence-backed human validation matrix across search/investigation and detection analyst flows, then converting outcomes into explicit pass/partial/fail decisions and structured gap inputs when needed.

</domain>

<decisions>
## Implementation Decisions

### Human Validation Matrix Scope
- Validation scope is full phase-7 target set: Search E2E, dashboards, alert detail, case pivots, and dedupe/idempotency behavior.
- Each flow requires happy path plus 2 edge cases.
- Test cases are fixed and versioned to keep runs reproducible.
- Execution order is fixed: Search -> Dashboard -> Detection -> Alert Detail -> Dedupe/Idempotency.

### Approval and Failure Criteria
- Global pass rule is strict: 100% of critical cases must pass and >=95% total pass rate.
- Outcome taxonomy is fixed: `pass`, `partial`, `fail`, each with severity (`blocker`, `major`, `minor`).
- Any `blocker` result blocks milestone closure.
- Auto-gap policy is fixed: any `fail` or `partial-major` generates gap-closure work automatically.

### Mandatory Evidence Package
- Every case must record: result, timestamp, tester, environment, exact steps, expected vs actual.
- Required artifacts per case: screenshot or short video, key logs, and request/response identifiers.
- Recording format is structured markdown per case plus consolidated run summary.
- Each case must map to a concrete REQ-ID and an explicit E2E flow identifier.

### Environment and Run Preparation
- Official validation environment is `prod-like local` stack with controlled seeded data.
- Dataset strategy is deterministic versioned fixtures per flow.
- Pre-run checklist is mandatory: services healthy, seed applied, tenant/source/time preconditions consistent.
- Reproducibility is mandatory via one setup script and one reset script between runs.

### Claude's Discretion
- Exact naming convention for case IDs and evidence artifact filenames.
- Internal markdown template layout details as long as required evidence fields are preserved.
- Minor UX wording in human test instructions.

</decisions>

<specifics>
## Specific Ideas

- Keep evidence quality audit-friendly from first run; avoid free-form notes as primary source.
- Treat this phase as release sign-off, not exploratory testing.
- Preserve deterministic execution order and fixture set so reruns are comparable over time.

</specifics>

<deferred>
## Deferred Ideas

- Automated browser E2E suite expansion is out of scope for this phase and can be handled in a future automation hardening phase.
- External staging/prod validation pipeline remains deferred; this phase standardizes prod-like local sign-off first.

</deferred>

---

*Phase: 07-human-validation-e2e-sign-off*
*Context gathered: 2026-02-27*
