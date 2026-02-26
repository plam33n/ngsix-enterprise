# Feature Research

**Domain:** Enterprise SIEM platform (MSSP-focused, multi-tenant)
**Researched:** 2026-02-26
**Confidence:** MEDIUM-HIGH

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these means the product is not enterprise-credible.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Multi-source ingestion connectors (cloud, endpoint, identity, network, SaaS) | Competing SIEMs ship broad connector catalogs and parser coverage | HIGH | Must support reliable ingest + replay for bursty sources; prerequisite for all downstream detections |
| Normalization to common schema + enrichment | Enterprise SOCs expect cross-source pivots in one query model | HIGH | Use stable schema and enrichment contracts; dependency for correlation and analyst productivity |
| High-performance search and investigation pivots | Fast historical query and entity pivots are core SIEM workflow | HIGH | Requires index strategy + tiered storage awareness; directly affects MTTR |
| Detection rules engine + prebuilt detection content | Rule-driven detections are baseline in every major SIEM | HIGH | Include managed rule packs, suppression, severity, and ATT&CK mapping |
| Alert pipeline (dedupe, grouping, triage states) | SOC teams need manageable alert volume and triage workflow | MEDIUM | Should support ownership, status transitions, and alert-to-case conversion |
| Incident/case management | Analysts expect native incident handling, evidence, and collaboration | MEDIUM | Minimum: assignment, status, notes, evidence timeline, escalation |
| RBAC + tenant isolation + audit logging | Enterprise/MSSP procurement requires strict access controls and traceability | HIGH | Foundational for MSSP shared-cluster model; must precede broad customer rollout |
| Threat intelligence ingestion and indicator matching | Threat intel matching is standard detection enrichment in enterprise SIEM | MEDIUM | Start with indicator feeds + rule match operators; expand to scoring later |
| Compliance reporting and retention controls | Buyers expect compliance-aligned retention/report exports | MEDIUM | Must map to configurable hot/warm/cold retention targets in PROJECT.md |
| API + content lifecycle (rule import/export/versioning) | Detection teams expect repeatable content promotion workflows | MEDIUM | Needed for scale in MSSP operations and change control |

### Differentiators (Competitive Advantage)

Features that can differentiate this v1 in MSSP and enterprise evaluations.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Deterministic ingest reliability SLOs (50k EPS monocluster target) | Turns "can ingest" into measurable trust for MSSP operations | HIGH | Includes queue/backpressure policy, replay guarantees, and per-tenant ingest health |
| Explainable multi-event correlation timelines | Reduces analyst effort by showing why alerts were linked, not just that they were | HIGH | Correlator output should be human-auditable and attached to cases |
| AI-assisted incident summary + next-step suggestions (grounded in case evidence) | Accelerates triage without forcing autonomous response risk | MEDIUM | Keep human-in-the-loop; citations to underlying events/evidence required |
| MSSP-first tenancy UX (cross-tenant operations with strict guardrails) | Better operator throughput than single-tenant-first SIEM UX | HIGH | Shared analyst workflows + hard tenant boundaries + scoped delegation |
| Detection simulation/backtesting on historical data before enablement | Improves detection quality and reduces noisy production launches | HIGH | Depends on query replay and labeled/known-good evaluation datasets |
| Cost-aware data tiering insights (signal value vs storage cost) | Helps MSSPs keep margins while preserving detection coverage | MEDIUM | Uses retention/access telemetry to recommend hot/warm/cold adjustments |

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Full SOAR/playbook orchestration in v1 | Promise of end-to-end response automation | Expands scope dramatically before SIEM fundamentals are stable | Ship alert/case APIs and limited guided actions first |
| "Ingest everything forever" retention defaults | Fear of missing forensic data | Unsustainable storage cost and query degradation | Tiered retention defaults + archive/export patterns |
| Autonomous remediation by default | Desire to reduce analyst workload | High blast radius from false positives and tenant risk | Human-approved response recommendations |
| Full packet capture/NDR parity in v1 SIEM | Deeper network forensics appeal | Separate data/compute problem that can derail SIEM roadmap | Integrate with NDR sources instead of native packet stack |
| Per-tenant dedicated clusters from day one | Maximum isolation expectation | Slows delivery and raises ops overhead too early | Shared cluster with strong logical isolation, then offer premium dedicated mode later |

## Feature Dependencies

```text
Ingestion connectors
    -> Normalization + enrichment
        -> Search + pivots
            -> Detection rules + correlation
                -> Alert triage
                    -> Incident/case workflows

RBAC + tenant isolation + audit logging
    -> (required by) Search, Detection, Cases, Reporting

Threat intelligence ingestion
    -> Enrichment
    -> Detection quality (indicator/risk context)

Historical data quality + search replay
    -> Detection simulation/backtesting

Case timeline quality
    -> AI incident summary + next-step suggestions
```

