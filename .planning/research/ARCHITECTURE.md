# Architecture Research

**Domain:** Enterprise SIEM for multi-tenant MSSP (shared OpenSearch monocluster)
**Researched:** 2026-02-26
**Confidence:** MEDIUM

## Standard Architecture

### System Overview

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                     Tenant Access + Analyst Experience                    │
├────────────────────────────────────────────────────────────────────────────┤
│  UI/Dashboards  │  Query API  │  Rule Mgmt API  │  Alert/Case API        │
└──────────────┬──┴───────┬─────┴───────────┬─────┴───────────────┬────────┘
               │          │                 │                     │
┌──────────────▼──────────▼─────────────────▼─────────────────────▼────────┐
│                    Detection + Control Plane Services                    │
├────────────────────────────────────────────────────────────────────────────┤
│ Tenant/AuthZ Service │ Correlator │ Pack Compiler │ Notification Router   │
└──────────────┬────────┴──────┬────┴───────┬───────┴─────────────┬────────┘
               │               │            │                     │
┌──────────────▼───────────────▼────────────▼─────────────────────▼────────┐
│                      Streaming Ingestion + Normalize                      │
├────────────────────────────────────────────────────────────────────────────┤
│ Ingest Gateway │ Kafka Topics │ Data Prepper Pipelines │ DLQ/Replayer     │
└──────────────┬─────────────────────────────┬──────────────────────┬────────┘
               │                             │                      │
┌──────────────▼─────────────────────────────▼──────────────────────▼────────┐
│                             Data + State Layer                             │
├──────────────────────────────────────────────────────────────────────────────┤
│ OpenSearch (hot/warm/cold data streams) │ Redis state/cache │ Snapshots    │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Typical Implementation |
|-----------|----------------|------------------------|
| Ingest Gateway | Accept events from agents/connectors, authN/authZ, tenant stamping, initial schema guardrails | Stateless API service, mTLS/API keys, writes to Kafka by tenant/topic |
| Kafka Bus | Durable replayable event log decoupling edge intake from parsing/correlation | Multi-broker Kafka, topic partitioning by tenant+source |
| Normalization Layer | Parse raw telemetry, map to normalized schema, enrich core fields, dead-letter bad events | OpenSearch Data Prepper pipelines (source/buffer/processor/sink) |
| OpenSearch Data Plane | Searchable storage for normalized/security data and alert documents with tiered retention | Data streams + index templates + ISM policies (hot/warm/cold/delete) |
| Correlator | Stateful rule execution, temporal joins, dedupe, suppression, alert generation | Internal stream processor consuming normalized events |
| Redis State Plane | Low-latency state for suppression windows, counters, dedupe keys, short-lived investigation state | Redis with AOF+RDB persistence strategy |
| Tenant/AuthZ Service | Tenant model, RBAC mappings, policy propagation, scoped query construction | Service + OpenSearch security roles (index/DLS/FLS) |
| Rule/Pack Management | Rule content lifecycle (draft/test/promote), versioning, rollout by tenant | Control-plane service + content repo |
| Alert/Case Service | Alert lifecycle, assignment/escalation, investigation timeline, case data model | API service + OpenSearch indices (or OLTP sidecar if needed) |
| Snapshot/Recovery | Backup and restore, DR readiness, retention of critical control indices | OpenSearch snapshot repositories + scheduled snapshot policies |

## Recommended Project Structure

```text
services/
├── ingest-gateway/          # Intake API, authn, tenant stamping, producer
├── normalize-worker/        # Data Prepper configs + pipeline ops glue
├── correlator/              # Rule engine, suppression, alert emission
├── tenant-control/          # Tenant registry, RBAC, policy compiler
├── query-api/               # Analyst search APIs, aggregations, timelines
├── alert-case-api/          # Alert lifecycle and case management APIs
└── content-manager/         # Rule pack CRUD, validation, promotion
packages/
├── event-schema/            # Normalized schema contracts + validators
├── tenant-policy/           # Policy DSL -> OpenSearch role/index mappings
└── detection-content/       # Versioned correlation rules and tests
infra/
├── kafka/                   # Topics, partitioning, retention, ACLs
├── opensearch/              # Templates, ISM, security plugin configs
├── redis/                   # Durability and replication configuration
└── observability/           # Metrics, logs, traces, SLO dashboards
```

### Structure Rationale

- **`services/`:** Hard boundaries between ingestion, detection, and analyst-facing APIs reduce blast radius and make throughput scaling targeted.
- **`packages/`:** Shared contracts prevent schema drift and enforce tenant policy consistency across services.
- **`infra/`:** Keeps operational definitions (topics/templates/policies) versioned and release-controlled.

