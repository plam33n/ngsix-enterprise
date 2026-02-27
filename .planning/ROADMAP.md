# Roadmap: Enterprise SIEM Platform

## Overview

Build a self-hosted, multi-tenant MSSP SIEM in vertical phases: secure tenant foundation, reliable ingest/normalize pipeline, tenant-safe search workflows, correlation-driven detections, analyst case workflows with bounded AI assist, then reliability/compliance hardening.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Tenant & Access Foundation** - Establish tenant model, RBAC, isolation enforcement, and audit baseline.
- [x] **Phase 2: Ingestion & Normalization Foundation** - Build replayable ingest spine and canonical event mapping.
- [x] **Phase 3: Search & Investigation Experience** - Deliver tenant-safe search, pivots, and personalized investigation UX. (completed 2026-02-27)
- [x] **Phase 4: Detection & Correlation Engine** - Enable event-time correlation, dedupe/suppression, and explainable alerts. (completed 2026-02-27)
- [x] **Phase 5: Alert Triage, Case Workflow & AI Assist** - Operationalize alert queue, case lifecycle, and grounded AI guidance. (completed 2026-02-27)
- [x] **Phase 6: Reliability & Compliance Hardening** - Validate SLOs, loss visibility, and ISO 27001-aligned evidence posture. (completed 2026-02-27)
- [x] **Phase 7: Human Validation & E2E Sign-off** - Close human-needed UX/runtime validations for search and detection analyst flows. (completed 2026-02-27)
- [x] **Phase 8: Local Runtime Bootstrap & Release Hygiene** - Add runnable local stack bootstrap and finalize roadmap/doc consistency for milestone closure. (completed 2026-02-27 after gap closure 08-05/08-06)
- [x] **Phase 9: Product Runtime Hardening** - Convert validation runtime into a production-like SIEM runtime with real UI state, real service dependencies, and reproducible end-to-end flows. (completed 2026-02-27)
- [x] **Phase 10: Search Productization E2E (real UI + real API + OpenSearch)** - Implement product-grade Search E2E and remove runtime simplifications from search UI/API paths. (completed 2026-02-27)

## Phase Details

### Phase 1: Tenant & Access Foundation
**Goal**: Users operate in strictly isolated tenant boundaries with role-based access and auditable changes.
**Depends on**: Nothing (first phase)
**Requirements**: TEN-01, TEN-02, TEN-03, TEN-04
**Success Criteria** (what must be TRUE):
  1. Security admin creates multiple customer tenants in one shared deployment and sees each tenant as a separately manageable boundary.
  2. Security admin assigns tenant-scoped roles to users and those users immediately receive role-appropriate access.
  3. Analyst attempts cross-tenant queries and only receives authorized-tenant data at query time.
  4. Auditor reviews immutable logs for access/config changes and can export the audit record set.
**Plans**: 7 plans

Plans:
- [x] 01-01-PLAN.md - Tenant lifecycle, membership model, and fixed-role authorization baseline
- [x] 01-02-PLAN.md - Query-time tenant isolation and explicit one-tenant-at-a-time context switching
- [x] 01-03-PLAN.md - Immutable audit log pipeline and role-scoped JSONL/CSV export
- [x] 01-04-PLAN.md - Runtime tenant-control API wiring with Postgres-backed persistence
- [x] 01-05-PLAN.md - Strict tenant-context enforcement and missing-context query rejection
- [x] 01-06-PLAN.md - Shared suspended-tenant write guards for ingest and rule mutation paths
- [x] 01-07-PLAN.md - Runtime audit producer wiring and OpenSearch append-only persistence

### Phase 2: Ingestion & Normalization Foundation
**Goal**: Raw security telemetry is ingested, normalized, recoverable, and measurable.
**Depends on**: Phase 1
**Requirements**: ING-01, ING-02, ING-03, ING-04, ING-05
**Success Criteria** (what must be TRUE):
  1. Security admin ingests priority raw logs (syslog, Windows, cloud audit) and sees source attribution per event.
  2. Security admin ingests EDR and cloud security events through the same pipeline without source collisions.
  3. Analyst queries ingested records and finds canonical normalized fields present on required mapped events.
  4. Operator sees invalid/failed events routed to dead-letter flow with explicit reason codes.
  5. Security admin replays previously failed ingestion after parser/mapping fix and observes successful recovery.
