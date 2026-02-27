# Phase 10: Search Productization E2E (real UI + real API + OpenSearch) - Research

**Researched:** 2026-02-27
**Domain:** Product-grade search runtime hardening across UI, API, tenant isolation, and deterministic acceptance validation
**Confidence:** HIGH

<phase_requirements>
## Phase Requirements Intent

- Deliver real analyst-facing search UI with editable filters, result table, pagination controls, and deterministic failure UX.
- Route search API to configured OpenSearch indexes only; eliminate runtime fixture/fallback payload paths.
- Preserve strict tenant enforcement and deterministic 403 authorization envelopes for cross-tenant access attempts.
- Lock search response envelope and field contracts for stable client behavior.
- Validate deterministic pagination non-overlap and query correctness against seeded runtime fixtures.
</phase_requirements>

## Summary

Phase 10 should be executed as a vertical productization pass: stabilize backend query/contract behavior first, then wire the web search interface to those contracts, then seal behavior with deterministic acceptance checks. Existing phase decisions already define key UX and API constraints, so planning should focus on executable slices that keep API/UI error semantics synchronized.

The riskiest regressions are hidden fallback paths and non-deterministic pagination order. The plan should explicitly include anti-fallback guards, stable sort requirements, and deterministic test fixtures for page overlap and response schema.

## Architecture Patterns

### Pattern 1: Compile-then-scope search execution
Compile and validate user query first, then enforce tenant scope injection server-side as a mandatory rewrite before OpenSearch execution.

### Pattern 2: Deterministic response envelope adapter
Normalize all search responses (success and error) into fixed envelopes containing traceability metadata (`trace_id`, `tenant_id`, page metadata, schema version).

### Pattern 3: UI state machine for explicit execute
UI should treat query/filter/sort edits as draft state and only execute on Search or Enter; any such change resets pagination to page 1.

### Pattern 4: Stable ordering for pagination correctness
Default backend ordering must be `@timestamp desc`, tie-break `event.id asc` so pagination windows are deterministic and overlap assertions are testable.

## Risks and Mitigations

1. Runtime fallback path reintroduced during refactor.
- Mitigation: Add runtime anti-fallback integration checks and banned-import/static guardrails for fixture payload seams in search route/runtime modules.

2. Cross-tenant leakage through client-provided tenant filters.
- Mitigation: Reject tenant override keys in input query/filter payload and enforce server-side tenant scope injection with deterministic denial envelopes.

3. Pagination drift and overlapping result windows.
- Mitigation: Lock sort tuple, seed deterministic fixture data, and add assertions that page N and N+1 `event.id` sets are disjoint.

4. UI/API error mapping drift.
- Mitigation: Define single code-to-ux mapping table (`SEARCH_BACKEND_UNAVAILABLE`, `SEARCH_QUERY_INVALID`, `TENANT_ACCESS_DENIED`, `SEARCH_TIMEOUT`) consumed by both API tests and UI rendering tests.

## Plan Recommendations

- Wave 1: backend contract/productization (runtime path hardening + deterministic envelope + tenant guard).
- Wave 2: UI search surface and persisted state restore bound to contract.
- Wave 3: deterministic acceptance suite and verification ledger updates.
- Wave 4: final docs/runbook for repeatable local runtime validation.

## Validation Architecture

- Dimension A: Runtime source-of-truth check (OpenSearch-only query path, no fallback payload seams).
- Dimension B: Tenant isolation check (scope injection + deterministic 403 denial envelope).
- Dimension C: Contract stability check (fixed success/error envelopes and schema_version assertion).
- Dimension D: UX determinism check (explicit execute model, pagination reset behavior, stable error rendering).
- Dimension E: Acceptance determinism check (seeded query correctness, pagination non-overlap, required field contract assertions).

## Sources

- `.planning/ROADMAP.md` (Phase 10 goal, requirements intent, success criteria)
- `.planning/REQUIREMENTS.md` (SRCH-01 and SRCH-03 traceability)
- `.planning/STATE.md` (tenant scoping and deterministic error decisions)
- `.planning/phases/10-search-productization-e2e-real-ui-real-api-opensearch/10-CONTEXT.md` (locked implementation decisions)
- `.planning/phases/09-product-runtime-hardening/09-RESEARCH.md` (runtime hardening and anti-fallback patterns)

## Metadata

**Research date:** 2026-02-27
**Valid until:** 2026-03-29
