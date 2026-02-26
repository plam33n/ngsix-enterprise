# Stack Research

**Domain:** Enterprise SIEM for MSSP multi-tenant operations (OpenSearch + Kafka + Redis + correlator)
**Researched:** 2026-02-26
**Confidence:** HIGH (core), MEDIUM (edge integrations)

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| Kubernetes | 1.35.1 | Self-hosted orchestration for SIEM services | Standard enterprise control plane in 2026 for stateful + stateless workloads, with mature autoscaling and ecosystem support. | HIGH |
| OpenSearch + OpenSearch Dashboards | 3.5.0 | Multi-tenant search, analytics, dashboards, alerting views | OpenSearch is the practical default for self-hosted SIEM search at scale; native security and multi-tenancy features fit MSSP isolation needs. | HIGH |
| Apache Kafka (KRaft mode) | 4.1.1 (production pin), 4.2.0 (latest) | Durable event backbone for raw + normalized telemetry | Kafka remains the standard high-throughput, replayable backbone for SIEM pipelines. Pin 4.1.1 now for strongest operator support; move to 4.2 after validation. | HIGH |
| Redis OSS | 8.6.1 | Hot state cache, dedup windows, suppression keys, fast counters | Redis provides low-latency shared state for correlator and API paths that do not belong in OpenSearch or Kafka topics. | HIGH |
| Apache Flink | 2.1.1 | Stateful stream correlation and windowed detections | For enterprise SIEM correlation, Flink is a stronger default than ad-hoc consumers because it provides checkpointing, event-time semantics, and controlled state growth. | HIGH |
| PostgreSQL | 18.3 | Control-plane metadata (tenants, users, cases, rules, config) | SIEM control-plane data is relational and transactional; Postgres minimizes complexity versus forcing metadata into search or cache layers. | HIGH |

### Supporting Libraries

| Library | Version | Purpose | When to Use | Confidence |
|---------|---------|---------|-------------|------------|
| OpenTelemetry Collector | 0.146.1 | Standard telemetry intake and routing | Use as default ingestion gateway for OTLP/syslog adapters and backpressure-aware routing into Kafka/Data Prepper. | HIGH |
| Fluent Bit | 4.2.3 | Lightweight log shipping and edge parsing | Use for endpoint/agent-side collection where footprint and high-throughput parsing matter. | HIGH |
| OpenSearch Data Prepper | 2.14.0 | Normalization/enrichment pipelines into OpenSearch | Use for OpenSearch-bound pipeline stages (schema mapping, enrichment, transformation) after Kafka fan-out. | HIGH |
| Apicurio Registry | 3.1.7 | Event schema registry (Avro/JSON Schema/Protobuf) | Use when multiple producers/consumers share normalized event contracts and you need schema evolution controls. | HIGH |
| Prometheus + Grafana | 3.10.0 + 12.4.0 | Platform observability | Use for SLOs on ingest lag, correlation latency, queue depth, shard pressure, and tenant isolation health. | HIGH |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Strimzi Kafka Operator 0.50.1 | Kafka lifecycle on Kubernetes | Best current operator path; note this release line includes Kafka images through 4.1.1. |
| cert-manager 1.19.4 | TLS cert issuance/rotation | Required for mTLS between ingest, Kafka, correlator, and OpenSearch in multi-tenant MSSP deployments. |
| Helm 4.1.1 | Packaging/deployment | Use pinned chart versions and explicit image tags per environment for reproducible rollouts. |
| OpenTofu 1.11.5 | IaC for infra provisioning | Prefer module-driven environment parity across staging/prod clusters. |

## Installation

