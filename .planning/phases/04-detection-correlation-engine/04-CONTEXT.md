# Phase 4: Detection & Correlation Engine - Context

**Gathered:** 2026-02-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 4 delivers rule lifecycle management, event-time correlation, dedupe/suppression behavior, rule-pack version control, and explainable alerts with linked evidence artifacts for analysts.

</domain>

<decisions>
## Implementation Decisions

### Rule Lifecycle
- Rule creation/edit flow defaults to `draft`; activation is always explicit.
- Every rule change creates a mandatory new rule version with history retained.
- Activation requires syntax validation plus minimum dry-run against recent sample data.
- Deactivation is immediate while preserving full state/history for future reactivation.

### Correlation Semantics
- Correlation model is event-time based with watermark handling for late/out-of-order events.
- Default lateness tolerance is a global fixed window (platform-configurable, not per-rule in v1).
- Events arriving beyond watermark do not count for match; system records explicit discard reason + metric.
- v1 correlation supports ordered sequences plus count/threshold patterns (no complex graph joins).

### Dedupe and Suppression
- Primary dedupe key uses: `rule_id + tenant + entity_key + time_bucket`.
- Suppression window defaults to 15 minutes globally and is platform-configurable.
- Suppressed matches do not create new alerts; instead increment counters and retain references.
- Reopen/escalation within suppression occurs only when severity increases or critical context changes.

### Explainability and Evidence
- Each alert explains trigger via rule metadata + matched conditions + step-wise sequence summary.
- Evidence view includes source event list with timestamp/entity and deep link back to filtered search.
- Evidence detail defaults to compact summary with expandable deeper detail.
- Alert metadata must include `rule_pack`, `rule_version`, `correlation_run_id`, and evaluation timestamp.

### Claude's Discretion
- Internal schema and storage model for correlation state snapshots.
- UI micro-interaction details for explanation/evidence panels.
- Internal optimizer choices for correlation runtime execution path.

</decisions>

<specifics>
## Specific Ideas

- Prioritize deterministic and auditable behavior over flexible per-rule tuning in v1.
- Ensure analysts can understand alert causality quickly without leaving the alert context.

</specifics>

<deferred>
## Deferred Ideas

- Per-rule lateness/suppression tuning from day 1.
- Complex graph-style multi-join correlation semantics in v1.

</deferred>

---

*Phase: 04-detection-correlation-engine*
*Context gathered: 2026-02-27*