### Dependency Notes

- **Normalization depends on ingestion reliability:** parser/schema quality collapses when ingest ordering and replay are weak.
- **Detection depends on normalized searchable data:** rules and correlation are only as good as shared fields and query latency.
- **Case management depends on alert semantics:** noisy/duplicated alerts create unusable case workflows.
- **AI assistance depends on evidence-rich cases:** summaries without traceable evidence reduce analyst trust.
- **MSSP UX depends on RBAC/tenant controls:** cross-tenant operations cannot ship safely without strict boundary enforcement.

## MVP Definition

### Launch With (v1)

- [x] Reliable ingestion + normalization for prioritized sources (logs, EDR, cloud security events)
- [x] Search/investigation core with fast pivots across normalized data
- [x] Detection + correlation + alert triage baseline
- [x] Basic case lifecycle with escalation support
- [x] RBAC + tenant isolation + audit logging
- [x] Bounded AI assist: incident summary + suggested next steps with evidence links

### Add After Validation (v1.x)

- [ ] Detection simulation/backtesting workflow and promotion gates
- [ ] Cost-aware retention/tiering advisor
- [ ] Broader connector marketplace and content pack ecosystem

### Future Consideration (v2+)

- [ ] SOAR-grade orchestration and external ticketing bi-directional sync
- [ ] Dedicated per-tenant cluster deployment option
- [ ] Native deep packet/network analytics modules

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Ingestion + normalization foundation | HIGH | HIGH | P1 |
| Search + investigation pivots | HIGH | HIGH | P1 |
| Detection/correlation + alert triage | HIGH | HIGH | P1 |
| Case lifecycle | HIGH | MEDIUM | P1 |
| RBAC + tenant isolation + audit | HIGH | HIGH | P1 |
| AI-assisted incident summary (bounded) | HIGH | MEDIUM | P1 |
| Detection backtesting/simulation | MEDIUM-HIGH | HIGH | P2 |
| Cost-aware tiering advisor | MEDIUM | MEDIUM | P2 |
| Full SOAR orchestration | MEDIUM | HIGH | P3 |

**Priority key:**
- P1: Must have for launch
- P2: Should have after launch validation
- P3: Defer

## Competitor Feature Analysis

| Feature | Splunk Enterprise Security | Microsoft Sentinel | Our Approach |
|---------|----------------------------|--------------------|--------------|
| Detection content + correlation | Mature correlation/risk-based alerting and content ecosystem | Built-in analytics rules/content hub and fusion-style correlation | Ship focused high-signal correlation with explainability first |
| Case/incident workflow | Incident review and investigation workflows | Incident creation/assignment/investigation workflow | Keep workflow lightweight but analyst-fast for MSSP teams |
| Threat intel integration | Threat intel framework and enrichment | TI integration and enrichment within analytics/investigation | Start with indicator ingestion + matching, expand to scoring later |
| Multi-tenant operations | Enterprise-grade RBAC and segmentation patterns | MSSP/cross-tenant operational patterns in Sentinel docs | Make shared-cluster MSSP operations a first-class UX path |
| AI assistance | Expanding AI-assisted SOC tooling | Copilot integration in Sentinel operations | Bound AI to evidence-grounded summaries/recommendations in v1 |

## Sources

- Microsoft Sentinel documentation: https://learn.microsoft.com/en-us/azure/sentinel/get-started
- Microsoft Sentinel data connectors: https://learn.microsoft.com/en-us/azure/sentinel/data-connectors-reference
- Microsoft Sentinel built-in detections and MSSP token support: https://learn.microsoft.com/en-us/azure/sentinel/tutorial-detect-threats-built-in
- Google Security Operations parser coverage: https://cloud.google.com/chronicle/docs/ingestion/default-parsers
- Google Security Operations search and detections: https://cloud.google.com/chronicle/docs/reference/search-intro
- Google Security Operations default detection rules: https://cloud.google.com/chronicle/docs/detection/default-rules
- Elastic Security detection rules: https://www.elastic.co/docs/solutions/security/detect-and-alert/about-detection-rules
- Elastic Security cases: https://www.elastic.co/docs/solutions/security/investigate/cases
- Elastic role/space segmentation: https://www.elastic.co/docs/deploy-manage/manage-spaces
- Splunk Enterprise Security manual: https://docs.splunk.com/Documentation/ES/latest/Admin/Howtousethismanual
- Splunk ES risk-based alerting: https://docs.splunk.com/Documentation/ES/latest/RBA/Howriskbasedalertingworks
- Splunk ES threat intelligence framework: https://docs.splunk.com/Documentation/ES/latest/TI/Threatintelligenceframeworkoverview

---
*Feature research for: Enterprise SIEM platform*
*Researched: 2026-02-26*