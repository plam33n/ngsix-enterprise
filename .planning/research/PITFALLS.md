# Pitfalls Research

**Domain:** Multi-tenant enterprise SIEM (OpenSearch + Kafka + Redis + correlator)
**Researched:** 2026-02-26
**Confidence:** HIGH

## Phase Legend (for greenfield roadmap mapping)

- **Phase 1:** Tenant isolation and access-control foundation
- **Phase 2:** Ingestion and normalization foundation
- **Phase 3:** Correlation engine correctness and state handling
- **Phase 4:** Search, storage lifecycle, and scale hardening
- **Phase 5:** Detection content quality and analyst workflows
- **Phase 6:** Operational resilience, compliance, and recovery drills

## Critical Pitfalls

### Pitfall 1: Treating Dashboards tenancy as data isolation

**What goes wrong:**
Teams assume OpenSearch Dashboards tenants/workspaces isolate security data. In practice, they isolate saved objects, not index data boundaries, so cross-tenant data access appears through broad index patterns or role mistakes.

**Why it happens:**
“Tenant/workspace” language sounds like hard data isolation; teams conflate UI sharing controls with index/document authorization.

**How to avoid:**
Use index-level + document-level authorization as the isolation boundary, not UI tenancy. Enforce tenant-scoped index patterns, explicit role mappings, and automated cross-tenant access tests. Treat Dashboards tenancy/workspaces only as saved-object organization.

**Warning signs:**
- Analysts can discover other tenants’ indices via wildcard patterns.
- Saved objects are isolated, but API queries still return cross-tenant data.
- Role definitions include broad `*` index permissions in production tenants.

**Phase to address:**
Phase 1

---

### Pitfall 2: DLS/FLS role-composition leaks and write-path confusion

**What goes wrong:**
Role combinations produce unexpected visibility (DLS query composition effects), or users with DLS/FLS roles also receive write permissions and create documents they cannot later retrieve consistently.

**Why it happens:**
Fine-grained role behavior is subtle under multi-role mappings; teams validate single roles but not composed role sets.

**How to avoid:**
Separate read-restricted analyst roles from write-capable service roles. Add policy tests that evaluate effective permissions for real user role combinations. Block write permissions on DLS/FLS-restricted human roles.

**Warning signs:**
- “I ingested it but can’t see it” incidents.
- Different users in same tenant get inconsistent counts for identical queries.
- Frequent manual role exceptions for specific analysts.

**Phase to address:**
Phase 1

---

### Pitfall 3: Normalization debt (raw logs ingested without canonical schema discipline)

**What goes wrong:**
Correlation and detections fail silently because key fields are missing/inconsistent (`event.*`, actor, asset, outcome, tenant metadata). Rule packs become source-specific hacks instead of reusable detections.

**Why it happens:**
Pressure to “ingest first, normalize later” with no enforced minimum schema contract.

**How to avoid:**
Pick a canonical schema strategy (ECS/OCSF-aligned), define required fields per event class, and fail/quarantine events that miss contract-critical fields. Version parsers and keep source-level contract tests in CI.

**Warning signs:**
- High null rate for critical normalized fields.
- One detection implemented differently per source.
- Frequent analyst complaints that pivots/joins fail across log types.

**Phase to address:**
Phase 2

---

### Pitfall 4: Mapping explosion and high-cardinality field misuse

**What goes wrong:**
OpenSearch mappings grow uncontrollably from raw nested JSON and dynamic fields. Heap pressure, query latency spikes, and index instability follow.

**Why it happens:**
Default dynamic mapping is convenient early; no field-budget governance is put in place.

**How to avoid:**
Set strict templates, disable uncontrolled dynamic fields, use `flattened`/structured extension areas for unknown attributes, and enforce per-index field budgets (`index.mapping.total_fields.limit`). Review high-cardinality aggregations before release.

**Warning signs:**
- Field count grows quickly per day.
- Heap and circuit-breaker pressure rises during aggregations.
- Query latency degrades after onboarding new data sources.