## Architectural Patterns

### Pattern 1: Tenant-Scoped Shared Cluster

**What:** Keep one OpenSearch cluster, isolate tenants logically with index naming, role mappings, DLS/FLS, and Dashboards tenants.
**When to use:** MSSP v1 where speed of delivery and cost efficiency beat strict physical isolation.
**Trade-offs:** Fast to ship and operate, but strong policy hygiene/testing is mandatory to avoid data leakage.

**Example:**
```typescript
// All query entrypoints require an explicit tenant context.
type TenantContext = { tenantId: string; roleIds: string[] };
const indexPattern = `logs-${ctx.tenantId}-*`; // plus DLS/FLS role constraints
```

### Pattern 2: Replayable Streaming Core

**What:** Kafka is the system of ingestion record; normalization and correlation are consumers that can replay.
**When to use:** High EPS pipelines where parser/rule errors are expected and reprocessing is required.
**Trade-offs:** More moving parts, but better fault isolation and deterministic recovery.

**Example:**
```typescript
// Correlator consumes normalized events and checkpoints offsets per partition.
consume("normalized.security.events", partition => applyRules(partition));
```

### Pattern 3: Split Detect Plane from Investigate Plane

**What:** Keep real-time detection path (ingest->normalize->correlate->alert) independent from case/timeline workflows.
**When to use:** When alert generation latency SLOs must hold even under analyst UI spikes.
**Trade-offs:** Additional integration contracts, but protects detection throughput from UI/reporting load.

## Data Flow

### Request Flow

```text
[Collector/Connector Event]
    ↓
[Ingest Gateway]
    ↓
[Kafka raw.<tenant>.<source> topic]
    ↓
[Normalizer (Data Prepper)]
    ↓
[Kafka normalized.<tenant>.events] ───────→ [Correlator] ───────→ [alerts-<tenant>-*]
    ↓                                                       ↓
[OpenSearch logs-<tenant>-* data streams]                 [Alert/Case API]
    ↓                                                       ↓
[Query API / Dashboards]  ←────────────────────────── [Analyst Workflow UI]
```

### State Management

```text
[Rule/Pack Manager] → [Correlator rule cache]
                         ↓
                   [Redis state keys]
                         ↓
             [Suppression windows / dedupe / counters]
```

### Key Data Flows

1. **Ingest + Normalize:** Event source -> ingest gateway -> Kafka raw -> Data Prepper parse/enrich -> OpenSearch data streams.
2. **Detect + Alert:** Normalized stream -> correlator with Redis state -> alert documents -> alert/case APIs.
3. **Investigate + Search:** Analyst query -> query API -> tenant-scoped OpenSearch search -> UI timeline/dashboard.
4. **Control + Policy:** Tenant/rule updates -> policy compiler -> OpenSearch roles/tenants + correlator config rollout.

## Suggested Build Order Dependencies

1. **Identity, tenant model, and policy compiler first**
   - Dependency for every downstream component that touches data.
   - Output: tenant context contract, role mapping model, index naming conventions.
2. **Ingestion spine second (gateway + Kafka + basic observability)**
   - Foundation for load testing and replay safety.
   - Output: durable raw event path with per-tenant/topic partition strategy.
3. **Normalization and searchable storage third**
   - Depends on ingest spine and schema contracts.
   - Output: Data Prepper pipelines, index templates, data streams, ISM lifecycle.
4. **Tenant-safe query path fourth**
   - Depends on tenant policy + normalized searchable data.
   - Output: query API + Dashboards tenancy + DLS/FLS validation harness.
5. **Correlator and alert pipeline fifth**
   - Depends on normalized event stream and Redis state plane.
   - Output: alert generation, suppression, dedupe, basic notifications.
6. **Case management and investigation timeline sixth**
   - Depends on stable alert contracts and query APIs.
   - Output: alert->case lifecycle, analyst workflow primitives.
7. **Hardening and scale validation last in v1 cycle**
   - Chaos/replay tests, 50k EPS burn tests, snapshot/restore drills, isolation audits.

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| Up to 10k EPS | Single ingest gateway pool, moderate partition count, hot-tier only acceptable for early validation |
| 10k-50k EPS (target) | Dedicated ingest/normalize/correlate pools, strict partition planning, hot+warm data tiers, explicit backpressure and DLQ strategy |
| 50k-200k EPS (next step) | Move toward multi-cluster with cross-cluster search/federation, regional ingestion edges, tenant placement policy by load/compliance |

### Scaling Priorities

1. **First bottleneck:** Parse/enrich pipeline saturation
   - Fix: horizontal Data Prepper scale, tune batch/flush, keep external enrichment off hot path.