```bash
# Platform operators
helm repo add strimzi https://strimzi.io/charts/
helm repo add jetstack https://charts.jetstack.io
helm upgrade --install strimzi-kafka-operator strimzi/strimzi-kafka-operator --version 0.50.1 -n kafka --create-namespace
helm upgrade --install cert-manager jetstack/cert-manager --version v1.19.4 -n cert-manager --create-namespace --set crds.enabled=true

# Core components (pin image/application versions explicitly)
# OpenSearch 3.5.0, Kafka 4.1.1 (or 4.2.0 after validation), Redis 8.6.1, Flink 2.1.1, Postgres 18.3
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Flink 2.1.1 for correlation | Kafka Streams | Use Kafka Streams only when detection logic is simple, team is small, and you do not need Flink-grade state/timer semantics. |
| OpenSearch 3.5.0 | Elasticsearch 8.x | Use Elasticsearch only if your org already has enterprise Elastic licensing and standardized Elastic ops/tooling. |
| Kafka 4.1.1/4.2.0 | Apache Pulsar | Use Pulsar when tenant-level topic isolation and geo-replication are first-class requirements from day 1 and team has Pulsar expertise. |
| Redis 8.6.1 | KeyDB/Dragonfly | Use alternatives only after benchmark proof under your exact SIEM hot-key + TTL + failover patterns. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Kafka with ZooKeeper-era deployment patterns | Kafka 4.x is KRaft-first; ZooKeeper-era operational assumptions add migration and reliability risk. | Kafka KRaft clusters managed by Strimzi/manual KRaft-native operations. |
| Redis Pub/Sub as the primary event backbone | Pub/Sub has no durable replay; SIEM pipelines need auditability and reprocessing after failures. | Kafka topics for durable transport; Redis only for hot state/caching. |
| Pushing all correlation into OpenSearch queries/scripts | Search engines are not ideal for high-rate event-time stateful CEP; this causes cost and latency spikes. | Flink-based correlator with bounded state + checkpointing, then index outcomes to OpenSearch. |
| Per-tenant dedicated clusters in v1 | Explodes operational overhead before PMF and slows feature delivery for MSSP workflows. | Shared cluster with strict logical isolation, DLS/FLS, tenant-aware routing, and per-tenant quotas. |

## Stack Patterns by Variant

**If targeting initial monocluster (up to ~50k EPS):**
- Use one Kafka cluster, one OpenSearch domain, one Flink deployment with tenant-partitioned state.
- Because this minimizes ops surface while preserving replay, isolation controls, and room for vertical + horizontal scaling.

**If targeting >50k EPS or strict tenant isolation tiers:**
- Split ingest and query workloads into separate node pools/clusters; move high-tier tenants to isolated Kafka topics and index templates.
- Because noisy-neighbor control and predictable SLOs become more important than infra simplicity.

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| OpenSearch 3.5.0 | OpenSearch Dashboards 3.5.0 | Keep OpenSearch and Dashboards on matching major/minor versions. |
| Strimzi 0.50.1 | Kafka 4.0.0 / 4.0.1 / 4.1.0 / 4.1.1 | 0.50.1 release artifacts currently include Kafka images through 4.1.1. |
| Kafka 4.2.0 | Native/manual Kafka deployments | Adopt after operator/image support and upgrade rehearsal in staging. |
| OTel Collector 0.146.1 | Data Prepper 2.14.0 (OTLP path) | Validate pipeline schemas and backpressure settings in soak tests before prod. |

## Sources

- https://docs.opensearch.org/latest/releases/ - verified OpenSearch current release stream (3.5.0)
- https://github.com/opensearch-project/OpenSearch/releases/tag/3.5.0 - verified OpenSearch 3.5.0 release
- https://kafka.apache.org/downloads - verified Kafka current release (4.2.0)
- https://kafka.apache.org/blog/2025/03/18/apache-kafka-4.0.0-release-announcement/ - verified Kafka 4.x KRaft-era baseline
- https://github.com/strimzi/strimzi-kafka-operator/releases/tag/0.50.1 - verified operator version and bundled Kafka image set
- https://github.com/redis/redis/releases/tag/8.6.1 - verified Redis current stable release
- https://flink.apache.org/downloads/ - verified Flink current stable release (2.1.1)
- https://github.com/open-telemetry/opentelemetry-collector/releases/tag/v0.146.1 - verified OTel Collector version
- https://github.com/fluent/fluent-bit/releases/tag/v4.2.3 - verified Fluent Bit version
- https://github.com/opensearch-project/data-prepper/releases/tag/2.14.0 - verified Data Prepper version
- https://github.com/Apicurio/apicurio-registry/releases/tag/3.1.7 - verified schema registry version
- https://www.postgresql.org/docs/release/ - verified PostgreSQL current release line (18.3)
- https://github.com/kubernetes/kubernetes/releases/tag/v1.35.1 - verified Kubernetes version
- https://github.com/cert-manager/cert-manager/releases/tag/v1.19.4 - verified cert-manager version
- https://github.com/helm/helm/releases/tag/v4.1.1 - verified Helm version
- https://github.com/opentofu/opentofu/releases/tag/v1.11.5 - verified OpenTofu version
- https://github.com/prometheus/prometheus/releases/tag/v3.10.0 - verified Prometheus version
- https://github.com/grafana/grafana/releases/tag/v12.4.0 - verified Grafana version

---
*Stack research for: Enterprise MSSP SIEM (greenfield)*
*Researched: 2026-02-26*