**Phase to address:**
Phase 2

---

### Pitfall 5: Silent ingestion loss from poor failure handling

**What goes wrong:**
Parser/converter failures are dropped or ignored, causing stealth data loss. Detections miss real activity because events never reach normalized indexes.

**Why it happens:**
Default fail-fast behaviors and ad hoc `ignore_failure` usage are not paired with DLQ and metrics.

**How to avoid:**
Use explicit failure strategy per stage: Kafka DLQ for connector/transform failures, OpenSearch `on_failure` tagging for ingest pipelines, and loss accounting dashboards comparing source, normalized, and indexed counts.

**Warning signs:**
- EPS in source topics > normalized/indexed EPS by non-trivial margin.
- Error-topic backlog rises with no triage SLA.
- Frequent parser exceptions during source onboarding.

**Phase to address:**
Phase 2

---

### Pitfall 6: Incorrect Kafka delivery semantics (duplicates, gaps, or reordering)

**What goes wrong:**
Correlator and indexer process duplicated or missing events due to producer/consumer config drift (`enable.idempotence`, commit strategy, `auto.offset.reset`, partitioning).

**Why it happens:**
Teams assume Kafka guarantees exactly-once end-to-end without implementing idempotent write + offset/state coordination in their own pipeline.

**How to avoid:**
Standardize producer/consumer profiles: idempotent producers, deterministic partition keys (`tenant_id + entity`), explicit commit-after-processing, and replay-safe idempotency keys in downstream stores. Define reset policy intentionally (`earliest`/`none`/`by_duration`) per consumer type.

**Warning signs:**
- Duplicate `event_id` hits in correlation windows.
- Offset resets after deploys trigger alert floods or blind windows.
- Ordering-sensitive detections intermittently misfire.

**Phase to address:**
Phase 3

---

### Pitfall 7: Correlator uses processing-time logic instead of event-time

**What goes wrong:**
Late/out-of-order events get dropped from windows, causing missed detections (especially cloud/API logs with delivery lag).

**Why it happens:**
Engineers optimize for low-latency processing and ignore timestamp semantics, grace periods, and watermarking.

**How to avoid:**
Use event-time as canonical for rule evaluation, set grace periods from measured source lateness, and track “late-but-accepted” vs “late-dropped” metrics. Build replay/backfill workflow with dedupe to re-evaluate historical windows safely.

**Warning signs:**
- High late-drop counters after network/source delays.
- Missed multi-step detections during bursty ingestion periods.
- Replayed data produces materially different alert outcomes.

**Phase to address:**
Phase 3

---

### Pitfall 8: Using Redis as durable truth for detection-critical state

**What goes wrong:**
Suppression windows, dedupe keys, or work-queue state disappear due to eviction/persistence choices or Pub/Sub delivery limits, reopening closed alerts or losing work.

**Why it happens:**
Redis is fast and easy, so teams expand it from cache role into durability-critical role without durability design.

**How to avoid:**
Keep Kafka/OpenSearch as durable system of record; use Redis for bounded, reconstructable state. If Redis carries critical workflow state, enforce persistence + replication policy, dedicated memory class, and eviction policy compatible with the state model. Avoid Pub/Sub for must-process pipelines; use Streams/acks where replay is required.

**Warning signs:**
- `evicted_keys` climbs during incident spikes.
- Pending entries/consumer lag in Streams grow without recovery.
- Previously suppressed detections suddenly retrigger en masse.

**Phase to address:**
Phase 3

---

### Pitfall 9: Noisy-neighbor search collapse from poor tenant/shard strategy

**What goes wrong:**
One high-volume tenant degrades everyone: hot shards, skewed routing, deep pagination, and expensive wide aggregations saturate cluster resources.

**Why it happens:**
Initial index/routing model is designed for convenience, not MSSP multi-tenant traffic asymmetry.

**How to avoid:**
Adopt tenant-aware index and routing plan early, enforce shard-size and rollover policy, cap costly query patterns (deep `from/size`, unbounded wildcard aggregations), and apply per-tenant query guardrails/quotas.

