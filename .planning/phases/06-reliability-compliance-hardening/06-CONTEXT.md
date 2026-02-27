# Phase 6: Reliability & Compliance Hardening - Context

**Gathered:** 2026-02-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 6 delivers measurable reliability and ISO 27001-aligned evidence posture for the SIEM platform: ingestion completeness/loss visibility, correlation/alert latency SLO monitoring at target load, and auditor-ready exportable evidence.

</domain>

<decisions>
## Implementation Decisions

### SLO Model and Metrics
- Coverage is v1-complete for reliability signals: `events_in`, `parsed_ok`, `normalized_ok`, `dlq`, `replayed`, and `dropped`.
- SLI windows are fixed to `1m` and `5m` for operational control, plus `1h` for trend visibility.
- Ingest error budget (OPS-01) is fixed to `loss <= 0.1%` per tenant/source on the 5-minute window.
- Correlation/alert latency SLO (OPS-02) is fixed to `p95 <= 120s` and `p99 <= 300s`.

### Operational Alert Policy
- Alerting levels are fixed to two operational severities: `warning` at 70% threshold consumption and `critical` at 100%.
- Trigger condition requires 2 consecutive violating windows before raising operational alerts.
- Escalation policy is fixed: `warning` routes to ops channel; `critical` routes to on-call and opens an incident automatically.
- Recovery policy is fixed: auto-resolve only after 3 healthy windows and emit a deterministic closure event.

### ISO 27001 Evidence and Exports
- Minimum v1 evidence package is fixed: access/config audit trail, incident log, export job history, and chain-of-custody metadata.
- Export format is fixed to signed `JSONL` plus derived `CSV` for human auditor review.
- Evidence retention baseline is fixed to 365 days online with configurable archive policy.
- Immutability posture is fixed to logical write-once semantics: append-only records plus per-batch hash chain.

### Load Validation and Approval Gates
- Base load scenario is fixed to monocluster `50k EPS` sustained for 30 minutes.
- Stress scenario is fixed to `60k EPS` (20% above target) for 10 minutes without critical-loss breach.
- Phase approval gate is strict-and-combined: ingest SLO + latency SLO + exportable evidence must pass in the same validation run.
- Gate failure handling is fixed: block phase closure and create explicit gap-closure work.

### Claude's Discretion
- Exact metric names/labels in storage and dashboard schemas.
- Internal alert routing implementation details (channel adapters, notifier internals).
- Specific report layout for evidence exports, as long as required evidence content remains complete.

</decisions>

<specifics>
## Specific Ideas

- Keep deterministic operational semantics end-to-end: fixed thresholds, fixed consecutive-window logic, fixed closure criteria, and stable error/event contracts.
- Preserve tenant/source level observability granularity in reliability metrics to avoid platform-only blind spots.

</specifics>

<deferred>
## Deferred Ideas

- Multi-cluster reliability validation and dedicated per-tenant cluster SLO envelopes remain deferred to future phases.
- Full SOAR/playbook automation and external ticketing synchronization remain out of scope for this phase.

</deferred>

---

*Phase: 06-reliability-compliance-hardening*
*Context gathered: 2026-02-27*
