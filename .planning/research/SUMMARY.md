# Project Research Summary

**Project:** Enterprise SIEM Platform
**Domain:** Self-hosted multi-tenant enterprise SIEM for MSSP operations
**Researched:** 2026-02-26
**Confidence:** MEDIUM

## Executive Summary

This project is an MSSP-first enterprise SIEM platform where product credibility depends on reliable multi-source ingestion, consistent normalization, fast tenant-safe investigation, and explainable detections. Research across stack, features, architecture, and pitfalls converges on a shared-cluster v1 strategy with strict logical isolation instead of early per-tenant physical clusters.

The recommended approach is a replayable streaming core on Kubernetes: ingest and normalize through Kafka + Data Prepper, store/search in OpenSearch with lifecycle management, run stateful correlation with Redis-backed hot state, and keep control-plane metadata relational in PostgreSQL. Build order should follow dependency gravity: tenant isolation first, then ingestion/normalization, then search/query safety, then correlation/alerts, then analyst workflows and bounded AI assist, then scale/compliance hardening.

Main risks are cross-tenant leakage, silent ingestion loss, schema/mapping drift, and detection correctness failures under late/out-of-order events. Mitigation requires policy tests for effective permissions, stage-by-stage lineage and loss accounting, strict schema contracts, event-time correlation semantics, and replay/failure drills before broad rollout.

## Key Findings

### Quick Display One-Liners

- Stack: `Kubernetes + Kafka + Data Prepper + OpenSearch + Redis + Flink + PostgreSQL` is the most defensible self-hosted SIEM baseline for MSSP v1.
- Table stakes: reliable ingest/normalize/search/detect/case workflows with strict RBAC + tenant isolation are mandatory for enterprise credibility.
- Critical pitfall: Dashboards tenancy/workspaces do not provide data isolation; enforce FGAC (`index + DLS/FLS`) and tenant-scoped API boundaries.

### Recommended Stack

Research in [`STACK.md`](./STACK.md) supports a proven control/data plane split with Kafka as replay ledger and OpenSearch as search plane, using Redis only for bounded reconstructable hot state. This stack is standard for high-throughput SIEM patterns and aligns with the 50k EPS monocluster target while keeping an upgrade path to multi-cluster later.

Core technologies:
- Kubernetes: service orchestration and scaling boundary for all SIEM components.
- OpenSearch: multi-tenant searchable store for normalized telemetry, alerts, and investigator workflows.
- Kafka: durable event backbone for replay, backpressure handling, and decoupled processing.
- Redis: low-latency suppression/dedupe/counter state for correlation and alert workflows.
- PostgreSQL: transactional control-plane metadata (tenants, users, cases, rule metadata).

### Expected Features

[`FEATURES.md`](./FEATURES.md) shows that v1 must prioritize reliability and analyst throughput over breadth. Table-stakes features dominate launch scope; differentiators should be targeted and bounded.

Must have (table stakes):
- Multi-source ingestion plus canonical normalization/enrichment.
- Fast investigation search/pivots with alert triage and basic case lifecycle.
- Detection rules/correlation with RBAC, tenant isolation, and audit logging.

Should have (competitive):
- Explainable multi-event correlation timelines.
- Deterministic ingest reliability SLOs at monocluster target.
- Evidence-grounded AI incident summary with next-step suggestions.

Defer (v2+):
- Full SOAR/playbook orchestration.
- Dedicated per-tenant clusters as default operating mode.
- Native deep packet/NDR parity.

### Architecture Approach

[`ARCHITECTURE.md`](./ARCHITECTURE.md) recommends a tenant-scoped shared cluster architecture with a replayable ingestion core and separate detect vs investigate planes to preserve detection latency under UI/reporting load.

