# Phase 6: Reliability & Compliance Hardening - Research

**Researched:** 2026-02-27
**Domain:** SIEM reliability SLO instrumentation, alerting, and ISO 27001-aligned evidence exportability
**Confidence:** MEDIUM-HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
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

### Deferred Ideas (OUT OF SCOPE)
- Multi-cluster reliability validation and dedicated per-tenant cluster SLO envelopes remain deferred to future phases.
- Full SOAR/playbook automation and external ticketing synchronization remain out of scope for this phase.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| OPS-01 | Operator can monitor ingestion completeness and pipeline loss by tenant/source. | Tenant+source keyed SLI rollups on fixed windows (`1m`,`5m`,`1h`) with deterministic loss formula and 2-consecutive-window breach logic. |
| OPS-02 | Operator can monitor alerting/correlation latency SLOs at target load. | p95/p99 latency aggregations per window, load-test scenario at 50k/60k EPS, and alert lifecycle semantics (warning/critical/recovery). |
| OPS-03 | Platform can retain and export audit-relevant records aligned to ISO 27001 controls. | Append-only evidence records, signed JSONL + derived CSV exports, chain-of-custody hash chain, and 365-day retention with archive policy. |
</phase_requirements>

## Summary

Phase 6 should be planned as three tightly coupled workstreams: (1) reliability SLI data modeling and windowed computation, (2) deterministic operational alerting and closure semantics, and (3) evidence retention/export hardening for ISO-style audits. The existing codebase already uses deterministic contracts, append-only write intent (`op_type: create`), OpenSearch-backed storage, and route-level explicit error semantics; this phase should extend those patterns instead of introducing a new telemetry stack.

For OPS-01/OPS-02, use OpenSearch aggregations on event-time fields: `date_histogram` with `fixed_interval` for `1m/5m/1h` windows and `percentiles` for latency SLOs. For alerting, either implement existing in-service deterministic evaluators or use OpenSearch Alerting monitors (per-query/per-bucket) with explicit trigger logic; in either case, preserve fixed threshold + consecutive-window semantics from context decisions.

For OPS-03, keep audit evidence immutable in practice: append-only index strategy, signed JSONL exports, derived CSV for auditors, and export manifests containing hash chain links and signer metadata. This is enough to plan an auditor-ready v1 without overreaching into full compliance automation.

**Primary recommendation:** Plan Phase 6 around an OpenSearch-native SLI/evidence pipeline with deterministic state-machine alerting and cryptographically signed export artifacts.

## Standard Stack

### Core
| Library/Platform | Version | Purpose | Why Standard |
|------------------|---------|---------|--------------|
| OpenSearch aggregations (`date_histogram`, `percentiles`) | Latest docs (2026) | Windowed SLI and latency SLO computation | Native to existing stack, supports fixed intervals and percentile math directly. |
| OpenSearch Alerting monitors (per-query/per-bucket) | Latest docs (2026) | Scheduled SLO breach detection and actions | Built-in monitor/trigger/action model aligns with warning/critical policy. |
| OpenSearch append-only index mode | Latest docs (2026) | Logical WORM behavior for evidence/event records | Direct support for immutable append-only semantics. |
| Node.js `crypto` (`createSign`/`createVerify`) | Current Node docs | Digital signatures for JSONL export bundles | Native cryptographic signing and verification without new dependency class. |

### Supporting
| Library/Tool | Version | Purpose | When to Use |
|--------------|---------|---------|-------------|
| OpenSearch ISM | Latest docs (2026) | 365-day retention + archive/delete transitions | Use for evidence index lifecycle policy automation. |
| k6 `constant-arrival-rate` | Latest docs (2026) | Deterministic 50k/60k EPS load validation runs | Use in phase-gate validation for OPS-01/OPS-02 under target load. |
| Prometheus `histogram_quantile` model | Current docs | Reference model for quantile interpretation and alert math | Use as verification baseline if exposing histogram metrics outside OpenSearch. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| OpenSearch-native monitors | Custom cron evaluator service | Custom service gives flexibility but increases operational and test burden. |
| OpenSearch append-only mode | Only app-level immutability guards | App guards alone are weaker than index-enforced immutability. |
| Node native signing | External signing service/KMS-only flow | Externalized signing can improve key governance but adds integration complexity in v1. |

**Installation:**
```bash
# verify existing toolchain availability before planning execution
node --version
npx vitest --version
k6 version
```

## Architecture Patterns

### Recommended Project Structure
```text
services/
  ingest-ops-api/
    src/routes/reliability-slo.ts      # OPS-01/02 read models and status routes
    src/routes/reliability-alerts.ts   # operational alert status/history routes
    src/slo/window-evaluator.ts        # fixed-window SLI calculations
    src/slo/alert-state-machine.ts     # consecutive breach + healthy recovery logic
  audit-service/
    src/routes/evidence-export.ts      # signed JSONL + derived CSV export endpoint
    src/evidence/hash-chain.ts         # per-batch hash linking + manifest generation
    src/evidence/signature.ts          # sign/verify export bundles
    src/stores/evidence-event-store.ts # append-only evidence persistence
```

