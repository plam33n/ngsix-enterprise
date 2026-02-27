# Phase 4: Detection & Correlation Engine - Research

**Researched:** 2026-02-27
**Domain:** Event-time correlation, rule lifecycle/versioning, dedupe/suppression, and explainable SIEM alerts
**Confidence:** MEDIUM-HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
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

### Deferred Ideas (OUT OF SCOPE)
## Deferred Ideas

- Per-rule lateness/suppression tuning from day 1.
- Complex graph-style multi-join correlation semantics in v1.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| DET-01 | Detection engineer can create, edit, enable, and disable correlation rules. | Use draft->active lifecycle with immutable rule versions, explicit activate/deactivate endpoints, OCC guards (`if_seq_no`/`if_primary_term`) for safe concurrent edits, and audit append events for state transitions. |
| DET-02 | Platform can execute event-time correlation across normalized events and handle out-of-order events. | Implement event-time runtime with watermark strategy and global bounded out-of-orderness window; partition by `tenant + entity_key`; record accepted-late vs dropped-late counters and explicit drop reasons. |
| DET-03 | Platform can apply deduplication and suppression to reduce duplicate alerts. | Enforce deterministic dedupe key (`rule_id + tenant + entity_key + time_bucket`) and suppression lease keys in Redis; emit counters and suppression references instead of duplicate alerts; keep alert writes idempotent (`create` semantics). |
| DET-04 | Detection engineer can manage versioned detection content/rule packs. | Store immutable pack/rule versions; use active alias switching (`is_write_index`) for promotion/rollback; validate pack schema and run dry-run checks before activation. |
| DET-05 | Alert includes explainable correlation context and linked evidence. | Persist alert payload with explanation graph (matched clauses, sequence steps, event IDs), plus deep-link query parameters into search for supporting evidence artifacts. |
</phase_requirements>

## Summary

Phase 4 should be planned as a split between control plane and data plane: the control plane manages deterministic, audited rule/pack lifecycle, while the data plane evaluates normalized events in event-time and emits idempotent, explainable alerts. This matches existing repo patterns (tenant write guards, deterministic route errors, append-only audit writes, create-only replay dedupe).

The highest-risk work is correlation correctness under out-of-order input and suppression edge cases. Plan Wave 0 to lock event-time contract details first: watermark policy, partition key, late-event disposition, and replay/idempotency semantics. Without that, DET-02/03 behavior drifts and becomes hard to verify.

A second risk is rule-pack promotion safety. Versioning is not just metadata; plan explicit activation boundaries, optimistic concurrency checks, and rollback primitives. Use immutable versions plus alias-based active pointers so deployments are reversible and auditable.

**Primary recommendation:** Plan Phase 4 in this order: `(1) rule/pack domain model + OCC + audit, (2) event-time correlator contract + watermark/late-event policy, (3) dedupe/suppression state model + idempotent alert writes, (4) explainability/evidence schema + analyst deep-link integration`.

## Standard Stack

### Core
| Library/Platform | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| TypeScript service modules + Vitest | Existing repo standard | Rule APIs, correlator orchestration, deterministic regression tests | Matches all existing phase implementations and test style in this repository. |
| OpenSearch document/index APIs | Cluster-pinned (repo uses current `latest` docs patterns) | Persist rule metadata, alert documents, and search evidence linkage | Already central data/search plane; supports OCC and alias-based activation patterns needed for safe lifecycle ops. |
| Redis key TTL primitives (`SET ... NX EX`) | Redis OSS latest line | Suppression windows, dedupe leases, and counters | Low-latency atomic primitives map directly to suppression and dedupe key lifecycle. |
| Event-time stream processor (dedicated correlator; Flink-compatible model) | Flink stable docs currently show `v2.2.0` | Watermark-based out-of-order handling and deterministic temporal evaluation | Official event-time/watermark model matches locked DET-02 semantics better than processing-time ad hoc loops. |

