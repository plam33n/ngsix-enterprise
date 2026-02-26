# Phase 2: Ingestion & Normalization Foundation - Research

**Researched:** 2026-02-26
**Domain:** Security telemetry ingestion, canonical normalization (OCSF), DLQ/replay control plane, and idempotent event recovery
**Confidence:** MEDIUM-HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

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

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| ING-01 | Security admin can ingest raw log events from priority sources (syslog/Windows/cloud audit) with source attribution. | Use source-specific intake adapters (syslog + Windows Event Log + cloud/EDR shippers) into a shared envelope contract containing tenant/source attribution fields before normalization. |
| ING-02 | Security admin can ingest EDR and cloud security events into the same pipeline. | Partitioned topic strategy by tenant/source and parser-versioned normalization workers supports mixed-source ingestion without collisions while preserving source lineage. |
| ING-03 | Platform can transform raw events into normalized mapped events with required canonical fields. | Enforce strict OCSF-gated normalization: required-field validation, schema compatibility checks, and deterministic parser versioning gates before promotion. |
| ING-04 | Platform can route invalid or failed events to a dead-letter path with reason codes. | Route to categorized DLQ channels/indexes (`parse/schema/enrichment/transport`) with stable reason-code taxonomy and payload snapshots. |
| ING-05 | Security admin can replay failed ingestion data after parser or mapping fixes. | Implement replay orchestrator scoped by tenant+source+time with pause/resume, idempotent writes (`create` semantics), dedupe windows, and bounded concurrency. |
</phase_requirements>

## Summary

Phase 2 planning should treat ingestion as a reliability pipeline, not a single API endpoint. The repo already has service-level TypeScript patterns, explicit route guards, OpenSearch-backed persistence practices, and Vitest-first tests. What is missing for this phase is the ingest spine: source adapters, durable buffering, normalization contracts, DLQ segmentation, and replay orchestration.

The most important architectural decision is to separate transport reliability from normalization correctness. Use a durable queue/topic layer for ingress, then apply strict OCSF validation in normalization workers. Events that fail strict canonical requirements must never be silently repaired in-place; they must preserve raw payload + reason code in DLQ for deterministic replay.

Replay must be designed as a first-class control-plane workflow (job model, idempotent writes, pause/resume, counters, and rate limits), not ad-hoc scripts. If this is planned up front, ING-01..ING-05 can be implemented without reworking contracts in later phases.

**Primary recommendation:** Plan Phase 2 around a four-lane ingest architecture: `source adapters -> raw topic/data stream -> strict normalizer -> categorized DLQ + replay orchestrator`.

## Standard Stack

### Core
| Library/Platform | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| OpenTelemetry Collector Contrib | v0.146.0 (latest listed release) | Ingest adapters for syslog/Windows/file/cloud-style logs and Kafka integration | Official receivers/exporters already cover source protocols and backpressure controls. |
| Apache Kafka | 4.x release line (docs list 4.2 current) | Durable ingest spine, retry channels, replay control via offsets/timestamps | Mature event backbone with partitioning and idempotence controls for high-volume telemetry. |
| OpenSearch | 3.5.0 (latest listed in version history) | Raw/normalized/DLQ/replay observability storage and ingest pipeline metrics | Already in project infra; native ingest pipelines, data streams, and reindex support replay workflows. |
| OCSF schema | 1.7.0 latest stable release (main currently 1.8.0-dev) | Canonical normalization target and required field model | Matches locked OCSF baseline and formalizes schema version fields via SemVer. |

