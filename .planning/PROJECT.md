# Enterprise SIEM Platform

## What This Is

An enterprise SIEM platform for MSSPs managing multiple customer environments, built around OpenSearch, Kafka, Redis, and a dedicated correlator. It ingests raw security telemetry, normalizes and maps events, and enables fast search, rule management, and alert handling from a personalized frontend. The v1 focus is reliable ingestion/search foundations plus high-value correlation and investigation workflows.

## Core Value

Ingest and normalize high-volume raw security events reliably so analysts can search everything and operate effective rules/alerts on top.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Ingest raw events and transform them into normalized, mapped events
- [ ] Provide searchable access to normalized events across tenant data boundaries
- [ ] Support correlation rules engine and detection content/rule packs
- [ ] Provide alert/case workflows with investigation timeline for analysts
- [ ] Deliver AI-assisted incident summaries and next-step suggestions

### Out of Scope

- SOAR/playbooks — deferred until core SIEM workflows are stable
- Multi-cluster deployment — deferred after monocluster scale target is proven
- External ticketing integrations (Jira/ServiceNow) — deferred to later integration phase

## Context

- Primary customer model is MSSP multi-tenant operations.
- Tenant strategy for v1 is shared cluster with logical isolation.
- Planned data stack: OpenSearch, Kafka, Redis, and internal correlator services.
- Personalized frontend includes role-based dashboards and per-user saved views/queries.
- Case management in v1 is basic lifecycle with escalation support.
- Retention target defaults: hot 7 days, warm 30 days, cold 90 days, configurable.

## Constraints

- **Compliance**: ISO 27001 alignment — required for enterprise trust and procurement readiness
- **Scale**: 50k EPS monocluster target, path to 200k EPS multicluster — required to support MSSP growth
- **Deployment**: Self-hosted — required by initial customer operating model
- **Timeline**: ASAP — prioritize shortest path to usable v1 core

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Target user is MSSP (multi-tenant) | Product must serve providers managing many customers | — Pending |
| Core v1 value prioritizes ingestion/search reliability | Correlation quality depends on trustworthy normalized data | — Pending |
| Initial ingestion scope includes logs + EDR + cloud security events | Broader detection signal coverage is required in v1 | — Pending |
| Multi-tenancy via shared cluster with logical isolation | Faster delivery and lower initial ops complexity than full dedicated clusters | — Pending |
| AI in v1 starts with investigation assistance (summaries + next steps) | High analyst leverage with bounded implementation scope | — Pending |

---
*Last updated: 2026-02-26 after initialization*