Major components:
1. Ingest + Normalize Plane: ingest gateway, Kafka topics, Data Prepper pipelines, DLQ/replayer.
2. Data + Detection Plane: OpenSearch data streams, correlator, Redis hot state, alert outputs.
3. Control + Experience Plane: tenant/authz service, rule/pack manager, query API, alert/case API, dashboards.

### Critical Pitfalls

Top risks from [`PITFALLS.md`](./PITFALLS.md):

1. **UI tenancy mistaken for data isolation** - enforce FGAC boundaries (`index + DLS/FLS`) with cross-tenant authorization tests.
2. **Normalization and mapping debt** - require canonical fields, strict templates, and field budgets before source expansion.
3. **Silent ingestion/data quality loss** - use DLQ, stage reconciliation, and lineage IDs with SLO alerts.
4. **Correlation correctness drift** - use event-time windows, grace periods, and replay-safe idempotency.
5. **Rule rollout and retention mismatch** - stage rule deployments and validate lookback vs ISM retention matrix.

## Implications for Roadmap

Based on research, suggested phase structure:

### Phase 1: Tenant Isolation and Control-Plane Foundation
**Rationale:** Every downstream capability depends on secure tenant context and enforceable authorization.
**Delivers:** Tenant model, RBAC role model, DLS/FLS policy compiler, audit baseline, scoped service identities.
**Addresses:** Table-stakes access control, multi-tenant MSSP safety.
**Avoids:** Pitfall 1 (UI tenancy confusion), Pitfall 2 (role-composition leaks).

### Phase 2: Ingestion Spine and Normalization Contracts
**Rationale:** Detection and search quality are only as good as ingest reliability and schema discipline.
**Delivers:** Ingest gateway, Kafka topic strategy, Data Prepper pipelines, schema contract tests, DLQ + replay, lineage IDs.
**Uses:** Kafka, Data Prepper, OpenSearch templates, OTel/Fluent Bit ingestion path.
**Implements:** Replayable streaming core and normalization layer.
**Avoids:** Pitfall 3 (normalization debt), Pitfall 4 (mapping explosion), Pitfall 5 (silent loss).

### Phase 3: Tenant-Safe Search and Investigation Core
**Rationale:** Analyst value starts when normalized data is searchable with strict tenant safety and predictable latency.
**Delivers:** OpenSearch data streams, ISM hot/warm/cold policies, query API, dashboards tenancy wiring, query guardrails.
**Uses:** OpenSearch + Dashboards + tenant policy package.
**Implements:** Investigate plane with scoped query boundaries.
**Avoids:** Pitfall 9 early signals (noisy-neighbor collapse), retention blind spots from poor index lifecycle defaults.

### Phase 4: Correlation Correctness and Alert Pipeline
**Rationale:** Correlation should be introduced only after stable normalized streams and queryable evidence exist.
**Delivers:** Event-time correlator, suppression/dedupe state model, idempotent alert writes, notification routing.
**Uses:** Flink/internal stream processor, Redis hot state, Kafka normalized topics.
**Implements:** Detect plane with replay and late-event correctness.
**Avoids:** Pitfall 6 (Kafka semantics drift), Pitfall 7 (processing-time misses), Pitfall 8 (Redis durability misuse).

### Phase 5: Case Workflows, Detection Content Ops, and Bounded AI Assist
**Rationale:** Analyst workflow acceleration should follow stable alert contracts and evidence lineage.
**Delivers:** Alert-case lifecycle, rule-pack lifecycle (test/canary/promote), explainable timelines, AI summary + next-step suggestions with evidence links.
**Addresses:** Core MSSP workflow productivity and v1 differentiation.
**Avoids:** Pitfall 11 (untested rule-pack rollout), UX trust failures around unexplained suppression/correlation.

### Phase 6: Scale, Compliance, and Recovery Hardening
**Rationale:** Performance and resilience claims must be validated after feature planes are integrated.
**Delivers:** 50k EPS burn tests, tenant-skew load tests, retention/lookback validation, snapshot/restore drills, lineage-based incident drills, ISO 27001 readiness controls.
**Addresses:** Procurement and operational trust requirements.
**Avoids:** Pitfall 10 (retention mismatch), Pitfall 12 (missing lineage/SLO instrumentation).