### Supporting
| Library/Feature | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| KafkaJS | Current docs (pin in lockfile) | Node worker/admin client for consume, seek, pause/resume, timestamp resets | Use in replay workers and ingest processors in this TypeScript repo. |
| Confluent Schema Registry compatibility model | Current docs | Compatibility gating (`BACKWARD` default; transitive modes available) | Use for parser/schema promotion gates before enabling a new parser version. |
| Ajv (JSON Schema validator) | 8.x (pin at implementation) | Runtime enforcement of canonical required fields and reason-code routing | Use inside normalizer stage before publish to canonical index/topic. |
| Vitest | 4.0.18 observed in workspace test cache | Fast unit/integration regression coverage across services | Keep existing test style; add phase-specific ingest/dlq/replay suites. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Kafka topic spine | OpenSearch-only direct ingest + reindex replay | Simpler infra but weaker buffering/isolation under burst and harder retry semantics for transient upstream failures. |
| OTel receivers | Custom per-source agents/parsers | Higher maintenance risk and slower source expansion. |
| Registry-based compatibility checks | In-repo manual schema diffs only | Faster start, but weaker promotion gate discipline for semver parser evolution. |

**Installation (Wave 0 baseline, exact versions pinned in workspace lockfile):**
```bash
npm install kafkajs ajv pino prom-client
```

## Architecture Patterns

### Recommended Project Structure
```
services/
├── ingest-gateway/              # intake auth, tenant/source attribution, enqueue only
├── ingest-normalizer/           # parser registry, OCSF mapping, strict validation
├── ingest-replay/               # replay jobs, pause/resume, progress counters
└── ingest-ops-api/              # readiness checklist, DLQ browse, replay controls

packages/
├── ingest-contracts/            # source envelope, reason codes, replay DTOs
├── normalization-schema/        # canonical field contract + versioned schema adapters
└── parser-registry/             # parser version resolution and compatibility metadata

infra/
├── kafka/                       # topic strategy, retention, ACLs
├── opensearch/                  # raw/normalized/dlq templates, ingest pipelines
└── postgres/                    # source readiness + replay job state
```

### Pattern 1: Source Envelope Before Normalization
**What:** Normalize all source ingestion into a single raw envelope (`tenant_id`, `source_type`, `source_id`, `ingest_time`, `raw_payload`, `parser_candidate`).
**When to use:** Immediately on ingress for syslog, Windows logs, cloud audit, and EDR.
**Example:**
```typescript
// Source alignment: OTel receiver coverage + locked source attribution requirement
type RawEnvelope = {
  tenantId: string;
  sourceType: "syslog" | "windows_event" | "cloud_audit" | "edr";
  sourceId: string;
  receivedAt: string;
  rawPayload: Record<string, unknown> | string;
  parserVersionHint?: string;
};
```

### Pattern 2: Strict Normalization Gate (No Silent Fallback)
**What:** Parse -> map to OCSF -> validate required canonical fields -> route success or categorized DLQ.
**When to use:** Every event before entering canonical index/topic.
**Example:**
```typescript
// Source: OCSF base_event required attributes + metadata.version requirement
function normalizeOrDlq(envelope: RawEnvelope) {
  const mapped = mapToOcsf(envelope);
  const valid = validateCanonical(mapped);
  if (!valid.ok) return toDlq(envelope, "schema", valid.reasonCode);
  return toCanonical(mapped);
}
```

### Pattern 3: Retry Topic + DLQ Split by Recoverability
**What:** Transient processing failures go through bounded retry flow; parse/schema failures go directly to manual DLQ.
**When to use:** Normalizer and enrichment stages.
**Example:**
```typescript
// Source: Kafka retry/DLQ pattern guidance + locked max-attempt policy
if (isTransient(error) && attempt < 5) {
  return publishRetry(event, backoff(attempt));
}
return publishDlq(event, classify(error)); // parse/schema/enrichment/transport
```

### Pattern 4: Replay as Job With Idempotent Writes
**What:** Replay jobs are explicit records with scoped filters, progress counters, and pause/resume; writes use `create` semantics to dedupe.
**When to use:** ING-05 reprocessing after parser/schema fixes.
**Example:**
```typescript
// Source: OpenSearch index/reindex create semantics + KafkaJS pause/resume primitives
await replayJob.run({
  scope: { tenantId, sourceId, from, to },
  limits: { maxWindowHours: 72, maxGlobal: 2, maxPerTenant: 1 },
  writeMode: "create_only"
});
```