### Supporting
| Library/Feature | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| OpenSearch index aliases (`is_write_index`) | Cluster-pinned | Promote active rule-pack versions and support rollback | Use when activating/deactivating pack versions without rewriting consumers. |
| OpenSearch field collapse | Cluster-pinned | Reduce duplicate rows in alert-list query surfaces | Use at query/read layer for analyst UX de-noising; not as core suppression logic. |
| Sigma correlation rule schema concepts | Current Sigma specification | Rule authoring vocabulary for count/temporal/ordered patterns | Use as validation/reference model for rule DSL compatibility and future pack imports. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Dedicated event-time correlator runtime | OpenSearch monitors only | Monitor types are useful but less explicit for custom sequence state, watermark policy, and deterministic suppression behavior required here. |
| Redis-backed suppression/dedupe hot state | OpenSearch-only dedupe scripts | Search-side dedupe alone is read-time and can’t safely represent suppression leases/counters under high write concurrency. |
| Immutable pack versions + active alias pointer | In-place rule updates | In-place updates reduce object count but make rollback/audit trails brittle and concurrency conflicts harder to reason about. |

**Installation (if runtime deps are introduced during implementation):**
```bash
npm install zod
```

## Architecture Patterns

### Recommended Project Structure
```
services/
├── rule-service/
│   ├── src/routes/rules.ts                  # existing tenant-writable mutation boundary
│   ├── src/routes/rule-packs.ts             # draft/activate/deactivate/version endpoints
│   ├── src/rules/version-store.ts           # immutable rule versions + active pointers
│   └── src/rules/validation.ts              # syntax + dry-run validation gates
├── correlator/
│   ├── src/runtime/event-time-engine.ts     # watermark + lateness gate + sequence evaluator
│   ├── src/runtime/patterns.ts              # ordered sequence + count/threshold evaluators
│   ├── src/state/suppression-store.ts       # redis suppression keys and counters
│   ├── src/state/dedupe-store.ts            # deterministic dedupe keys/time buckets
│   └── src/output/alert-writer.ts           # idempotent alert writes + explainability payload
├── query-api/
│   └── src/routes/alerts.ts                 # alert list/detail + evidence deep-link payloads

infra/opensearch/
├── detection-rules-template.json
├── correlation-alerts-template.json
└── correlation-runs-template.json
```

### Pattern 1: Immutable Rule Lifecycle with Explicit Activation Boundary
**What:** Every edit creates a new immutable version in `draft`; activation flips active pointer only after validation and dry-run checks pass.
**When to use:** DET-01 and DET-04 rule/pack management flows.
**Example:**
```typescript
const version = await ruleVersionStore.createDraft({ ruleId, changes, actor });
await validationService.assertValid(version);
await dryRunService.assertMinimumCoverage(version, { tenantId, sampleWindow: "15m" });
await ruleVersionStore.activate({ ruleId, versionId: version.versionId, actor });
```

### Pattern 2: Event-Time Correlator with Global Watermark Policy
**What:** Evaluate on event timestamps (`time`) with bounded out-of-orderness watermark and explicit late-drop path.
**When to use:** DET-02 ordered sequences + count/threshold matching.
**Example:**
```typescript
const watermarkStrategy = WatermarkStrategy
  .forBoundedOutOfOrderness(Duration.ofSeconds(globalLatenessSeconds))
  .withTimestampAssigner((evt) => evt.timeMillis);
```

### Pattern 3: Idempotent Alert Write + Suppression Lease
**What:** For each match, compute deterministic dedupe key and attempt suppression lease before alert write; if suppressed, increment counters and reference prior alert.
**When to use:** DET-03 duplicate reduction and reopen/escalation behavior.
**Example:**
```typescript
const dedupeKey = `${ruleId}:${tenantId}:${entityKey}:${timeBucket}`;
const lease = await redis.set(`supp:${dedupeKey}`, correlationRunId, { NX: true, EX: suppressionSeconds });
if (!lease) return suppressionStore.recordSuppressed(dedupeKey, match);
await alertWriter.createOnly(dedupeKey, explainableAlertPayload);
```