2. **Second bottleneck:** OpenSearch write/search contention
   - Fix: data stream rollover/ISM tuning, shard distribution discipline, separate heavy analytics windows from hot ingest path.

## Anti-Patterns

### Anti-Pattern 1: No Hard Tenant Context Propagation

**What people do:** Trust UI filtering only, while backend queries remain broad.
**Why it's wrong:** Cross-tenant leakage risk in MSSP context.
**Do this instead:** Enforce tenant context at API boundary and compile it to index scopes + DLS/FLS.

### Anti-Pattern 2: Direct-to-OpenSearch Ingest as Primary Path

**What people do:** Skip durable broker, write collectors directly to OpenSearch.
**Why it's wrong:** Weak replay/recovery and poor isolation during parser failures.
**Do this instead:** Keep Kafka as replayable ingestion ledger; sink to OpenSearch from normalization workers.

### Anti-Pattern 3: Synchronous External Enrichment in Hot Path

**What people do:** Call threat intel/CMDB APIs inline per event.
**Why it's wrong:** Latency spikes and cascading failures at high EPS.
**Do this instead:** Use cached enrichment datasets and asynchronous refresh jobs.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Customer telemetry sources (EDR, cloud, network, identity) | Agent/collector -> ingest gateway -> Kafka | Standardize source contracts early by connector class |
| Notification channels (email/webhook/chat) | Alert action dispatcher | Keep action delivery out of correlator critical path |
| Future MSSP federation/control plane | Cross-tenant operations API + optional CCS later | Use monocluster now; design APIs to support multi-cluster promotion |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Ingest Gateway <-> Kafka | Async events | Backpressure boundary and replay anchor |
| Normalizer <-> OpenSearch | Bulk sink writes | DLQ required to avoid poison-pill loops |
| Correlator <-> Redis | Low-latency key/value + TTL | Keep only hot ephemeral state here |
| Query API <-> OpenSearch | Tenant-scoped search APIs | Never expose raw index wildcards to clients |
| Rule Manager <-> Correlator | Versioned config deployment | Support staged rollout by tenant cohort |

## Evidence Notes (for 50k EPS target)

- 50k EPS capacity planning here is an architectural target, not a guarantee.
- Inference: if average event size is ~1 KB, ingress is roughly ~50 MB/s before replication/compression overhead. Actual throughput depends heavily on event size distribution, mappings, enrich cost, and query concurrency.
- Therefore this architecture explicitly prioritizes replay, backpressure, and isolation over optimistic single-path throughput assumptions.

## Sources

- OpenSearch Data Prepper overview (pipeline composition): https://docs.opensearch.org/latest/data-prepper/
- OpenSearch Data Prepper Kafka source (workers, acks, topic config): https://docs.opensearch.org/latest/data-prepper/pipelines/configuration/sources/kafka/
- OpenSearch Data Prepper buffers (source/sink decoupling): https://docs.opensearch.org/latest/data-prepper/pipelines/configuration/buffers/buffers/
- OpenSearch Data Prepper OpenSearch sink (bulk, retries, DLQ): https://docs.opensearch.org/latest/data-prepper/pipelines/configuration/sinks/opensearch/
- OpenSearch data streams (append-only, backing indexes, routing): https://docs.opensearch.org/latest/im-plugin/data-streams/
- OpenSearch ISM policies (hot/warm/delete lifecycle): https://docs.opensearch.org/docs/3.0/im-plugin/ism/policies/
- OpenSearch security access control + DLS + FLS: https://docs.opensearch.org/latest/security/access-control/index/ ; https://docs.opensearch.org/latest/security/access-control/document-level-security/ ; https://docs.opensearch.org/3.2/security/access-control/field-level-security/
- OpenSearch Dashboards multi-tenancy: https://docs.opensearch.org/latest/security/multi-tenancy/tenant-index/
- OpenSearch shard allocation awareness / forced awareness: https://docs.opensearch.org/1.1/opensearch/cluster/
- OpenSearch Bulk and refresh behavior: https://docs.opensearch.org/latest/api-reference/document-apis/bulk/ ; https://docs.opensearch.org/latest/api-reference/index-apis/refresh/
- OpenSearch audit logging: https://docs.opensearch.org/latest/security/audit-logs/index/
- Apache Kafka design (partition/consumer group semantics, idempotent producer): https://kafka.apache.org/39/design/design/
- Redis persistence trade-offs (AOF + RDB): https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/
- Microsoft Sentinel MSSP multi-tenant operating model reference: https://learn.microsoft.com/en-us/azure/sentinel/multiple-tenants-service-providers

---
*Architecture research for: Enterprise SIEM Platform*
*Researched: 2026-02-26*
