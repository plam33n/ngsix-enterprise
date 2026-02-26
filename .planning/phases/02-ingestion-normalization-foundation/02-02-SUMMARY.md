---
phase: 02-ingestion-normalization-foundation
plan: "02"
subsystem: api
tags: [ocsf, normalization, dlq, retry, quality-monitor, vitest]
requires:
  - phase: 02-ingestion-normalization-foundation
    provides: source-attributed raw ingest envelopes and ingest error taxonomy contracts from 02-01
provides:
  - strict canonical required-field validation gate including metadata.version
  - fixed-category DLQ routing and bounded retry behavior with poison handling
  - source-level quality degradation auto-pause detection and operator alert payloads
affects: [ingestion-normalization, replay-controls, operator-monitoring]
tech-stack:
  added: []
  patterns:
    - strict canonical gate before normalized event acceptance
    - deterministic retry decision model with attempt-threshold poison cutover
    - rolling-window source quality monitor with threshold-based auto-pause
key-files:
  created:
    - packages/normalization-schema/src/ocsf-required-fields.ts
    - packages/normalization-schema/src/parser-version-policy.ts
    - services/ingest-normalizer/src/normalizer.ts
    - services/ingest-normalizer/src/dlq-router.ts
    - services/ingest-normalizer/src/retry-policy.ts
    - services/ingest-normalizer/src/source-quality-monitor.ts
    - services/ingest-normalizer/tests/strict-normalization.spec.ts
    - services/ingest-normalizer/tests/dlq-routing.spec.ts
    - services/ingest-normalizer/tests/source-quality-monitor.spec.ts
  modified: []
key-decisions:
  - Strict canonical acceptance requires OCSF required fields plus metadata.version before normalization success.
  - Retry policy uses exponential backoff with max 5 attempts; attempt 5 is poison and manual-only recovery.
  - Source quality auto-pause triggers below 95% success in rolling 10-minute windows with at least 200 events.
patterns-established:
  - "Normalizer result pattern: normalized | retry | dlq with deterministic reason-code handling"
  - "DLQ routing contract: reason code -> parse/schema/enrichment/transport segment"
requirements-completed: [ING-03, ING-04]
duration: 10 min
completed: 2026-02-26
---

# Phase 2 Plan 02: Strict OCSF Normalization Gates, DLQ Segmentation, Retry Policy, and Source-Quality Auto-Pause Summary

**Strict OCSF canonical gating now rejects invalid mappings deterministically, routes failures into categorized DLQ paths, and auto-pauses degraded sources using rolling quality thresholds.**

## Performance

- **Duration:** 10 min
- **Started:** 2026-02-26T22:34:13Z
- **Completed:** 2026-02-26T22:44:07Z
- **Tasks:** 3
- **Files modified:** 9

## Accomplishments
- Added normalization schema contracts that enforce canonical required fields (including `metadata.version`) and parser/schema semver compatibility promotion checks.
- Implemented strict normalizer outcomes with fixed DLQ category routing and bounded exponential retry behavior up to poison-event cutoff at attempt 5.
- Added source-quality monitor and regression suites validating strict required-field failures, DLQ routing categories, retry/poison thresholds, and auto-pause alerts.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define strict OCSF required-field and version-compatibility gates** - `a07b2a1` (feat)
2. **Task 2: Build strict normalizer with categorized DLQ and retry policy** - `779ee33` (feat)
3. **Task 3: Add source-quality auto-pause monitor and normalization regression tests** - `b7439de` (feat)

## Files Created/Modified
- `packages/normalization-schema/src/ocsf-required-fields.ts` - Required canonical field matrix and deterministic field-presence validator.
- `packages/normalization-schema/src/parser-version-policy.ts` - Semver parser/schema compatibility and promotion-guard decisions.
- `services/ingest-normalizer/src/normalizer.ts` - Strict normalization flow returning normalized, retry, or DLQ outcomes.
- `services/ingest-normalizer/src/dlq-router.ts` - Category-aware DLQ routing (`parse`, `schema`, `enrichment`, `transport`).
- `services/ingest-normalizer/src/retry-policy.ts` - Exponential retry classification with max-attempt and poison behavior.
- `services/ingest-normalizer/src/source-quality-monitor.ts` - Rolling per-source success-rate tracking with auto-pause and alert payloads.
- `services/ingest-normalizer/tests/strict-normalization.spec.ts` - Required-field strictness and retry outcome tests.
- `services/ingest-normalizer/tests/dlq-routing.spec.ts` - DLQ segmentation and retry/poison policy tests.
- `services/ingest-normalizer/tests/source-quality-monitor.spec.ts` - Auto-pause threshold and rolling-window quality regression tests.

## Decisions Made
- Enforced strict canonical acceptance rather than permissive normalization fallback, keeping invalid events in DLQ with explicit reason taxonomy.
- Bound retry behavior to a deterministic policy: only retryable categories continue automatically, and poison threshold (attempt 5) transitions to manual-only recovery.
- Applied source-level safety controls as a monitor concern with fixed threshold semantics (95%/10m/200 events) and alert payloads including failure-mix composition.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- ING-03 and ING-04 contracts and behaviors are now codified with dedicated normalizer and quality-monitor test coverage.
- Phase 02-04 can integrate OpenSearch ingest templates and run end-to-end ingest/DLQ/replay verification against strict normalization policies.

## Self-Check: PASSED
- FOUND: .planning/phases/02-ingestion-normalization-foundation/02-02-SUMMARY.md
- FOUND: a07b2a1
- FOUND: 779ee33
- FOUND: b7439de

---
*Phase: 02-ingestion-normalization-foundation*
*Completed: 2026-02-26*
