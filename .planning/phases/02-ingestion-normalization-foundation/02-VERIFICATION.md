---
phase: 02-ingestion-normalization-foundation
verified: 2026-02-26T22:59:02Z
status: gaps_found
score: 11/12 must-haves verified
gaps:
  - truth: "Quality degradation triggers source-level detection auto-pause and operator alerting instead of silent drift."
    status: failed
    reason: "SourceQualityMonitor is implemented and unit-tested but not wired into runtime normalization outcomes."
    artifacts:
      - path: "services/ingest-normalizer/src/source-quality-monitor.ts"
        issue: "No production import/callers found; only referenced from unit tests."
    missing:
      - "Wire normalizer outcomes into SourceQualityMonitor.recordOutcome at runtime and surface emitted alerts to operator path."
---

# Phase 2: Ingestion & Normalization Foundation Verification Report

**Phase Goal:** Raw security telemetry is ingested, normalized, recoverable, and measurable.
**Verified:** 2026-02-26T22:59:02Z
**Status:** gaps_found
**Re-verification:** No - initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Security admin can enable syslog, windows_event, cloud_audit, and edr per tenant only after readiness checks pass. | ✓ VERIFIED | `services/ingest-gateway/src/routes/source-onboarding.ts` enforces day-1 source set and thresholds; covered by `services/ingest-gateway/tests/source-onboarding.spec.ts`. |
| 2 | Source onboarding starts ingest from enable-time forward and never triggers automatic historical backfill. | ✓ VERIFIED | `source-onboarding.ts` rejects backfill requests; `services/ingest-gateway/src/routes/ingest.ts` rejects pre-enable events; tests cover forward-only behavior. |
| 3 | Accepted raw ingest payloads always carry tenant and source attribution fields used by downstream normalization. | ✓ VERIFIED | `services/ingest-gateway/src/routes/ingest.ts` stamps `tenantId/sourceType/sourceId/receivedAt`; attribution asserted in `source-attribution.spec.ts` and `ingestion-foundation-integration.spec.ts`. |
| 4 | Normalizer enforces strict OCSF canonical required fields and routes invalid events to DLQ with explicit reason codes. | ✓ VERIFIED | `services/ingest-normalizer/src/normalizer.ts` uses `validateRequiredCanonicalFields` and `routeToDlq`; covered by `strict-normalization.spec.ts` and integration tests. |
| 5 | Transient processing failures retry with exponential backoff (max 5 attempts) before DLQ placement. | ✓ VERIFIED | `services/ingest-normalizer/src/retry-policy.ts` applies exponential backoff and max 5 attempts; covered by `dlq-routing.spec.ts`. |
| 6 | Quality degradation triggers source-level detection auto-pause and operator alerting instead of silent drift. | ✗ FAILED | `services/ingest-normalizer/src/source-quality-monitor.ts` works in isolation, but repo search shows no production caller wiring normalization outcomes into monitor (only unit test usage). |
| 7 | Operators can replay failed ingestion by tenant + source + time range with a max 72-hour window. | ✓ VERIFIED | `services/ingest-replay/src/replay-job.ts` validates scope/time window; `services/ingest-ops-api/src/routes/replay.ts` exposes start route; covered by replay route/integration tests. |
| 8 | Replay is idempotent through event_id/fingerprint dedupe and preserves progress counters for read/reprocessed/failed/deduplicated. | ✓ VERIFIED | `services/ingest-replay/src/replay-dedupe.ts` + `replay-orchestrator.ts` enforce dedupe and counters; validated in `replay-orchestrator.spec.ts` and `replay-recovery-integration.spec.ts`. |
| 9 | Replay jobs can be paused/resumed and are constrained by global and per-tenant concurrency limits. | ✓ VERIFIED | `replay-orchestrator.ts` enforces limits and pause/resume; covered by `replay-orchestrator.spec.ts` and `replay-routes.spec.ts`. |
| 10 | Priority source events flow through ingest and normalization with tenant/source attribution and canonical fields present. | ✓ VERIFIED | `services/ingest-gateway/tests/ingestion-foundation-integration.spec.ts` validates syslog/windows/cloud_audit/edr flow and canonical field presence. |
| 11 | Invalid events are visible in categorized DLQ views with reason codes and can be replayed after fixes. | ✓ VERIFIED | DLQ reason/category behavior validated by `dlq-routing.spec.ts` and `ingestion-foundation-integration.spec.ts`; replay after fixes validated in `replay-recovery-integration.spec.ts`. |
| 12 | Replay status exposes read/reprocessed/failed/deduplicated counters and supports pause/resume visibility. | ✓ VERIFIED | Counter/status assertions in `replay-routes.spec.ts` and `replay-recovery-integration.spec.ts`. |