### Anti-Patterns to Avoid
- **Normalize inside ingress endpoint:** couples source burst handling to parser latency/failures.
- **Single DLQ bucket without category codes:** blocks targeted replay policy.
- **Upsert-style replay writes:** breaks idempotence and dedupe guarantees.
- **Schema version changes without compatibility gate:** creates hidden parser drift across tenants/sources.
- **Treat replay as bulk one-shot script:** no pause/resume, no progress visibility, high operational risk.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Syslog protocol ingestion | Custom RFC3164/RFC5424 parser daemon | OTel `syslogreceiver` | Already handles syslog protocol variants and receiver-level retry behaviors. |
| Windows event collection | Custom Windows Event API tailer | OTel `windowseventlogreceiver` | Existing receiver contract avoids bespoke Win32 collector maintenance. |
| Backpressure/retry queueing | In-memory retry loops in API service | Kafka topics + consumer offset controls | Survives restarts and supports replay-by-time operations. |
| Schema compatibility gating | Manual parser promotion checklist only | Registry-style compatibility checks + semver policy | Enforces deterministic promotion criteria for parser/schema evolution. |
| Replay dedupe ledger service | Separate custom dedupe DB | Deterministic event IDs/fingerprints + `create` indexing semantics | Simpler and aligns with locked idempotent replay requirement. |

**Key insight:** Reliability guarantees (retry, dedupe, replay) should live in queue/index semantics and job orchestration, not ad-hoc application branching.

## Common Pitfalls

### Pitfall 1: Receiver Defaults Causing Data Gaps
**What goes wrong:** File/Windows readers start from latest positions and miss older data unexpectedly.
**Why it happens:** Receiver defaults favor tailing behavior (for example `start_at: end`).
**How to avoid:** Explicitly set start/read semantics per source onboarding policy and document "start from now" as intentional for v1 enablement.
**Warning signs:** Operators expect historical backfill immediately after source enable and cannot find older events.

### Pitfall 2: Retry Reordering Violates Event Expectations
**What goes wrong:** Retries produce out-of-order outcomes for related entities.
**Why it happens:** Retry-topic pattern decouples timing from main flow.
**How to avoid:** Partition by deterministic entity key where order matters and track redirected IDs for ordered retry paths.
**Warning signs:** Later events appear normalized before earlier dependent events.

### Pitfall 3: Producer Settings Undermine Idempotence
**What goes wrong:** Duplicate or reordered writes under broker failures.
**Why it happens:** Idempotence disabled or conflicting producer settings (`acks`, `retries`, `max.in.flight...`).
**How to avoid:** Enforce producer baseline (`enable.idempotence=true`, `acks=all`, retries enabled, bounded in-flight requests).
**Warning signs:** Duplicate fingerprints in canonical stream after transient broker/network incidents.

### Pitfall 4: OCSF Version Drift and Required Field Ambiguity
**What goes wrong:** Parsers produce mixed semantics across tenants/sources.
**Why it happens:** Using `main` schema without stable pinning, or not validating required fields consistently.
**How to avoid:** Pin OCSF release version (not dev branch), require `metadata.version`, and enforce canonical required set in CI and runtime.
**Warning signs:** Same source payload maps differently after parser updates without explicit version bump.

### Pitfall 5: OpenSearch Mode Mismatch for Dedupe
**What goes wrong:** "Append-only" assumptions conflict with custom-ID dedupe operations.
**Why it happens:** Append-only index restrictions block some write patterns, while replay requires deterministic IDs.
**How to avoid:** Use data streams + create-only document semantics for canonical writes, and validate index mode choices in Wave 0.
**Warning signs:** Unexpected 4xx write errors when replay attempts create/index operations with IDs.

