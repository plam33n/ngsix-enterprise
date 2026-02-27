# Phase 7: Human Validation & E2E Sign-off - Research

**Researched:** 2026-02-27
**Domain:** Human-run release validation for search and detection workflows
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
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

### Deferred Ideas (OUT OF SCOPE)
- Automated browser E2E suite expansion is out of scope for this phase and can be handled in a future automation hardening phase.
- External staging/prod validation pipeline remains deferred; this phase standardizes prod-like local sign-off first.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| SRCH-01 | Analyst can search normalized events within authorized tenant scope. | Use fixed manual scripts validating tenant-scoped search responses + routing metadata; capture request/response IDs per run. |
| SRCH-02 | Analyst can pivot investigation by key entities. | Validate ordered pivot chain and case pivot behaviors in live flow with deterministic fixture entities. |
| SRCH-03 | Analyst can query hot/warm/cold retention tiers. | Include fixed time-range scenarios hitting hot/warm/cold windows and verify tier routing metadata. |
| SRCH-04 | User can save personalized searches and views. | Run create/update/load/default flows and restart durability check with explicit persistence evidence. |
| SRCH-05 | Role-based dashboards for analyst/lead/manager personas. | Execute persona-by-persona visual/runtime validation against same tenant data set and capture artifacts. |
| DET-03 | Platform applies dedupe/suppression to reduce duplicate alerts. | Execute replay/retry and repeated-trigger scenarios in prod-like local environment; verify idempotent/create-only outcomes. |
| DET-05 | Alert includes explainable correlation context and linked evidence. | Validate alert-detail readability, explainability metadata, sequence/evidence cards, and tenant-safe deep links end-to-end. |
</phase_requirements>

## Summary

Phase 7 is not a feature-build phase; it is a deterministic release gate phase converting previously tagged `human_needed` checks from Phases 3 and 4 into auditable pass/partial/fail outcomes. The right planning approach is to treat this as an operations-grade test execution system with strict fixtures, strict run order, and immutable evidence capture.

The repository already has strong automated unit/contract coverage for all target requirement IDs, and both `03-VERIFICATION.md` and `04-VERIFICATION.md` explicitly identify the remaining human checks. Planning should therefore focus on: (1) codifying repeatable environment setup/reset + fixture loading, (2) defining a fixed case matrix with criticality and pass thresholds, and (3) producing evidence artifacts that can drive auto gap-closure planning when outcomes are partial/fail.

**Primary recommendation:** Plan Phase 7 as two plans only: `07-01` (human validation framework + search/dashboard execution) and `07-02` (detection/alert-detail/idempotency execution), each with explicit case IDs, evidence templates, and gate logic.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Vitest | 4.0.18 | Fast targeted regression checks before/after manual runs | Already used across services/apps; deterministic and scriptable from repo root. |
| Markdown evidence docs in `.planning/phases/07-...` | N/A | Human validation case records + run summary | Matches existing planning/verifier artifact style used across prior phases. |
| Existing service test suites (query-api, search-preferences, correlator, web) | Current repo state | Baseline confidence and reproducibility anchor | Provides preflight/postflight objective signals around manual execution. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `npm exec --yes --package vitest -- vitest run ...` | Current npm | Pinned command style used in prior verification docs | Use in evidence docs when local/global vitest availability is uncertain. |
| Existing verification docs (`03-VERIFICATION.md`, `04-VERIFICATION.md`) | 2026-02-27 | Canonical source of pending human checks | Use as mandatory inputs for case design. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Structured markdown evidence | Ad hoc notes/spreadsheets | Faster to start, but fails auditability and reproducibility constraints. |
| Deterministic fixed matrix | Exploratory manual testing | Finds surprises, but does not provide consistent sign-off evidence. |

**Installation:**
```bash
npm exec --yes --package vitest -- vitest --version
```

## Architecture Patterns

### Recommended Project Structure
```
.planning/phases/07-human-validation-e2e-sign-off/
  07-RESEARCH.md
  07-01-PLAN.md
  07-02-PLAN.md
  07-VALIDATION-MATRIX.md
  evidence/
    run-YYYYMMDD-HHMM/
      case-*.md
      artifacts/
  scripts/
    setup-prodlike-local.ps1
    reset-prodlike-local.ps1
```

### Pattern 1: Deterministic Validation Matrix as Source of Truth
**What:** One versioned matrix defines case IDs, flow IDs, REQ IDs, criticality, preconditions, and evidence expectations.
**When to use:** Entire phase; no manual run should occur outside matrix coverage.

### Pattern 2: Two-Stage Gate (Automated Baseline -> Human Execution)
**What:** Run targeted Vitest suite first; if baseline fails, block human run and open immediate gap.
**When to use:** Start and end of each validation run.

### Pattern 3: Outcome-to-Gap Auto-Conversion
**What:** Any `fail` or `partial-major` produces a concrete gap item mapped to requirement + failing case ID.
**When to use:** Immediately after run summary generation.

### Anti-Patterns to Avoid
- **Exploratory-only sign-off:** Produces non-repeatable outcomes and weak milestone confidence.
- **Unversioned fixtures:** Makes reruns incomparable and invalidates trend evidence.
- **No request/response correlation IDs in evidence:** Prevents backend traceability during triage.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Browser automation in this phase | New Playwright/Cypress suite | Human matrix + existing Vitest contracts | Explicitly deferred by context; would expand scope and delay sign-off. |
| Custom ad hoc evidence tracking tool | New UI/database for test evidence | Markdown templates + artifact folders | Lower risk, quick to review, consistent with existing planning docs. |
| New assertion framework | Bespoke run checker | Existing Vitest + deterministic run summary script | Avoids toolchain sprawl and trust reset. |