**Warning signs:**
- p95/p99 query latency spikes correlate with one tenant burst.
- One shard/node shows disproportionate CPU and heap load.
- Search failures cluster around large offsets and broad wildcards.

**Phase to address:**
Phase 4

---

### Pitfall 10: Retention tiers misaligned with detection and investigation windows

**What goes wrong:**
Rules and analyst workflows require data that has already moved to cold tiers (or been deleted), causing missed long-dwell detections and broken timelines.

**Why it happens:**
Retention is set by storage cost targets only, without mapping against rule lookback, case SLAs, and compliance requirements.

**How to avoid:**
Create a retention matrix linking each detection family/investigation workflow to minimum hot/warm/cold horizons. Validate ISM transitions against rule lookback windows and run quarterly restore/replay drills.

**Warning signs:**
- Frequent “data unavailable” during case expansion beyond hot window.
- Backtesting new rules cannot cover required historical range.
- Cold-tier queries repeatedly breach analyst SLA.

**Phase to address:**
Phase 4

---

### Pitfall 11: Rule-pack rollout without regression testing and environment tuning

**What goes wrong:**
Prebuilt/custom rules trigger alert storms or miss detections because environment-specific false positives and field mappings were never validated.

**Why it happens:**
Teams treat detection content as static artifacts instead of code requiring CI, test fixtures, and staged rollout.

**How to avoid:**
Implement detection CI: schema linting, rule tests on historical corpora, false-positive filter packs, and canary rollout per tenant cohort. Track precision/recall proxies (analyst disposition, suppression rates, reopen rates) per rule.

**Warning signs:**
- Alert volume jumps immediately after content updates.
- High benign closure rate on newly enabled rules.
- Frequent emergency disablement of “noisy” content packs.

**Phase to address:**
Phase 5

---

### Pitfall 12: Missing end-to-end lineage and data-quality SLOs

**What goes wrong:**
You cannot prove where events were lost or transformed incorrectly between collector -> Kafka -> normalizer -> correlator -> OpenSearch -> alerting.

**Why it happens:**
Telemetry for the telemetry pipeline is not treated as first-class product scope.

**How to avoid:**
Propagate immutable event lineage IDs, measure stage-by-stage loss/latency per tenant/source, and define SLOs for ingestion completeness, correlation latency, and search freshness with alerting on drift.

**Warning signs:**
- Incident reviews rely on guesswork for “where events vanished.”
- Stage-level counts cannot be reconciled during outages.
- Tenant-specific ingestion regressions are found only by analysts.