**Score:** 11/12 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
| --- | --- | --- | --- |
| `packages/ingest-contracts/src/source-types.ts` | Canonical source identifiers and day-1 source set | ✓ VERIFIED | Exports `MANDATORY_DAY1_SOURCES` and `IngestSourceType`; consumed by gateway routes. |
| `services/ingest-gateway/src/routes/source-onboarding.ts` | Tenant-scoped source enablement with readiness enforcement | ✓ VERIFIED | Substantive threshold/backfill/role checks; used by onboarding tests. |
| `services/ingest-gateway/src/routes/ingest.ts` | Ingest acceptance with source attribution stamping | ✓ VERIFIED | Source-enabled guard + envelope stamping; used by attribution/integration tests. |
| `packages/normalization-schema/src/ocsf-required-fields.ts` | Required canonical field contract | ✓ VERIFIED | Exports `REQUIRED_OCSF_FIELDS` + `validateRequiredCanonicalFields`; used in normalizer. |
| `services/ingest-normalizer/src/dlq-router.ts` | Category-aware DLQ routing | ✓ VERIFIED | Exports `routeToDlq`; called by normalizer and tested. |
| `services/ingest-normalizer/src/retry-policy.ts` | Exponential retry policy with poison behavior | ✓ VERIFIED | Exports `classifyRetryDecision`; called by normalizer and tested. |
| `services/ingest-replay/src/replay-orchestrator.ts` | Replay engine with pause/resume/limits | ✓ VERIFIED | Exports `createReplayOrchestrator`; used by replay routes/integration tests. |
| `services/ingest-replay/src/replay-dedupe.ts` | Dedupe by event_id/fingerprint with 7-day window | ✓ VERIFIED | Exports `shouldReplayEvent`; used by replay orchestrator. |
| `services/ingest-ops-api/src/routes/replay.ts` | Replay start/pause/resume/status routes | ✓ VERIFIED | Exports `registerReplayRoutes`; route tests and integration tests pass. |
| `infra/opensearch/normalized-events-template.json` | Normalized-event strict mapping template | ✓ VERIFIED | `dynamic: strict` and canonical/source/replay fields present. |
| `infra/opensearch/ingest-dlq-index-template.json` | DLQ strict mapping template | ✓ VERIFIED | `dynamic: strict` with reason/category/replay counter mappings present. |
| `services/ingest-ops-api/tests/replay-recovery-integration.spec.ts` | End-to-end replay recovery assertions | ✓ VERIFIED | Covers 72h scope, dedupe, pause/resume, and counters. |

### Key Link Verification