**Plans**: 5 plans

Plans:
- [x] 02-01-PLAN.md - Ingest contracts, tenant-scoped source onboarding, and gateway source attribution
- [x] 02-02-PLAN.md - Strict OCSF normalization gates, DLQ segmentation, retry policy, and source-quality auto-pause
- [x] 02-03-PLAN.md - Replay orchestrator with idempotent dedupe, pause/resume, and operator control routes
- [x] 02-04-PLAN.md - OpenSearch ingest templates and end-to-end ingest/DLQ/replay integration verification
- [x] 02-05-PLAN.md - Source-quality runtime wiring and operator alert visibility gap closure

### Phase 3: Search & Investigation Experience
**Goal**: Analysts can quickly investigate normalized data with tenant-safe search and personalized workflows.
**Depends on**: Phase 2
**Requirements**: SRCH-01, SRCH-02, SRCH-03, SRCH-04, SRCH-05
**Success Criteria** (what must be TRUE):
  1. Analyst runs event search and only sees normalized events within authorized tenant scope.
  2. Analyst pivots investigation by user, host, IP, process, rule, and case from search context.
  3. Analyst executes queries against hot (7d), warm (30d), and cold (90d) tiers according to configured retention policy.
  4. User saves personalized searches/views and reopens them with the same filters and layout.
  5. Analyst, lead, and manager each see role-based dashboards aligned to persona responsibilities.
**Plans**: 4 plans

Plans:
- [x] 03-01-PLAN.md - Tenant-safe search compiler, canonical scope alignment, and retention-tier routing foundation
- [x] 03-02-PLAN.md - Investigation pivots with ordered quick actions and context-preserving history
- [x] 03-03-PLAN.md - Shared role-dashboard shell with persona widget registry and tenant-safe aggregation API
- [x] 03-04-PLAN.md - Personal saved views persistence, scoped defaults, and search-state restore UX

### Phase 4: Detection & Correlation Engine
**Goal**: Detection engineers manage correlation content and analysts receive explainable high-signal alerts.
**Depends on**: Phase 3
**Requirements**: DET-01, DET-02, DET-03, DET-04, DET-05
**Success Criteria** (what must be TRUE):
  1. Detection engineer creates, edits, enables, and disables correlation rules with persisted rule state changes.
  2. Platform executes event-time correlation on normalized events and still matches valid late/out-of-order sequences.
  3. Alert stream shows deduplication/suppression behavior reducing duplicate alerts for repeated trigger patterns.
  4. Detection engineer manages versioned rule packs and can select active content versions.
  5. Analyst opens an alert and sees explainable correlation context plus linked evidence artifacts.
**Plans**: 4 plans

Plans:
- [x] 04-01-PLAN.md - Rule lifecycle and versioned rule-pack control plane with activation gates
- [x] 04-02-PLAN.md - Event-time correlator runtime with global watermark and late-event handling
- [x] 04-03-PLAN.md - Deterministic dedupe/suppression state and idempotent alert writes
- [x] 04-04-PLAN.md - Explainable alert detail contracts, evidence deep links, and analyst UI rendering

### Phase 5: Alert Triage, Case Workflow & AI Assist
**Goal**: Analysts triage alerts end-to-end through case workflows with bounded AI acceleration.
**Depends on**: Phase 4
**Requirements**: CASE-01, CASE-02, CASE-03, CASE-04, AI-01, AI-02, AI-03
**Success Criteria** (what must be TRUE):
  1. Analyst works from a prioritized alert queue showing ownership and status.
  2. Analyst converts alerts into cases and timeline evidence is retained through investigation lifecycle.
  3. Analyst assigns cases, adds notes, and transitions status; team lead can escalate across support tiers.
  4. Analyst requests AI incident summary and receives a grounded summary tied to case evidence.
  5. Analyst receives AI next-step suggestions where each suggestion references supporting events/artifacts.
**Plans**: 4 plans