**Phase to address:**
Phase 6

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Use one global “security_events” index pattern for all tenants | Fast setup | Cross-tenant blast radius, query hotspots, hard RBAC auditing | Never in production |
| Enable broad dynamic mapping to ingest anything | Faster onboarding | Mapping explosion, unstable search performance | Only in short-lived sandbox environments |
| Store suppression/dedupe only in Redis with default memory policy | Low latency, easy implementation | State loss under pressure, duplicate alerts | Only if state is fully reconstructable from Kafka and tested |
| Roll out full rule pack at once | Instant coverage perception | Alert storms, analyst fatigue, mass disablements | Never; use staged rollout |
| Skip replay tests after parser or rule changes | Faster deploy | Undetected regressions and missed detections | Only for emergency hotfix with immediate follow-up replay test |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Source collectors -> Kafka | No deterministic partition key | Partition by `tenant_id + stable entity key` for ordering-sensitive correlation |
| Kafka -> Normalizer | Drop parse errors silently | Route invalid events to DLQ with reason codes and triage SLA |
| Normalizer -> OpenSearch | Let ingest pipeline fail without observability | Use `on_failure` tags plus failure metrics and alerting |
| Correlator -> Redis | Pub/Sub used for critical guaranteed delivery | Use Streams + ack/claim or Kafka for durable workflow steps |
| Correlator -> OpenSearch Alerts | No idempotency key on alert writes | Write with deterministic dedupe key to prevent replay duplicates |
| Dashboards -> Tenant data | Assume tenant/workspace controls data access | Enforce FGAC on indexes/documents independently from UI tenancy |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Unbounded field growth per index | Heap pressure, slower queries, mapping bloat | Field budgets, strict templates, controlled dynamic mapping | Usually after onboarding several heterogeneous sources |
| Deep pagination with `from/size` | Slow pages, duplicates/inconsistent paging | Use `search_after`/scroll patterns for deep retrieval | Beyond 10,000 result window |
| Tenant-agnostic routing | Single-node hotspots | Tenant-aware routing with skew checks | During bursty large-tenant ingestion |
| High-cardinality aggregations on hot data | Circuit breaker trips, p99 spikes | Pre-aggregate, guard expensive queries, optimize fields | During incident hunts over broad time ranges |
| Over-frequent refresh under heavy ingest | Indexing throughput collapse | Tune refresh interval by workload profile | Around sustained high EPS ingest periods |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Broad wildcard index permissions in analyst roles | Cross-tenant data exposure | Principle-of-least-privilege role design + permission tests |
| DLS/FLS roles with write privileges | Integrity and visibility inconsistencies | Split writer identities from restricted reader identities |
| Relying on filtered aliases for data security | Incomplete enforcement paths | Use FGAC (index/document/field controls) as security boundary |
| Shared service credentials across tenants | Lateral tenant impact and weak auditability | Tenant-scoped service identities and per-tenant API keys/certs |
| No encryption/auth hardening on internal pipeline links | Credential/data interception risk | TLS/mTLS and rotated credentials across Kafka, Redis, OpenSearch |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Mixed raw and normalized fields in query UX | Analysts write brittle queries and miss events | Default to normalized schema in UI with raw field drill-down |
| No clear tenant/time-scope indicator in investigation views | Cross-tenant confusion, wrong conclusions | Persistent scope badges and explicit query context |
| Alert detail lacks event lineage (raw -> normalized -> rule hit) | Slow triage and low trust in detections | Show transformation trail and contributing events inline |
| Uniform dashboards for all MSSP roles | SOC leads and tier-1 analysts both lose efficiency | Role-based default views and saved-query packs |
| No explainability for suppression/dedup decisions | Analysts think SIEM is dropping alerts randomly | Show suppression rule, key, and expiry metadata per alert |

## "Looks Done But Isn't" Checklist

- [ ] **Multi-tenancy:** UI tenants/workspaces configured, but RBAC/DLS/FLS cross-tenant penetration tests are passing.
- [ ] **Ingestion:** EPS looks healthy, but source-to-index loss accounting and DLQ triage are operational.
- [ ] **Normalization:** Parsers are shipped, but required canonical fields are enforced per source with CI tests.
- [ ] **Correlation:** Rules trigger in demos, but late/out-of-order replay tests pass with defined grace semantics.
- [ ] **Search:** Dashboards load fast, but p95/p99 at target EPS and tenant skew are validated under load.
- [ ] **Retention:** ISM policies exist, but lookback coverage for detections/cases is proven with restore drills.
- [ ] **Detection content:** Rule pack is enabled, but false-positive baselines and staged rollout controls exist.
- [ ] **Operations:** Monitoring exists, but lineage-based stage reconciliation can locate data loss quickly.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Tenant data leak due access-control design | HIGH | Freeze exposure path, rotate credentials/tokens, rebuild role model, run tenant impact audit, add automated authorization tests |
| Mapping explosion in production indexes | HIGH | Freeze new dynamic fields, reindex into corrected templates, prune query surfaces, backfill with schema controls |
| Undetected ingestion loss | MEDIUM | Replay from Kafka retention, process DLQ backlog, patch parser, compare reconciled counts before closure |
| Correlation misses from late-event handling | MEDIUM | Expand grace policy, replay affected windows, dedupe alert outputs, publish corrected incident timeline |
| Redis state loss causing duplicate/reopened alerts | MEDIUM | Reconstruct state from Kafka/OpenSearch, enforce durable Redis profile, add idempotent alert keys |
| Retention mismatch blocks investigation | HIGH | Restore snapshots/cold data, rerun detections for affected period, update retention matrix and ISM policies |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Dashboards tenancy mistaken for data isolation | Phase 1 | Automated cross-tenant access tests fail closed |
| DLS/FLS role-composition leaks | Phase 1 | Effective-permission tests for real multi-role users |
| Normalization debt | Phase 2 | Required-field compliance dashboards per source |
| Mapping explosion | Phase 2 | Field-budget alerts and template conformance checks |
| Silent ingestion loss | Phase 2 | Source->topic->index reconciliation SLOs met |
| Kafka semantics misconfiguration | Phase 3 | Replay/idempotency tests show no duplicate/missing side effects |
| Processing-time correlation errors | Phase 3 | Late-event simulation tests with expected alert outcomes |
| Redis durability misuse | Phase 3 | Failure-injection tests preserve/reconstruct critical state |
| Noisy-neighbor search collapse | Phase 4 | Load tests at tenant-skew profile meet p95/p99 SLO |
| Retention/lookback mismatch | Phase 4 | Rule lookback coverage matrix validated against ISM |
| Untested rule-pack rollout | Phase 5 | Rule CI pass + canary rollout quality gates |
| Missing lineage/SLO instrumentation | Phase 6 | Incident drills can localize loss/corruption stage in minutes |