**Key insight:** Phase 7 should optimize evidence quality and decision clarity, not introduce new automation surface.

## Common Pitfalls

### Pitfall 1: Passing automation but failing live flow semantics
**What goes wrong:** Contract tests pass, but integrated UX/runtime behavior diverges.
**Why it happens:** Human-needed checks from Phases 3/4 were intentionally deferred.
**How to avoid:** Keep required live-flow checks exactly as listed in prior verification files.
**Warning signs:** Missing screenshots/videos or missing request/response identifiers.

### Pitfall 2: Field-name drift in tenant scope checks (`tenant_id` vs `tenantId`)
**What goes wrong:** Manual expectations are based on outdated field naming assumptions.
**Why it happens:** Current runtime/tests use canonical `tenantId` in scoped filters.
**How to avoid:** Define expected payload assertions against current canonical field usage before run.
**Warning signs:** Targeted baseline run for `search-tenant-scope.spec.ts` failing on filter key mismatch.

### Pitfall 3: No deterministic environment reset
**What goes wrong:** Later cases inherit state and produce false pass/fail outcomes.
**Why it happens:** Seed/reset scripts are not yet standardized for this phase.
**How to avoid:** Require setup/reset scripts and enforce reset between flow groups.
**Warning signs:** Non-reproducible outcomes across reruns with same case inputs.

## Code Examples

Verified command patterns already used in repo docs:

### Targeted baseline gate before human run
```bash
npm exec --yes --package vitest -- vitest run \
  services/query-api/tests/search-query-routing.spec.ts \
  services/query-api/tests/pivot-route.spec.ts \
  services/search-preferences/tests/saved-views.spec.ts \
  services/query-api/tests/dashboard-route.spec.ts \
  services/correlator/tests/dedupe-suppression.spec.ts \
  services/query-api/tests/alerts-route.spec.ts \
  apps/web/tests/alert-detail-explainability.spec.ts
```

### Single-suite focused rerun during triage
```bash
npx vitest run services/query-api/tests/search-tenant-scope.spec.ts
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Marking phase complete with only unit/contract evidence | Explicit `human_needed` verification state and follow-up phase | 2026-02-27 verification outputs | Enables honest release confidence and explicit technical debt closure. |
| Loose manual QA notes | Structured requirement-linked validation outcomes | Planned for Phase 7 | Supports auditability and deterministic reruns. |

**Deprecated/outdated:**
- Treating `human_needed` verification as optional milestone note. It is now a formal release gate input.

## Open Questions

1. **What exact scripts will stand up/reset prod-like local environment for each run?**
- What we know: Context requires one setup and one reset script.
- What's unclear: Script locations/commands do not yet exist in Phase 7 directory.
- Recommendation: Make this a Wave 0 deliverable in `07-01` before any case execution.

2. **How will evidence artifacts be named and indexed for quick audit review?**
- What we know: Naming convention is discretionary, but required evidence fields are fixed.
- What's unclear: No established case ID + artifact naming spec yet.
- Recommendation: Lock a deterministic `P7-<flow>-<case>` convention in first planning task.

3. **Should current `search-tenant-scope.spec.ts` mismatches be treated as pre-phase blocker?**
- What we know: Targeted run on 2026-02-27 showed 2 failures due to expected `tenant_id` vs received `tenantId` (+ injected range clause).
- What's unclear: Whether test expectations are stale by design or behavior regressed.
- Recommendation: Add explicit preflight decision step in Phase 7 plan: reconcile/resolve baseline mismatch before sign-off runs.

## Sources

### Primary (HIGH confidence)
- `C:/Users/pvasi/Desktop/ngsix-stack/.planning/phases/07-human-validation-e2e-sign-off/07-CONTEXT.md` - Locked decisions, approval criteria, evidence requirements, environment constraints.
- `C:/Users/pvasi/Desktop/ngsix-stack/.planning/REQUIREMENTS.md` - Requirement definitions and phase mapping for SRCH/DET IDs.
- `C:/Users/pvasi/Desktop/ngsix-stack/.planning/ROADMAP.md` - Phase 7 objective, success criteria, and planned plan split.
- `C:/Users/pvasi/Desktop/ngsix-stack/.planning/phases/03-search-investigation-experience/03-VERIFICATION.md` - Remaining human checks for SRCH requirements.
- `C:/Users/pvasi/Desktop/ngsix-stack/.planning/phases/04-detection-correlation-engine/04-VERIFICATION.md` - Remaining human checks for DET-03 and DET-05.
- `C:/Users/pvasi/Desktop/ngsix-stack/services/query-api/tests/*.spec.ts` and related tests in `services/search-preferences`, `services/correlator`, `apps/web` - Current automated baseline behavior and coverage.

### Secondary (MEDIUM confidence)
- None.

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - directly verified from repository test/tooling usage (`vitest` command executed).
- Architecture: HIGH - derived from locked phase context and existing verification debt docs.
- Pitfalls: HIGH - based on observed pending human checks and reproducible local test output.

**Research date:** 2026-02-27
**Valid until:** 2026-03-29
