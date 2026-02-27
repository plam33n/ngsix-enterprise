# Phase 8: Local Runtime Bootstrap & Release Hygiene - Context

**Gathered:** 2026-02-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 8 delivers a truly runnable local SIEM stack and release-hygiene closure: one official bootstrap path, deterministic seed/reset flows, frontend runtime smoke validation over live services, and planning-document consistency gates required before milestone re-audit.

</domain>

<decisions>
## Implementation Decisions

### Local Stack Bootstrap
- Official orchestration path is `docker compose` as the primary and single authoritative runtime substrate.
- Minimum mandatory stack includes: OpenSearch, Postgres, Kafka, Redis, API services, and web frontend runtime.
- Startup UX must be a stable wrapper command (`make up` or `scripts/dev-up`) rather than ad-hoc multi-command invocation.
- "Stack up" definition is strict: all service healthchecks passing plus aggregated smoke endpoint verification.

### Frontend Runtime Minimum Validation
- Frontend minimum surface for sign-off is fixed: shell, tenant switcher, search, alert detail, and case panel.
- Frontend success requires an actually navigable end-to-end flow against seeded live services.
- Validation mode is hybrid: semiautomated smoke script plus short explicit manual checklist.
- Critical views must enforce explicit `loading/empty/error` states; placeholders are not acceptable for sign-off.

### Seed and Reset Strategy
- Seed model is fixed to versioned deterministic fixtures.
- Seed coverage must include: tenants, ingest normal + DLQ, alerts, cases, AI outputs, and audit evidence.
- Reset policy is fixed to one deterministic full-reset script between runs.
- Every run must stamp dataset version metadata for traceability/reproducibility.

### Release Hygiene and Closure Gates
- Phase 8 close gate is combined: stack-up + E2E smoke + planning/doc consistency all green.
- Required release artifacts: bootstrap runbook, troubleshooting guide, release checklist, and run evidence output.
- Consistency gate is strict across ROADMAP, STATE, REQUIREMENTS, and VERIFICATION (no contradictions allowed).
- Gate failure policy is strict: block closure and auto-create structured gap input.

### Claude's Discretion
- Exact wrapper command naming (`make up` vs script alias) as long as one canonical path is documented and enforced.
- Detailed formatting/layout of runbook/checklist documents.
- Specific smoke-script implementation style, provided it covers locked critical flow checks.

</decisions>

<specifics>
## Specific Ideas

- Keep the bootstrap flow opinionated and deterministic to remove ambiguity at checkpoint approval time.
- Treat phase 8 outputs as the operational bridge between test-only confidence and real runnable confidence.
- Preserve auditable run metadata (dataset version + run timestamp + smoke result) for milestone closure evidence.

</specifics>

<deferred>
## Deferred Ideas

- Multi-cluster bootstrap and distributed topology orchestration are deferred beyond this phase.
- Full browser-E2E automation suite remains deferred; this phase focuses on bootstrap + smoke + manual sign-off readiness.

</deferred>

---

*Phase: 08-local-runtime-bootstrap-release-hygiene*
*Context gathered: 2026-02-27*
