# Phase 2: Ingestion & Normalization Foundation - Context

**Gathered:** 2026-02-26
**Status:** Ready for planning

<domain>
## Phase Boundary

Implement ingestion and normalization foundations so raw security telemetry can be onboarded, normalized into canonical events, recovered through DLQ/replay, and observed through measurable operator controls. Scope is limited to ingest/normalize/recovery behavior for Phase 2 requirements ING-01..ING-05.

</domain>

<decisions>
## Implementation Decisions

### Source Onboarding Policy
- Day-1 mandatory source set is: syslog, Windows event logs, cloud audit, and EDR.
- New source onboarding is gated by a per-source readiness checklist before tenant-wide enablement.
- Source enablement is tenant-specific (not global toggles).
- Source enable starts from "now" only (no automatic backfill at enable time).

### Normalization Strictness
- Normalization policy is strict global acceptance (`A`) with OCSF-aligned canonical schema baseline.
- Events missing required canonical fields are kept as raw, sent to DLQ, and tagged with explicit failure reason.
- Parser/schema evolution uses explicit versioning with compatibility gates before promotion.
- Versioning convention is semver (`major.minor.patch`).
- If source quality drops below threshold, detection for that source is auto-paused and operators are alerted.

### Failure Handling and DLQ Behavior
- Transient failures use exponential backoff with max 5 attempts, then DLQ.
- DLQ is segmented by error category (parse, schema, enrichment, transport).
- Reprocessing policy: automatic for transient errors, manual for parse/schema issues.
- Automatic transient replay window is 30 minutes.
- Poison events are marked after threshold 5 and excluded from auto-retry (manual-only recovery).

### Replay and Operator Controls
- Replay scope in v1 is tenant + source + time range.
- Maximum replay window per operation is 72 hours.
- Replay is idempotent with dedupe by event_id/fingerprint.
- Dedupe window is 7 days.
- Replay visibility must include stage progress and counts (read, reprocessed, failed, deduplicated).
- Replay supports pause/resume in v1.
- Replay concurrency is rate-limited: default 2 jobs global and 1 per tenant.

### Claude's Discretion
- Exact readiness checklist thresholds (for example pass-rate percentages) and alert trigger values.
- Exact operator UI wording/layout for replay progress and DLQ category views.
- Exact error taxonomy codes used across ingest, normalization, DLQ, and replay APIs.

</decisions>

<specifics>
## Specific Ideas

- Canonical normalization target is OCSF.
- ECS may be exposed as compatibility views/aliases for frontend/query interoperability, but canonical pipeline semantics remain OCSF-based.
- Prefer strict data quality from day one over permissive ingestion that hides schema problems.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 02-ingestion-normalization-foundation*
*Context gathered: 2026-02-26*