| From | To | Via | Status | Details |
| --- | --- | --- | --- | --- |
| `services/ingest-gateway/src/routes/source-onboarding.ts` | `services/ingest-gateway/src/source-onboarding-store.ts` | tenant-scoped source enablement state lookup | WIRED | Uses `setTenantSourceState` and `getTenantSourceState`. |
| `services/ingest-gateway/src/routes/ingest.ts` | `packages/ingest-contracts/src/source-envelope.ts` | raw envelope construction with source attribution | WIRED | Constructs attributed envelope with `tenantId/sourceType/sourceId/receivedAt`. |
| `services/ingest-normalizer/src/normalizer.ts` | `packages/normalization-schema/src/ocsf-required-fields.ts` | required canonical field validation gate | WIRED | Imports and calls `validateRequiredCanonicalFields`. |
| `services/ingest-normalizer/src/normalizer.ts` | `services/ingest-normalizer/src/dlq-router.ts` | invalid/failed event handoff to categorized DLQ | WIRED | Imports and calls `routeToDlq`. |
| `services/ingest-normalizer/src/source-quality-monitor.ts` | `services/ingest-normalizer/src/normalizer.ts` | normalization outcomes feed auto-pause threshold evaluation | NOT_WIRED | No production linkage found between normalizer outcomes and `SourceQualityMonitor.recordOutcome`. |
| `services/ingest-ops-api/src/routes/replay.ts` | `services/ingest-replay/src/replay-orchestrator.ts` | control-plane route to replay engine commands | WIRED | Calls `startReplay/pauseReplay/resumeReplay/getReplayStatus`. |
| `services/ingest-replay/src/replay-orchestrator.ts` | `services/ingest-replay/src/replay-dedupe.ts` | idempotent replay gate before reprocess attempt | WIRED | Calls `shouldReplayEvent` and records dedupe state. |
| `services/ingest-replay/src/replay-orchestrator.ts` | `services/ingest-replay/src/replay-job-store.ts` | job state and progress counter persistence | WIRED | Uses state transitions and `read/reprocessed/failed/deduplicated` increments. |
| `services/ingest-gateway/tests/ingestion-foundation-integration.spec.ts` | `services/ingest-normalizer/src/normalizer.ts` | gateway-to-normalizer integration assertions | WIRED | Imports `normalizeEnvelope` and asserts canonical + DLQ behavior. |
| `services/ingest-ops-api/tests/replay-recovery-integration.spec.ts` | `services/ingest-replay/src/replay-orchestrator.ts` | operator replay lifecycle and progress verification | WIRED | Uses route wiring backed by orchestrator dependencies and verifies lifecycle/counters. |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| ING-01 | 02-01, 02-04 | Security admin ingests priority raw logs with source attribution. | ✓ SATISFIED | `source-onboarding.ts` + `ingest.ts`; passing `source-attribution.spec.ts` and `ingestion-foundation-integration.spec.ts`. |
| ING-02 | 02-01, 02-04 | Security admin ingests EDR and cloud security events into same pipeline. | ✓ SATISFIED | Shared ingest path for `cloud_audit` and `edr` with same `sourceId` non-collision coverage in `source-attribution.spec.ts` and integration test. |
| ING-03 | 02-02, 02-04 | Raw events transform into normalized mapped events with required canonical fields. | ✓ SATISFIED | `normalizeEnvelope` strict required-field checks + passing normalization/integration tests. |
| ING-04 | 02-02, 02-03, 02-04 | Invalid/failed events route to dead-letter path with reason codes. | ✓ SATISFIED | `dlq-router.ts` category routing + `strict-normalization.spec.ts`/`dlq-routing.spec.ts`/integration tests. |
| ING-05 | 02-03, 02-04 | Replay failed ingestion after parser/mapping fixes. | ✓ SATISFIED | Replay routes/orchestrator plus `replay-recovery-integration.spec.ts` parser/mapping fix simulation and successful reprocess assertions. |

Orphaned requirements check: **None** (plan-declared IDs match Phase 2 roadmap requirement set ING-01..ING-05).

### Anti-Patterns Found

No blocker or warning anti-patterns found in phase-modified implementation and test files.

### Human Verification Required

None identified for this pass. The blocking gap is deterministic code wiring and does not require manual UI validation.

### Gaps Summary

Phase 2 implementation and tests strongly cover ingest attribution, strict normalization, DLQ routing, replay recoverability, and counter visibility. The remaining gap is runtime wiring for source-quality auto-pause alerting: monitor logic exists and passes unit tests, but it is not connected to normalization outcomes in production code. This blocks full achievement of the phase's "measurable" and auto-pause must-have commitment.

---

_Verified: 2026-02-26T22:59:02Z_
_Verifier: Claude (gsd-verifier)_