# Phase 9: Product Runtime Hardening - Research

**Researched:** 2026-02-27
**Domain:** Production-like runtime hardening for persisted web state, real datastore APIs, strict auth/tenant enforcement, and deterministic E2E evidence
**Confidence:** HIGH

<phase_requirements>
## Phase Requirements Intent

- UI paths for search, alerts, and cases must read/write persisted state and survive app restart.
- API routes must execute through OpenSearch/Postgres/Redis/Kafka runtime paths only; fixture or hardcoded payload fallbacks must fail checks.
- All runtime requests must enforce auth plus tenant context; cross-tenant attempts must fail deterministically.
- E2E command must produce deterministic ingest -> normalize -> search -> alert -> case outcomes on fixed seed data.
- Verification must emit artifact evidence (logs + IDs + timestamps) proving full chain execution.
</phase_requirements>

## Summary

Phase 9 should be planned as runtime conversion and guardrail hardening, not UI feature expansion. The key move is replacing any local/mock in-memory seams with runtime-wired adapters plus contract checks that fail closed when runtime dependencies are absent.

The safest rollout is a four-stream plan: (1) persistence for analyst-facing web state, (2) runtime API/data-path hardening with anti-mock guards, (3) centralized auth+tenant policy enforcement, and (4) deterministic E2E orchestration and evidence emission.

## Architecture Patterns

### Pattern 1: Runtime-only service adapters
Define explicit runtime adapter boundaries for search/alerts/cases and fail startup when runtime adapters are missing.

### Pattern 2: Policy middleware at server edge
Enforce auth and tenant context in one shared gate used by all runtime routes, returning stable error codes for missing or unauthorized tenant scope.

### Pattern 3: Deterministic E2E harness with fixed seed metadata
Run one canonical command that resets to known seed version, executes ingest->normalize->search->alert->case flow, and writes immutable evidence artifacts.

### Pattern 4: Anti-mock regression checks
Add static and runtime tests that fail when mock fixture modules or hardcoded route payloads are reachable in runtime execution paths.

## Risks and Mitigations

1. Hidden fallback behavior still serving mock payloads.
- Mitigation: route-level integration tests plus grep-based guard checks in CI for banned fixture imports under runtime modules.

2. Tenant scope bypass via optional query fields.
- Mitigation: server-side tenant filter injection as non-optional rewrite step with explicit rejection of tenant overrides.

3. Non-deterministic E2E run outputs.
- Mitigation: fixed fixture version, stable sort keys, and run manifest with IDs/timestamps generated from reproducible sequence.

## Plan Recommendations

- Keep plans small and dependency-ordered: runtime data paths first, then policy unification, then E2E orchestration and evidence.
- Use wave parallelism only where write surfaces do not collide.
- Include must_haves that map directly to the five phase success criteria.

## Validation Architecture

- Dimension A: Runtime truth path check (no hardcoded/mock fallback in runtime routes)
- Dimension B: Auth and tenant isolation check (401/403 deterministic responses)
- Dimension C: Persistence durability check (restart-safe web/session state)
- Dimension D: End-to-end deterministic flow check (ingest->normalize->search->alert->case)
- Dimension E: Artifact completeness check (logs, IDs, timestamps, seed version)

## Sources

- `.planning/ROADMAP.md` (Phase 9 goal, intent, and success criteria)
- `.planning/REQUIREMENTS.md` (v1 requirement baseline and traceability)
- `.planning/STATE.md` (existing runtime and tenant-scoping decisions)
- `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-RESEARCH.md` (bootstrap and determinism constraints from prior phase)

## Metadata

**Research date:** 2026-02-27
**Valid until:** 2026-03-29