## Sources

- OpenSearch Dashboards multi-tenancy/workspaces docs: https://docs.opensearch.org/latest/security/multi-tenancy/tenant-index/ and https://docs.opensearch.org/3.0/dashboards/workspace/workspace/
- OpenSearch DLS/FLS docs: https://docs.opensearch.org/docs/security/access-control/document-level-security/ and https://docs.opensearch.org/latest/security/access-control/field-level-security/
- OpenSearch mapping explosion and field limits: https://docs.opensearch.org/latest/mappings/mapping-explosion/
- OpenSearch pagination and deep-page limits: https://docs.opensearch.org/latest/search-plugins/searching-data/paginate/
- OpenSearch routing and hotspot caveat: https://docs.opensearch.org/3.0/search-plugins/searching-data/search-shard-routing/
- OpenSearch ISM hot/warm/delete and rollover: https://docs.opensearch.org/docs/3.0/im-plugin/ism/policies/
- OpenSearch ingest failure handling: https://docs.opensearch.org/latest/ingest-pipelines/pipeline-failures/
- Apache Kafka producer configs (idempotence/order): https://kafka.apache.org/41/configuration/producer-configs/
- Apache Kafka consumer configs (auto commit/reset semantics): https://kafka.apache.org/41/configuration/consumer-configs/
- Apache Kafka Streams time semantics/grace/out-of-order: https://kafka.apache.org/25/streams/core-concepts/ and https://kafka.apache.org/41/streams/developer-guide/config-streams/
- Apache Kafka Connect DLQ and error handling: https://kafka.apache.org/30/kafka-connect/user-guide/
- Redis Pub/Sub delivery semantics: https://redis.io/docs/latest/develop/interact/pubsub/
- Redis Streams pending/claim mechanics: https://redis.io/docs/latest/commands/xpending/ and https://redis.io/docs/latest/commands/xautoclaim/
- Redis eviction policies: https://redis.io/docs/latest/develop/reference/eviction/
- Redis persistence durability tradeoffs: https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/
- ECS references for SIEM normalization expectations: https://www.elastic.co/docs/reference/ecs and https://www.elastic.co/guide/en/security/current/siem-field-reference.html/
- OCSF schema repository: https://github.com/ocsf/ocsf-schema
- Sigma rule guidance (false positives, filters, conditions): https://sigmahq.io/docs/basics/rules.html and https://sigmahq.io/docs/meta/filters.html

---
*Pitfalls research for: Multi-tenant enterprise SIEM platform*
*Researched: 2026-02-26*
