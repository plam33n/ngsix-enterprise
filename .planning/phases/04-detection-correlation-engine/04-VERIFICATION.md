---
phase: 04-detection-correlation-engine
verified: 2026-02-27T01:18:50Z
status: human_needed
score: 16/16 must-haves verified
human_verification:
  - test: "Alert detail UX in running web app"
    expected: "Analyst can open an alert and clearly read explainability metadata, compact evidence cards, and deterministic expand/collapse behavior."
    why_human: "Automated tests validate view-model contracts, but visual hierarchy/readability and full interaction flow need manual UI validation."
  - test: "End-to-end correlation alert persistence against real OpenSearch"
    expected: "Create-only writes reject duplicates with production error surfaces while preserving idempotent behavior under retry/replay."
    why_human: "Unit tests cover in-memory and adapter logic, but production OpenSearch behavior and operational wiring need environment validation."
---

# Phase 4: Detection & Correlation Engine Verification Report

**Phase Goal:** Detection engineers manage correlation content and analysts receive explainable high-signal alerts.
**Verified:** 2026-02-27T01:18:50Z
**Status:** human_needed
**Re-verification:** No - initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Detection engineer can create/edit rule drafts without auto-activation. | ✓ VERIFIED | `registerRuleRoutes.createRuleDraft/editRuleDraft` and lifecycle tests confirm draft-first flow with null active pointer. |
| 2 | Rule activation requires syntax + dry-run gates before active pointer mutation. | ✓ VERIFIED | `validateRuleSyntax` + `runRuleDryRun` invoked before `activateRuleVersion`; tests assert `RULE_VALIDATION_FAILED` and `RULE_DRY_RUN_FAILED`. |
| 3 | Active rules can be disabled immediately while version history remains immutable. | ✓ VERIFIED | `deactivateRule` updates active pointer; version history preserved in store and tests. |
| 4 | Rule packs are versioned with explicit reversible active selection. | ✓ VERIFIED | `createDraft/activate/deactivate` in `rule-packs.ts` plus CAS pointer tests in `rule-pack-versioning.spec.ts`. |
| 5 | Correlation runs on event time (not ingest order). | ✓ VERIFIED | `evaluateEventTimeOrder` sorts accepted events by `eventTimeMs` with ingest tie-breaks. |
| 6 | Out-of-order events within lateness window still match rules. | ✓ VERIFIED | `accepted_late` path in watermark policy and out-of-order tests for sequence/threshold. |
| 7 | Beyond-watermark late events are dropped with explicit reason + counters. | ✓ VERIFIED | `lateDropReason` persisted in run metadata and validated in tests. |
| 8 | Correlation run metadata is deterministic and traceable. | ✓ VERIFIED | `buildRunId` uses deterministic inputs; repeated executions yield stable run ID in tests. |
| 9 | Repeated trigger patterns do not emit duplicate alerts. | ✓ VERIFIED | Shared dedupe key + create-only alert writer + duplicate-write decision path. |
| 10 | Suppression windows reduce repeat alerts while tracking counters/references. | ✓ VERIFIED | `suppressionStore.evaluate` produces suppress decisions and increments counters. |
| 11 | Severity/context changes can reopen/escalate within suppression window. | ✓ VERIFIED | `severityIncreased/contextChanged` branches emit escalated alerts; tests cover both. |
| 12 | Alert writes are idempotent under replay/retry conditions. | ✓ VERIFIED | `op_type: "create"` write path and duplicate handling in writer + tests. |
| 13 | Analyst can open alert detail with explainability metadata and sequence context. | ✓ VERIFIED | `buildAlertDetailContract` + `handleAlertDetailRequest` return explainability contract; tests assert fields. |
| 14 | Evidence items include tenant-scoped deep links and context. | ✓ VERIFIED | `buildEvidenceDeepLink` enforces `tenantId/eventIds` params; route tests assert tenant-scoped links. |
| 15 | Alert metadata includes rule pack/version/run/evaluated timestamp. | ✓ VERIFIED | `normalizeMetadata` maps `rule_pack/rule_version/correlation_run_id/evaluated_at` into contracts. |
| 16 | Evidence defaults compact with deterministic expanded payload support. | ✓ VERIFIED | `default_view: "compact"`, UI state toggle and expansion behavior covered in web tests. |

**Score:** 16/16 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
| --- | --- | --- | --- |
| `services/rule-service/src/rules/rule-version-store.ts` | Immutable rule/pack versions + active pointers | ✓ VERIFIED | Substantive store with CAS token checks and lifecycle operations; consumed by rule routes + correlator. |
| `services/rule-service/src/routes/rule-packs.ts` | Pack create/version/activate/deactivate routes | ✓ VERIFIED | Route handlers call version-store APIs with deterministic errors and tenant write guard. |
| `infra/opensearch/detection-rules-template.json` | Deterministic rule metadata mapping | ✓ VERIFIED | Strict mapping includes active pointer/version metadata fields. |
| `services/correlator/src/runtime/event-time-engine.ts` | Event-time ordering + watermark-aware eval | ✓ VERIFIED | Implements accepted-late/dropped-late paths and emits run metrics inputs. |
| `services/correlator/src/runtime/patterns.ts` | Sequence/threshold evaluators | ✓ VERIFIED | Deterministic pattern matching logic with window constraints. |
| `infra/opensearch/correlation-runs-template.json` | Run metadata schema with late counters | ✓ VERIFIED | Strict mapping for watermark, late counters, dropped late reasons. |
| `services/correlator/src/state/dedupe-key.ts` | Canonical dedupe key tuple builder | ✓ VERIFIED | Centralized `rule|tenant|entity|bucket` key logic used by runner. |
| `services/correlator/src/state/suppression-store.ts` | Suppression lease + counter behavior | ✓ VERIFIED | Emits new-window/escalated/within-window decisions with counters. |
| `services/correlator/src/output/alert-writer.ts` | Create-only idempotent alert persistence | ✓ VERIFIED | OpenSearch writer enforces `op_type: create` and duplicate detection. |
| `services/query-api/src/routes/alerts.ts` | Alert list/detail explainability contracts | ✓ VERIFIED | Tenant context enforcement + contract mapping + deterministic errors. |
| `services/query-api/src/alerts/alert-evidence.ts` | Deep-link + compact/expanded evidence mapping | ✓ VERIFIED | Contract builder includes required metadata, evidence payload shape, and links. |
| `apps/web/src/features/alerts/alert-detail.ts` | Alert detail explainability/evidence rendering model | ✓ VERIFIED | View model/state supports compact default and deterministic evidence expansion toggles. |