### Pattern 4: Explainability-First Alert Contract
**What:** Alert payload must carry rule pack/version, run identity, sequence steps, matched conditions, and evidence event references.
**When to use:** DET-05 analyst detail view and evidence deep-links.
**Example:**
```typescript
const alert = {
  alertId,
  tenantId,
  ruleId,
  rule_pack: packId,
  rule_version: version,
  correlation_run_id: runId,
  evaluated_at: evaluatedAt,
  explain: {
    patternType,
    matchedConditions,
    sequenceSteps,
    droppedLateEvents,
  },
  evidence: {
    eventIds,
    deepLink: `/search?tenantId=${tenantId}&eventIds=${eventIds.join(",")}`,
  },
};
```

### Anti-Patterns to Avoid
- **Processing-time correlation:** violates locked event-time requirement and causes missed late matches.
- **In-place mutable rule records:** breaks deterministic history and rollback confidence.
- **Suppression without persisted counters/references:** hides analyst-visible behavior and weakens explainability.
- **Using alert-list collapse as primary dedupe engine:** collapse is display-level, not write-path correctness.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Concurrency-safe rule activation | Custom lock service around mutable docs | OpenSearch OCC (`if_seq_no` + `if_primary_term`) on version pointer docs | Native compare-and-set semantics are simpler and proven for concurrent updates. |
| Active pack cutover | Manual bulk rewrites of rule docs | Alias-based active index pointer (`is_write_index`) | Safer promotion/rollback with atomic alias updates. |
| Suppression lease timers | Custom in-process timer wheels per node | Redis TTL keys (`SET` with `NX` + `EX`) | Centralized lease behavior survives process restarts and supports horizontal scale. |
| Correlation taxonomy for sequence/count rules | Ad hoc rule grammar | Sigma correlation concepts (`event_count`, `temporal`, `temporal_ordered`) as schema baseline | Reduces DSL ambiguity and eases future interoperability. |

**Key insight:** correctness here depends on deterministic state transitions (rule version, watermark acceptance, suppression lease, idempotent alert write). Reuse native datastore semantics instead of custom coordination layers.

## Common Pitfalls

### Pitfall 1: Watermark Policy Not Tied to Real Lateness Distribution
**What goes wrong:** Valid late events are dropped or stale events inflate windows.
**Why it happens:** Global lateness chosen arbitrarily, not from measured source lag.
**How to avoid:** Baseline lateness percentiles from normalized event telemetry; set one global v1 bound and monitor accepted-late vs dropped-late counters.
**Warning signs:** High dropped-late counters after ingest bursts or network delay incidents.

### Pitfall 2: Rule Activation Without Dry-Run Coverage
**What goes wrong:** Syntax-valid rule activates but never matches, or floods alerts.
**Why it happens:** Validation checks parser only, not behavioral sanity on recent data.
**How to avoid:** Enforce minimum dry-run sampling and deterministic fail codes before activation.
**Warning signs:** Immediate post-activation alert storm or zero-hit rules with expected traffic.

### Pitfall 3: Suppression Key Drift Across Services
**What goes wrong:** Different services compute different dedupe keys for same match.
**Why it happens:** Key logic duplicated in API, correlator, and UI layers.
**How to avoid:** One shared key-builder module and contract tests with fixed fixtures.
**Warning signs:** Duplicate alerts appear despite configured suppression window.

### Pitfall 4: Explainability Payload Too Thin for Analyst Decisions
**What goes wrong:** Alerts show "matched" but no interpretable sequence or evidence lineage.
**Why it happens:** Alert schema optimized for transport size only.
**How to avoid:** Treat explainability fields as required contract, not optional metadata.
**Warning signs:** Analysts pivot back to raw search to understand every alert.

## Code Examples

Verified patterns from official/local sources:

### OpenSearch OCC guard on write
```http
PUT /detection-rules/_doc/rule-123?if_seq_no=7&if_primary_term=1
{
  "active_version": 12,
  "updated_at": "2026-02-27T00:00:00.000Z"
}
```

### OpenSearch alias write-index for active pack promotion
```http
POST /_aliases
{
  "actions": [
    { "add": { "index": "rule-pack-v12", "alias": "rule-pack-active", "is_write_index": true } },
    { "add": { "index": "rule-pack-v11", "alias": "rule-pack-active" } }
  ]
}
```