## Code Examples

Verified implementation patterns:

### OTel ingress receivers for mandatory Day-1 sources
```yaml
# Source: OTel collector contrib receiver docs
receivers:
  syslog:
    tcp:
      listen_address: 0.0.0.0:5514
    protocol: rfc5424
  windowseventlog/security:
    channel: Security
    start_at: end
```

### KafkaJS scoped pause/resume for replay control
```typescript
// Source: KafkaJS consuming docs
consumer.pause([{ topic: "ingest.retry", partitions: [partition] }]);
setTimeout(() => consumer.resume([{ topic: "ingest.retry", partitions: [partition] }]), 5000);
```

### Replay by time-range using timestamp offsets
```typescript
// Source: KafkaJS admin docs
const partitions = await admin.fetchTopicOffsetsByTimestamp(topic, timestampMs);
await admin.setOffsets({ groupId, topic, partitions });
```

### OpenSearch create-only indexing for dedupe-safe writes
```http
# Source: OpenSearch index document API (op_type=create)
PUT /normalized-events/_doc/{event_fingerprint}?op_type=create
{ "tenant_id": "t-1", "event_id": "e-1", "...": "..." }
```

### Ingest pipeline failure tagging
```json
// Source: OpenSearch ingest pipeline failure handling
{
  "processors": [
    {
      "date": {
        "field": "timestamp_field",
        "on_failure": [
          { "set": { "field": "ingest_error", "value": "failed" } }
        ]
      }
    }
  ]
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Custom parser agents per source | OTel receiver ecosystem + standardized operators | OTel contrib matured; latest v0.146.0 release | Faster onboarding and less custom source-specific code. |
| Monolithic process-and-fail flow | Split normal path + DLQ + retry topics | Widely adopted Kafka error-handling patterns | Higher throughput and controlled failure isolation. |
| Ad-hoc schema bumps | Compatibility-gated semver schema evolution | Registry compatibility models standardized in stream platforms | Safer parser promotions and rollback discipline. |
| Update/upsert replay writes | Create-only idempotent reprocessing with conflict visibility | Current OpenSearch index/reindex guidance | Stronger dedupe guarantees and explicit replay conflict accounting. |

**Deprecated/outdated for this phase:**
- Treating replay as one-off scripts without pause/resume and progress accounting.
- Treating DLQ as a single undifferentiated bucket without reason taxonomy.

## Open Questions

1. **Broker choice and provisioning boundary**
   - What we know: Phase plan explicitly calls for topic strategy.
   - What's unclear: Kafka deployment ownership (local/managed), ACL model, and bootstrap in this repo.
   - Recommendation: Make this a Wave 0 decision and codify topic naming/retention/ACLs before coding workers.

2. **Exact canonical required-field contract for ING-03**
   - What we know: OCSF base event and metadata have required attributes; strict acceptance is locked.
   - What's unclear: Which additional project-required fields beyond OCSF minimum are mandatory for v1 detections.
   - Recommendation: Define a concrete canonical required matrix (`global + source-specific`) in `packages/normalization-schema` first.

3. **Readiness checklist thresholds and alert trigger levels**
   - What we know: Thresholds are delegated to Claude's discretion.
   - What's unclear: Exact pass/fail percentages and auto-pause trigger policies.
   - Recommendation: Set explicit numeric thresholds during planning so verification tests can assert behavior.

4. **Error taxonomy code set**
   - What we know: DLQ categories are locked (`parse/schema/enrichment/transport`).
   - What's unclear: Stable code namespace and mapping granularity.
   - Recommendation: Define a versioned error-code catalog early and require every DLQ write to include it.

5. **Workspace/runtime bootstrapping gaps**
   - What we know: Services/tests exist in TypeScript style and Vitest tests run in this workspace.
   - What's unclear: No visible workspace manifest/lockfile in repo for deterministic dependency pinning.
   - Recommendation: Add/verify workspace package metadata in Wave 0 before implementation tasks begin.

## Sources

### Primary (HIGH confidence)
- OCSF base event required attributes (raw schema): https://raw.githubusercontent.com/ocsf/ocsf-schema/main/events/base_event.json
- OCSF metadata object (`version` requirement, SemVer reference): https://raw.githubusercontent.com/ocsf/ocsf-schema/main/objects/metadata.json
- OCSF stable release listing (1.7.0): https://github.com/ocsf/ocsf-schema/releases
- Semantic Versioning 2.0.0 spec: https://semver.org/
- OTel syslog receiver (RFC3164/RFC5424, retry/on-failure controls): https://raw.githubusercontent.com/open-telemetry/opentelemetry-collector-contrib/main/receiver/syslogreceiver/README.md
- OTel Windows Event Log receiver (status/config): https://raw.githubusercontent.com/open-telemetry/opentelemetry-collector-contrib/main/receiver/windowseventlogreceiver/README.md
- OTel filelog receiver (offset/start behavior, resiliency notes): https://raw.githubusercontent.com/open-telemetry/opentelemetry-collector-contrib/main/receiver/filelogreceiver/README.md
- OTel Kafka exporter/receiver docs: https://raw.githubusercontent.com/open-telemetry/opentelemetry-collector-contrib/main/exporter/kafkaexporter/README.md and https://raw.githubusercontent.com/open-telemetry/opentelemetry-collector-contrib/main/receiver/kafkareceiver/README.md
- OTel exporter helper retries/queueing: https://raw.githubusercontent.com/open-telemetry/opentelemetry-collector/main/exporter/exporterhelper/README.md
- OTel contrib latest release line (v0.146.0): https://github.com/open-telemetry/opentelemetry-collector-contrib/releases
- Kafka producer config (idempotence/acks/retries ordering constraints): https://kafka.apache.org/38/generated/producer_config.html
- Kafka consumer config (`auto.offset.reset`, group behavior): https://kafka.apache.org/38/generated/consumer_config.html
- KafkaJS consume/pause/resume/seek docs: https://kafka.js.org/docs/consuming
- KafkaJS admin timestamp offset reset docs: https://kafka.js.org/docs/admin
- OpenSearch ingest pipeline failure handling and metrics: https://docs.opensearch.org/latest/ingest-pipelines/pipeline-failures/
- OpenSearch data streams guidance: https://docs.opensearch.org/latest/im-plugin/data-streams/
- OpenSearch append-only index behavior: https://docs.opensearch.org/latest/im-plugin/append-only-index/
- OpenSearch bulk/index/reindex semantics (`create`, `op_type`, conflict handling, query/slices):
  - https://docs.opensearch.org/latest/api-reference/document-apis/bulk/
  - https://docs.opensearch.org/latest/api-reference/document-apis/index-document/
  - https://docs.opensearch.org/latest/api-reference/document-apis/reindex/
- OpenSearch version history (3.5.0 listed): https://docs.opensearch.org/latest/version-history/

### Secondary (MEDIUM confidence)
- Confluent Schema Registry compatibility modes and defaults (`BACKWARD` default, transitive options): https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html

### Tertiary (LOW confidence)
- Confluent Kafka error-handling patterns (DLQ + retry topic ordering tradeoffs): https://www.confluent.io/blog/error-handling-patterns-in-kafka/

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM-HIGH - Strong official source coverage, but broker provisioning details are project-specific and undecided.
- Architecture: MEDIUM-HIGH - Recommendations align with locked constraints and official platform semantics; some choices (Kafka vs alternatives) remain planning decisions.
- Pitfalls: HIGH - Backed by official config semantics and documented error-handling behavior.

**Research date:** 2026-02-26
**Valid until:** 2026-03-28 (re-validate versions before implementation start)