### Key Link Verification

| From | To | Via | Status | Details |
| --- | --- | --- | --- | --- |
| `routes/rules.ts` | `rules/rule-validation.ts` | activation preflight validate + dry-run | ✓ WIRED | `validateRuleSyntax` and `runRuleDryRun` called before `activateRuleVersion`. |
| `routes/rule-packs.ts` | `rules/rule-version-store.ts` | create/activate/deactivate API calls | ✓ WIRED | Route handlers call store create + activate + deactivate methods. |
| `routes/rules.ts` | `audit-event-schema` | auditable rule transitions | ✓ WIRED | Emits `category: rule_configuration` events for draft/activate/deactivate actions. |
| `correlation-runner.ts` | `rule-version-store.ts` | load active versions pre-eval | ✓ WIRED | Reads active pointer and version list before pattern execution. |
| `event-time-engine.ts` | `watermark-policy.ts` | global lateness/watermark application | ✓ WIRED | Uses `GlobalWatermarkPolicy.evaluate` on each event. |
| `correlation-runner.ts` | run metadata mapping/template | accepted/dropped late metrics | ✓ WIRED | Metadata record includes accepted/dropped late counts and reasoned drops. |
| `correlation-runner.ts` | `state/dedupe-key.ts` | canonical dedupe identity | ✓ WIRED | Uses `buildDedupeKey` for per-match output decisions. |
| `correlation-runner.ts` | `state/suppression-store.ts` | suppression lease/counter decisions | ✓ WIRED | Evaluates suppression, emits suppress/escalate decisions with counters. |
| `output/alert-writer.ts` | alert template contract | create-only alert documents | ✓ WIRED | Writes include dedupe/suppression/explainability fields with create-only semantics. |
| `routes/alerts.ts` | `alerts/alert-evidence.ts` | detail contract mapping | ✓ WIRED | Uses `buildAlertDetailContract`; exposes rule pack/version/run/evaluated fields. |
| `alerts/alert-evidence.ts` | query scope conventions | tenant-safe evidence deep links | ✓ WIRED | Deep links include tenantId and bounded event/time parameters. |
| `web/alert-detail.ts` | query-api alert contract | compact/expand evidence + explainability | ✓ WIRED | UI model consumes explain/evidence shape and exposes deep-link/toggle behavior. |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| DET-01 | 04-01-PLAN.md | Create/edit/enable/disable correlation rules | ✓ SATISFIED | Draft-first lifecycle, explicit activate/deactivate routes, lifecycle tests passing. |
| DET-02 | 04-02-PLAN.md | Event-time correlation with out-of-order handling | ✓ SATISFIED | Watermark/event-time engine + out-of-order/late-drop tests passing. |
| DET-03 | 04-03-PLAN.md | Dedupe/suppression to reduce duplicates | ✓ SATISFIED | Dedupe key + suppression store + idempotent writer + regression tests passing. |
| DET-04 | 04-01-PLAN.md | Versioned rule-pack management | ✓ SATISFIED | Immutable pack versions with CAS activation/deactivation and tests. |
| DET-05 | 04-04-PLAN.md | Explainable alert context + linked evidence | ✓ SATISFIED | Alert detail contract + tenant-safe evidence links + web explainability tests. |

Orphaned requirements check: none (all Phase 4 DET IDs in REQUIREMENTS traceability appear in Phase 04 plan frontmatter).

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| --- | --- | --- | --- | --- |
| None | - | No TODO/FIXME/placeholder stubs or blocker anti-patterns found in Phase 04 key files. | - | No blocker identified. |

### Human Verification Required

### 1. Alert Detail UX in Running App

**Test:** Open an alert detail page in the live web app and inspect explainability sections/evidence cards through compact and expanded states.
**Expected:** Metadata, sequence summary, matched conditions, and evidence cards are readable, coherent, and deep-link actions navigate correctly.
**Why human:** Visual hierarchy/readability and interactive UX quality cannot be fully validated by static/view-model tests.

### 2. OpenSearch Idempotent Write Behavior in Environment

**Test:** Execute correlation replay/retry sequences against real OpenSearch-backed alert index.
**Expected:** First write succeeds, duplicate retries are rejected as create conflicts without duplicate alert records.
**Why human:** Production adapter/runtime behavior with real backend responses and operational wiring is environment-dependent.

### Gaps Summary

No implementation gaps found in automated verification. Phase goal is met in code and tests; human checks remain for UI quality and production integration behavior.

---

_Verified: 2026-02-27T01:18:50Z_
_Verifier: Claude (gsd-verifier)_