### Pattern 1: Windowed SLI Rollup
**What:** Precompute or query-on-demand SLI windows keyed by `tenantId + sourceType + sourceId`.
**When to use:** OPS-01 completeness/loss visibility and OPS-02 latency windows.
**Example:** Use `date_histogram` `fixed_interval` for exact `1m/5m/1h` windows and include empty buckets for deterministic dashboards.

### Pattern 2: Deterministic Alert State Machine
**What:** Explicit state transitions (`healthy -> warning -> critical -> recovered`) with counters.
**When to use:** Enforcing 2 violating windows to open and 3 healthy windows to auto-close.
**Example:** Persist per-scope state document with `consecutiveViolations`, `consecutiveHealthy`, last breach window keys, and emitted event IDs.

### Pattern 3: Evidence Export as Signed Bundle
**What:** Produce JSONL payload + CSV projection + signed manifest containing hash chain and metadata.
**When to use:** OPS-03 exportability and auditor review workflows.
**Example:** Manifest includes `export_job_id`, `generated_at`, record counts, SHA-256 digests, signer key id, and previous batch hash.

### Anti-Patterns to Avoid
- **Aggregate-only global metrics:** Platform totals without tenant/source dimensions violate OPS-01 intent.
- **Floating windows for SLO checks:** Use fixed windows exactly as decided; sliding windows create nondeterministic alerts.
- **Unsigned/unstamped exports:** CSV-only or unsigned JSONL weakens evidence integrity and chain-of-custody.
- **Mutable evidence records:** Any update/delete path for evidence/audit records breaks immutability posture.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Time bucket logic | Custom time-bucketing engine | OpenSearch `date_histogram` (`fixed_interval`) | Built-in, tested, timezone-aware behavior. |
| Quantile math | Handwritten percentile estimators | OpenSearch `percentiles` aggregation | Avoids statistical bugs and drift. |
| Alert scheduling loop | Bespoke polling scheduler first | OpenSearch monitors or deterministic route-level evaluator with persisted state | Reduces orchestration complexity and failure modes. |
| Evidence immutability only in app code | Homegrown "no updates" convention | OpenSearch append-only index mode + create-only writes | Enforcement at storage layer. |
| Cryptographic primitives | Custom signature/hash implementation | Node `crypto` APIs | Avoids cryptographic implementation risk. |

**Key insight:** For this phase, reliability comes from deterministic policy and storage guarantees, not from custom infrastructure.

## Common Pitfalls

### Pitfall 1: Loss denominator drift
**What goes wrong:** Teams compute loss with inconsistent denominator (`events_in` vs post-parse counts), causing false compliance.
**Why it happens:** Multiple pipeline stages expose overlapping counters.
**How to avoid:** Lock formula now: `loss_pct = dropped / events_in` per tenant/source per 5m window.
**Warning signs:** Sudden SLO pass despite visible DLQ/replay pressure.

### Pitfall 2: Percentile misuse under sparse windows
**What goes wrong:** p95/p99 computed on too few points yields unstable latency SLO outcomes.
**Why it happens:** Low-count windows at tenant/source granularity.
**How to avoid:** Define minimum sample threshold and mark windows as `insufficient_data` instead of pass/fail.
**Warning signs:** Flapping latency alerts with low event counts.

### Pitfall 3: Alert storm from unsuppressed overlaps
**What goes wrong:** warning and critical repeatedly fire for same incident.
**Why it happens:** No dedupe or stateful suppression across windows.
**How to avoid:** One active incident per scope+SLO target; emit transition events only on state change.
**Warning signs:** Multiple incidents with identical scope/window in minutes.

### Pitfall 4: "Immutable" store that still allows mutation paths
**What goes wrong:** Backdoor update/delete endpoints exist even if normal flow is append-only.
**Why it happens:** Generic repositories expose write methods by default.
**How to avoid:** Separate append-only interface and enforce append-only index settings.
**Warning signs:** Any code path calling update/delete on evidence indices.

### Pitfall 5: Chain-of-custody gaps in export jobs
**What goes wrong:** Export payload exists but no reproducible provenance trail.
**Why it happens:** Missing export job metadata and parent hash linkage.
**How to avoid:** Persist immutable export job history with batch hash, previous hash, actor, scope, filters, and signature metadata.
**Warning signs:** Auditor cannot reproduce "who exported what, when, and from which filters".

## Code Examples

Verified implementation patterns to use in this codebase style:

### Fixed-window reliability query (OpenSearch DSL)
```typescript
const body = {
  size: 0,
  query: {
    bool: {
      filter: [
        { term: { tenant_id: tenantId } },
        { term: { source_type: sourceType } },
        { term: { source_id: sourceId } },
        { range: { occurred_at: { gte: fromIso, lt: toIso } } }
      ]
    }
  },
  aggs: {
    windows: {
      date_histogram: {
        field: "occurred_at",
        fixed_interval: "5m",
        min_doc_count: 0,
        extended_bounds: { min: fromIso, max: toIso }
      },
      aggs: {
        events_in: { sum: { field: "metrics.events_in" } },
        dropped: { sum: { field: "metrics.dropped" } },
        latency: { percentiles: { field: "metrics.correlation_latency_ms", percents: [95, 99] } }
      }
    }
  }
};
```