### Phase Ordering Rationale

- Access control and tenant context are a hard prerequisite for safe ingestion, search, and analyst workflows in shared-cluster MSSP mode.
- Ingestion and normalization precede detection because rule quality collapses when canonical fields and replay guarantees are weak.
- Search/investigation core is placed before advanced correlation to provide observability and validation surface for event quality and latency.
- Correlation is introduced before AI/case optimization so analyst-assist outputs can be evidence-grounded and explainable.
- Hardening is last because credible scale/compliance claims depend on the integrated behavior of all prior phases.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 2:** Connector-by-connector parser contracts and source-specific failure semantics.
- **Phase 4:** Event-time/watermark strategy and replay correctness at target EPS under tenant skew.
- **Phase 5:** AI model selection, hallucination guardrails, and tenant-safe evidence-citation policy.
- **Phase 6:** Capacity model calibration (event-size distribution, query concurrency, shard strategy) and DR RTO/RPO targets.

Phases with standard patterns (skip dedicated research-phase):
- **Phase 1:** Tenant RBAC/FGAC patterns are well-documented in OpenSearch security docs.
- **Phase 3:** Data streams + ISM + tenant-scoped query APIs follow established OpenSearch patterns.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Versions and roles are verified against official release/docs and align with SIEM norms. |
| Features | MEDIUM-HIGH | Strong market pattern agreement; tenant-specific prioritization still requires customer validation. |
| Architecture | MEDIUM | Strong pattern fit, but throughput and latency targets are still inference-driven until benchmarked. |
| Pitfalls | HIGH | Risks are recurring in official docs and operational experience patterns for this stack. |
| Phase ordering | MEDIUM-HIGH | Dependency chain is coherent, but execution complexity may shift based on connector scope. |

**Overall confidence:** MEDIUM

### Gaps to Address

- Connector priority and source mix are not frozen: define v1 connector list with EPS share assumptions before phase planning.
- 50k EPS is a target, not proven: run staged load tests with realistic event-size and query-concurrency profiles.
- Detection quality baselines are missing: build replay/backtest datasets with labeled outcomes per rule family.
- Retention policy is not tied to rule lookback yet: create explicit lookback-vs-tier matrix before ISM lock-in.
- AI assist governance is unresolved: define evidence requirements, PII handling, and fallback behavior for low-confidence outputs.
- Kafka 4.2 adoption timing is open: pin 4.1.1 initially and plan explicit upgrade validation criteria.

## Sources

### Primary (HIGH confidence)

- [`STACK.md`](./STACK.md) - stack decision, versions, compatibility, and alternatives.
- [`FEATURES.md`](./FEATURES.md) - table-stakes vs differentiator feature landscape and dependencies.
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) - component boundaries, data flow, and build-order dependencies.
- [`PITFALLS.md`](./PITFALLS.md) - failure modes, warning signs, and prevention-by-phase mapping.
- [`PROJECT.md`](../PROJECT.md) - project scope, constraints, and v1 intent.

### Secondary (MEDIUM confidence)

- OpenSearch docs set (security/DLS-FLS/data streams/ISM/Data Prepper) cited in research files.
- Apache Kafka docs (design, producer/consumer semantics, Streams time behavior) cited in research files.
- Redis docs (persistence, eviction, Pub/Sub vs Streams semantics) cited in research files.
- Competitor documentation (Splunk ES, Microsoft Sentinel, Elastic Security) synthesized in feature research.

### Tertiary (LOW confidence)

- Throughput inference assumptions (for example average event-size based ingress math) pending environment-specific validation.

---
*Research completed: 2026-02-26*
*Ready for roadmap: yes*