### Flink-style bounded out-of-orderness watermark strategy
```java
WatermarkStrategy
  .<Tuple2<Long, String>>forBoundedOutOfOrderness(Duration.ofSeconds(20))
  .withTimestampAssigner((event, timestamp) -> event.f0);
```

### Redis suppression lease primitive
```redis
SET supp:rule123:tenantA:host42:2026-02-27T10:15 run-9f2 NX EX 900
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Processing-time correlation loops | Event-time + watermark-driven evaluation | Mature stream-processing practice; current Flink stable docs emphasize watermark strategy | Correct handling of out-of-order telemetry and replay consistency. |
| Mutable rules overwritten in place | Immutable versions + activation pointer flips | Modern detection-content operations practice in SOC platforms | Safer rollback, stronger auditability, deterministic promotion paths. |
| UI-only dedupe filtering | Write-path dedupe/suppression plus optional read-side collapse | Broadly adopted in high-volume alerting stacks | Lower duplicate alert volume without losing suppression accounting. |

**Deprecated/outdated for this phase:**
- Building DET-02 on processing-time windows only.
- Treating suppression as a UI concern rather than runtime state.

## Open Questions

1. **Correlator runtime placement in this repo**
   - What we know: `services/rule-service` exists but only enforces tenant write guard now.
   - What's unclear: whether correlator lives as new `services/correlator` service or extends existing service boundaries.
   - Recommendation: decide service boundary before task decomposition; this impacts test strategy and deployment shape.

2. **Canonical storage for rule versions**
   - What we know: existing control-plane persistence uses Postgres for some domains and OpenSearch for append/search domains.
   - What's unclear: whether rule/pack metadata should be in Postgres, OpenSearch, or split (metadata in Postgres, evaluation artifacts in OpenSearch).
   - Recommendation: pick one source of truth for version pointers in Wave 0 and codify replication/audit semantics.

3. **Severity escalation semantics within suppression window**
   - What we know: reopen/escalate only when severity rises or critical context changes.
   - What's unclear: exact deterministic comparison model for "critical context changes".
   - Recommendation: define a normalized context-change comparator and test matrix before implementation tasks.

## Sources

### Primary (HIGH confidence)
- OpenSearch index document API (`if_seq_no`, `if_primary_term`): https://docs.opensearch.org/latest/api-reference/document-apis/index-document/
- OpenSearch index aliases (`is_write_index`): https://docs.opensearch.org/latest/im-plugin/index-alias/
- OpenSearch collapse search: https://docs.opensearch.org/latest/search-plugins/searching-data/collapse-search/
- OpenSearch alerting monitor types and deduped alerts context: https://docs.opensearch.org/latest/observing-your-data/alerting/monitors/
- Flink stable timely stream processing (event time/watermarks): https://nightlies.apache.org/flink/flink-docs-stable/docs/concepts/time/
- Flink stable watermark strategy examples (`forBoundedOutOfOrderness`): https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/event-time/generating_watermarks/
- Redis `SET` command options (`NX`, `EX`): https://redis.io/docs/latest/commands/set/
- Existing repository patterns:
  - `services/rule-service/src/routes/rules.ts`
  - `services/ingest-replay/src/replay-dedupe.ts`
  - `services/ingest-replay/src/replay-orchestrator.ts`
  - `services/audit-service/src/stores/opensearch-audit-event-store.ts`
  - `infra/opensearch/normalized-events-template.json`

### Secondary (MEDIUM confidence)
- Sigma correlation rule types (`event_count`, `temporal`, `temporal_ordered`): https://sigmahq.io/sigma-specification/specification/sigma-correlation-rules-specification.html

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM-HIGH - strong alignment with existing project direction and official docs; exact deployment/runtime pins for correlator are not yet committed in this repo.
- Architecture: MEDIUM-HIGH - deterministic patterns are clear from prior phases; one structural choice (correlator service boundary) is still open.
- Pitfalls: HIGH - directly tied to locked context decisions and known failure modes in event-time/suppression systems.

**Research date:** 2026-02-27
**Valid until:** 2026-03-29 (re-check OpenSearch/Flink docs before implementation kickoff)
