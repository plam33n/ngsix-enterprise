# Requirements: Enterprise SIEM Platform

**Defined:** 2026-02-26
**Core Value:** Ingest and normalize high-volume raw security events reliably so analysts can search everything and operate effective rules/alerts on top.

## v1 Requirements

### Tenant & Access

- [x] **TEN-01**: Security admin can create and manage multiple customer tenants in a shared deployment.
- [x] **TEN-02**: Security admin can assign role-based permissions to users per tenant.
- [x] **TEN-03**: Analyst can only view data for authorized tenants, enforced at query time.
- [x] **TEN-04**: Auditor can review access and configuration changes with immutable audit logs.

### Ingestion & Normalization

- [x] **ING-01**: Security admin can ingest raw log events from priority sources (syslog/Windows/cloud audit) with source attribution.
- [x] **ING-02**: Security admin can ingest EDR and cloud security events into the same pipeline.
- [x] **ING-03**: Platform can transform raw events into normalized mapped events with required canonical fields.
- [x] **ING-04**: Platform can route invalid or failed events to a dead-letter path with reason codes.
- [x] **ING-05**: Security admin can replay failed ingestion data after parser or mapping fixes.

### Search & Investigation

- [x] **SRCH-01**: Analyst can search normalized events within authorized tenant scope.
- [x] **SRCH-02**: Analyst can pivot investigation by key entities (user, host, IP, process, rule, case).
- [x] **SRCH-03**: Analyst can query hot (7d), warm (30d), and cold (90d) retention tiers with configurable policies.
- [x] **SRCH-04**: User can save personalized searches and views for later reuse.
- [x] **SRCH-05**: Role-based dashboards are available for analyst, lead, and manager personas.

### Detection & Correlation

- [x] **DET-01**: Detection engineer can create, edit, enable, and disable correlation rules.
- [x] **DET-02**: Platform can execute event-time correlation across normalized events and handle out-of-order events.
- [x] **DET-03**: Platform can apply deduplication and suppression to reduce duplicate alerts.
- [x] **DET-04**: Detection engineer can manage versioned detection content/rule packs.
- [x] **DET-05**: Alert includes explainable correlation context and linked evidence.

### Alert Triage & Cases

- [x] **CASE-01**: Analyst can view a prioritized alert queue with ownership and status.
- [x] **CASE-02**: Analyst can convert alerts into cases and maintain investigation timeline evidence.
- [x] **CASE-03**: Analyst can assign cases, add notes, and track status transitions.
- [x] **CASE-04**: Team lead can escalate cases across support tiers.

### AI Investigation Assist

- [x] **AI-01**: Analyst can generate AI-assisted incident summary grounded in case evidence.
- [x] **AI-02**: Analyst can receive AI next-step suggestions linked to supporting events/artifacts.
- [x] **AI-03**: Platform can show evidence references used by AI outputs.

### Reliability & Compliance

- [x] **OPS-01**: Operator can monitor ingestion completeness and pipeline loss by tenant/source.
- [x] **OPS-02**: Operator can monitor alerting/correlation latency SLOs at target load.
- [x] **OPS-03**: Platform can retain and export audit-relevant records aligned to ISO 27001 controls.

## v2 Requirements

### Automation & Integrations

- **AUTO-01**: Analyst can run SOAR/playbook automations from alerts and cases.
- **AUTO-02**: Platform can synchronize incidents with external ticketing systems (Jira/ServiceNow).

### Scale Expansion

- **SCAL-01**: Operator can deploy and manage multi-cluster architecture.
- **SCAL-02**: Operator can move selected tenants to dedicated data-plane clusters.

### Advanced Detection Ops

- **DOPS-01**: Detection engineer can backtest rule packs on historical datasets before promotion.
- **DOPS-02**: Platform can provide detection performance/quality scorecards by tenant.

## Out of Scope

| Feature | Reason |
|---------|--------|
| Full SOAR/playbooks | Deferred to keep v1 focused on SIEM core reliability and analyst workflow |
| Multi-cluster deployment | Deferred until monocluster 50k EPS target is validated |
| Dedicated per-tenant clusters | Deferred until premium isolation demand and operational maturity are proven |
| External ticketing integrations | Deferred until core alert/case workflows are stable |
| Native deep packet/NDR stack | Not required for initial SIEM scope; integrate with external NDR sources later |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| TEN-01 | Phase 1: Tenant & Access Foundation | Complete |
| TEN-02 | Phase 1: Tenant & Access Foundation | Complete |
| TEN-03 | Phase 1: Tenant & Access Foundation | Complete |
| TEN-04 | Phase 1: Tenant & Access Foundation | Complete |
| ING-01 | Phase 2: Ingestion & Normalization Foundation | Complete |
| ING-02 | Phase 2: Ingestion & Normalization Foundation | Complete |
| ING-03 | Phase 2: Ingestion & Normalization Foundation | Complete |
| ING-04 | Phase 2: Ingestion & Normalization Foundation | Complete |
| ING-05 | Phase 2: Ingestion & Normalization Foundation | Complete |
| SRCH-01 | Phase 10: Search Productization E2E (real UI + real API + OpenSearch) | Complete |
| SRCH-02 | Phase 3: Search & Investigation Experience | Complete |
| SRCH-03 | Phase 10: Search Productization E2E (real UI + real API + OpenSearch) | Complete |
| SRCH-04 | Phase 3: Search & Investigation Experience | Complete |
| SRCH-05 | Phase 3: Search & Investigation Experience | Complete |
| DET-01 | Phase 4: Detection & Correlation Engine | Complete |
| DET-02 | Phase 4: Detection & Correlation Engine | Complete |
| DET-03 | Phase 4: Detection & Correlation Engine | Complete |
| DET-04 | Phase 4: Detection & Correlation Engine | Complete |
| DET-05 | Phase 4: Detection & Correlation Engine | Complete |
| CASE-01 | Phase 5: Alert Triage, Case Workflow & AI Assist | Complete |
| CASE-02 | Phase 5: Alert Triage, Case Workflow & AI Assist | Complete |
| CASE-03 | Phase 5: Alert Triage, Case Workflow & AI Assist | Complete |
| CASE-04 | Phase 5: Alert Triage, Case Workflow & AI Assist | Complete |
| AI-01 | Phase 5: Alert Triage, Case Workflow & AI Assist | Complete |
| AI-02 | Phase 5: Alert Triage, Case Workflow & AI Assist | Complete |
| AI-03 | Phase 5: Alert Triage, Case Workflow & AI Assist | Complete |
| OPS-01 | Phase 6: Reliability & Compliance Hardening | Complete |
| OPS-02 | Phase 6: Reliability & Compliance Hardening | Complete |
| OPS-03 | Phase 6: Reliability & Compliance Hardening | Complete |

**Coverage:**
- v1 requirements: 29 total
- Mapped to phases: 29
- Unmapped: 0

---
*Requirements defined: 2026-02-26*
*Last updated: 2026-02-27 after Phase 10 completion*