Plans:
- [x] 05-01-PLAN.md - Case workflow foundation (schema, transition guards, and append-only timeline stores)
- [x] 05-02-PLAN.md - Prioritized alert queue, tenant-scoped filters, and explicit claim/status mutations
- [x] 05-03-PLAN.md - Alert-to-case conversion, case lifecycle routes, and analyst/team-lead workflow UI
- [x] 05-04-PLAN.md - Evidence-grounded AI summary/suggestions with versioned citations and UI diff view

### Phase 6: Reliability & Compliance Hardening
**Goal**: Platform behavior is measurable and auditable under target load and compliance expectations.
**Depends on**: Phase 5
**Requirements**: OPS-01, OPS-02, OPS-03
**Success Criteria** (what must be TRUE):
  1. Operator monitors ingestion completeness and loss by tenant/source with actionable gap visibility.
  2. Operator monitors correlation/alert latency against SLO targets at intended load.
  3. Auditor/operator exports audit-relevant records aligned to ISO 27001 control evidence needs.
**Plans**: 3 plans

Plans:
- [x] 06-01-PLAN.md - OPS-01 fixed-window ingestion completeness/loss SLI rollups and operator route contracts
- [x] 06-02-PLAN.md - OPS-02 latency SLO evaluator, deterministic alert-state transitions, and target-load gate artifacts
- [x] 06-03-PLAN.md - OPS-03 signed ISO evidence package exports with hash-chain custody and retention policy artifacts

### Phase 7: Human Validation & E2E Sign-off
**Goal**: Convert remaining human-needed verifications into explicit validated outcomes for milestone confidence.
**Depends on**: Phase 6
**Requirements**: SRCH-01, SRCH-02, SRCH-03, SRCH-04, SRCH-05, DET-03, DET-05
**Gap Closure:** Resolves audit tech-debt items for phase 03/04 human validation coverage.
**Success Criteria** (what must be TRUE):
  1. Search/investigation UX flows are manually validated with recorded pass/fail evidence.
  2. Detection alert-detail UX and prod-like idempotency checks are executed with explicit outcomes.
  3. Any residual validation failures are converted into structured gap closure plans.
**Plans**: 4 plans

Plans:
- [x] 07-01-PLAN.md - Preflight baseline reconciliation plus deterministic search/dashboard validation matrix and environment scripts
- [x] 07-02-PLAN.md - Detection/alert-detail/dedupe human validation execution, evidence indexing, and sign-off decision gate
- [x] 07-03-PLAN.md - SRCH execution evidence closure and unified SRCH+DET artifact integrity restoration
- [x] 07-04-PLAN.md - Final phase sign-off rerun and closure confirmation

### Phase 8: Local Runtime Bootstrap & Release Hygiene
**Goal**: Provide a runnable local stack and final documentation hygiene for real end-to-end milestone checks.
**Depends on**: Phase 7
**Requirements**: OPS-03
**Gap Closure:** Resolves audit/documentation debt and local runtime bootstrap concerns before milestone archive.
**Success Criteria** (what must be TRUE):
  1. Developers can start a local stack with one documented command path.
  2. Frontend runtime shell is launchable for manual validation against local services.
  3. Roadmap and planning documentation are internally consistent for archive readiness.
**Plans**: 6 plans

Plans:
- [x] 08-01-PLAN.md - Canonical docker compose bootstrap contract with single wrapper command and deterministic seed/reset dataset flow
- [x] 08-02-PLAN.md - Live-service frontend smoke path plus release hygiene consistency and verification evidence gates
- [x] 08-03-PLAN.md - Runtime bootstrap recovery via runtime-valid Kafka/Zookeeper and healthy compose checks
- [x] 08-04-PLAN.md - Live frontend smoke rerun and verification ledger closure
- [x] 08-05-PLAN.md - STACK.md baseline alignment matrix plus compose/runtime reconciliation with explicit approved deltas
- [x] 08-06-PLAN.md - Real frontend runtime shell wiring and placeholder-proof smoke/verification gates

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 1.1 -> 1.2 -> 2 -> 2.1 -> 3

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Tenant & Access Foundation | 7/7 | Complete    | 2026-02-26 |
| 2. Ingestion & Normalization Foundation | 5/5 | Complete    | 2026-02-26 |
| 3. Search & Investigation Experience | 4/4 | Complete    | 2026-02-27 |
| 4. Detection & Correlation Engine | 4/4 | Complete    | 2026-02-27 |
| 5. Alert Triage, Case Workflow & AI Assist | 6/6 | Complete    | 2026-02-27 |
| 6. Reliability & Compliance Hardening | 3/3 | Complete    | 2026-02-27 |
| 7. Human Validation & E2E Sign-off | 4/4 | Complete    | 2026-02-27 |
| 8. Local Runtime Bootstrap & Release Hygiene | 6/6 | Complete    | 2026-02-27 |
| 9. Product Runtime Hardening | 4/4 | Complete    | 2026-02-27 |
| 10. Search Productization E2E (real UI + real API + OpenSearch) | 3/3 | Complete    | 2026-02-27 |