### Deterministic consecutive-window state update
```typescript
function evaluateWindow(state: AlertState, violates: boolean): AlertState {
  const next = { ...state };

  if (violates) {
    next.consecutiveViolations += 1;
    next.consecutiveHealthy = 0;
  } else {
    next.consecutiveHealthy += 1;
    next.consecutiveViolations = 0;
  }

  if (next.consecutiveViolations >= 2) {
    next.status = next.thresholdReached === "critical" ? "critical" : "warning";
  }

  if (next.consecutiveHealthy >= 3) {
    next.status = "healthy";
  }

  return next;
}
```

### Signed JSONL manifest
```typescript
import { createHash, createSign } from "node:crypto";

function sha256(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

function signManifest(payload: string, pemPrivateKey: string): string {
  const signer = createSign("SHA256");
  signer.update(payload);
  signer.end();
  return signer.sign(pemPrivateKey, "base64");
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Generic interval field in date histograms | Explicit `fixed_interval`/`calendar_interval` | OpenSearch docs now deprecate legacy `interval` | More deterministic window semantics for SLOs. |
| App-only immutability assumptions | Storage-level append-only index support | OpenSearch append-only docs (2025+) | Stronger evidence integrity posture with less custom code. |
| Single-threshold SLO paging | Multi-window burn-rate-informed alerting | Established SRE practice | Better precision/recall tuning for operational alerts. |

**Deprecated/outdated:**
- Using legacy `interval` for SLO windows where `fixed_interval` is required.
- Treating CSV export alone as immutable evidence.

## Open Questions

1. **ISO control mapping granularity for OPS-03 evidence package**
   - What we know: Exported documented evidence, log integrity, and monitoring records are required for ISO 27001 audits.
   - What's unclear: Exact control ID mapping expected by your auditor/cert body (because control text is licensed and not fully public).
   - Recommendation: In planning, add a compliance review checkpoint to approve control mapping table before implementation freeze.

2. **Alert execution plane choice**
   - What we know: Both OpenSearch Alerting and in-service deterministic evaluators fit current architecture.
   - What's unclear: Which path better matches your existing operations/on-call tooling.
   - Recommendation: Decide in Wave 0 and keep one primary execution path to avoid duplicate alert sources.

3. **Key management for export signatures**
   - What we know: Node crypto signing is straightforward.
   - What's unclear: Whether keys must be managed via KMS/HSM for audit policy.
   - Recommendation: Define signer key source (local key/KMS) as a precondition in phase plan.

## Sources

### Primary (HIGH confidence)
- OpenSearch `date_histogram` docs (fixed/calendar intervals, bounds): https://docs.opensearch.org/latest/aggregations/bucket/date-histogram/
- OpenSearch `percentiles` aggregation docs: https://docs.opensearch.org/docs/latest/aggregations/metric/percentile/
- OpenSearch Alerting monitor types/docs: https://docs.opensearch.org/latest/observing-your-data/alerting/per-query-bucket-monitors/
- OpenSearch append-only index docs: https://docs.opensearch.org/docs/latest/im-plugin/append-only-index/
- OpenSearch ISM docs: https://docs.opensearch.org/latest/im-plugin/ism/index/
- Node.js crypto API (`createSign`/`createVerify`): https://nodejs.org/api/crypto.html
- Google SRE Workbook, alerting on SLOs (burn-rate guidance): https://sre.google/workbook/alerting-on-slos/
- k6 constant-arrival-rate executor docs: https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/
- Prometheus `histogram_quantile()` reference: https://prometheus.io/docs/prometheus/latest/querying/functions/
- JSON Lines format reference: https://jsonlines.org/
- ISO/IEC 27001:2022 standard reference page: https://www.iso.org/standard/27001
- RFC 5848 Signed Syslog Messages (integrity, sequencing, missing-message detection concepts): https://www.ietf.org/rfc/rfc5848

### Secondary (MEDIUM confidence)
- ISO clause explainers used for planning language only (not normative text):
  - https://iso27001.com/standard/clauses/7-5-documented-information/
  - https://iso27001.com/standard/clauses/9-1-monitoring-measurement/

### Tertiary (LOW confidence)
- Public web summaries of Annex A control phrasing are inconsistent; do not treat as normative without auditor confirmation.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - OpenSearch/Node/k6/Prometheus docs are current and authoritative.
- Architecture: MEDIUM-HIGH - Strongly grounded in existing codebase patterns plus official platform capabilities.
- Pitfalls: MEDIUM - Based on known SLO/evidence failure modes; some compliance nuances depend on auditor interpretation.

**Research date:** 2026-02-27
**Valid until:** 2026-03-29 (30 days; re-check OpenSearch and compliance guidance before implementation)