### Phase 9: Product Runtime Hardening

**Goal:** Convert validation runtime into a production-like SIEM runtime.
**Requirements Intent**:
- UI real for search, alerts, and cases with persisted state.
- APIs wired to OpenSearch/Postgres/Redis/Kafka (no hardcoded data).
- Runtime auth + tenant context enforcement end-to-end.
- E2E flow reproducible: raw ingest -> normalization -> search -> alert -> case.
**Depends on:** Phase 8
**Plans:** 4 plans
**Success Criteria** (what must be TRUE):
  1. A browser session creates a saved search, alert filter, and case update, then restarts the web app and still reads the same state from persistent storage.
  2. Search, alert, and case API routes return data sourced from OpenSearch/Postgres/Redis/Kafka-backed runtime paths, and automated checks fail if mock fixtures or hardcoded payloads are used.
  3. Every runtime request is rejected without valid auth and tenant context, and authorized requests are tenant-scoped with cross-tenant access attempts returning deterministic authorization errors.
  4. Given a fixed seed dataset and documented command sequence, the same E2E run consistently produces: ingest accepted, events normalized, searchable records present, at least one alert generated, and at least one case created from that alert.
  5. The end-to-end verification command emits an artifact set (logs + IDs/timestamps) that proves the ingest -> normalize -> search -> alert -> case chain for milestone acceptance.

Plans:
- [x] 09-01-PLAN.md - Runtime route anti-mock guards and adapter-path hardening checks
- [x] 09-02-PLAN.md - Persisted runtime analyst workflow state with restart durability checks
- [x] 09-03-PLAN.md - Centralized auth and tenant policy enforcement confirmation across runtime APIs
- [x] 09-04-PLAN.md - Canonical deterministic runtime E2E command and acceptance artifact bundle

### Phase 10: Search Productization E2E (real UI + real API + OpenSearch)

**Goal:** Implement product-grade Search E2E and remove runtime simplifications from search UI/API paths.
**Requirements Intent**:
- Real web search UI with filters, result table, pagination, and deterministic error states.
- Query API wired to real OpenSearch indexes only (no hardcoded/runtime fallback).
- Tenant-safe enforcement and deterministic errors preserved across query execution.
- Deterministic acceptance checks for query correctness, pagination non-overlap, and response field contract.
**Requirements**: SRCH-01, SRCH-03
**Depends on:** Phase 9
**Plans:** 3 plans
**Success Criteria** (what must be TRUE):
  1. Search UI supports filter editing, result table rendering, pagination controls, and deterministic user-visible error states under invalid query/runtime failure conditions.
  2. Search query API reads from configured OpenSearch indexes and fails deterministically when index dependencies are unavailable or misconfigured; no runtime fallback payload path exists.
  3. Tenant context enforcement remains strict and cross-tenant access attempts fail with deterministic authorization envelopes.
  4. Deterministic acceptance checks validate query correctness against seeded fixtures, prove pagination page non-overlap, and assert response field-contract stability for required fields.

Plans:
- [x] 10-01-PLAN.md - Harden backend search runtime path (OpenSearch-only, deterministic envelope/error contracts, strict tenant guards)
- [x] 10-02-PLAN.md - Deliver product-grade web search state/client model with explicit execute and deterministic pagination/error behavior
- [x] 10-03-PLAN.md - Add deterministic fixtures plus integration/e2e acceptance checks for query correctness and page non-overlap

---
*Last updated: 2026-02-27 after Phase 10 completion*
