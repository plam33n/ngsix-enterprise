---
phase: 02-ingestion-normalization-foundation
plan: "01"
subsystem: ingest
tags: [ingest, source-onboarding, attribution, postgres, vitest]
requires:
  - phase: 01-tenant-access-foundation
    provides: tenant lifecycle write-guard semantics and role model contracts used by gateway routes
provides:
  - canonical ingest source types and a mandatory day-1 source set contract
  - tenant-scoped source onboarding persistence and route enforcement for readiness-gated enablement
  - ingest acceptance envelope stamping with tenant/source attribution and enablement-time forward-only checks
affects: [ingestion-normalization, dlq-routing, replay-controls]
tech-stack:
  added: []
  patterns:
    - tenant+source onboarding state keyed by tenantId/sourceType/sourceId
    - route-level readiness gate evaluation before source enablement mutation
    - source-attributed raw envelope handoff for downstream normalization
key-files:
  created:
    - packages/ingest-contracts/src/source-types.ts
    - packages/ingest-contracts/src/source-envelope.ts
    - packages/ingest-contracts/src/ingest-error-codes.ts
    - infra/postgres/migrations/0002_ingest_source_onboarding.sql
    - services/ingest-gateway/src/source-onboarding-store.ts
    - services/ingest-gateway/src/routes/source-onboarding.ts
    - services/ingest-gateway/tests/source-onboarding.spec.ts
    - services/ingest-gateway/tests/source-attribution.spec.ts
  modified:
    - services/ingest-gateway/src/routes/ingest.ts
key-decisions:
  - Readiness gates are enforced with fixed thresholds at source enablement time (parse>=99%, schema>=98%, transport>=99%, samples>=500, trailing window=15m).
  - Source onboarding is forward-only: backfill-at-enable requests are rejected and enabledFrom becomes the ingest start boundary.
  - Ingest acceptance stamps tenantId/sourceType/sourceId metadata into a shared source-attributed envelope before downstream handling.
patterns-established:
  - "Tenant source state contract: getTenantSourceState + setTenantSourceState"
  - "Gateway ingress guard pattern: tenant write guard then source enablement guard then handler execution"
requirements-completed: [ING-01, ING-02]
duration: 5 min
completed: 2026-02-26
---

# Phase 2 Plan 01: Ingest Contracts, Source Onboarding, and Attribution Summary

**Tenant-scoped source onboarding now gates ingest for day-1 sources, and accepted payloads are stamped with deterministic source attribution metadata.**

## Performance

- **Duration:** 5 min
- **Started:** 2026-02-26T22:22:08Z
- **Completed:** 2026-02-26T22:27:30Z
- **Tasks:** 3
- **Files modified:** 9

## Accomplishments
- Added shared ingest contracts for source identity, envelope attribution, and versioned ingest failure reason taxonomy.
- Implemented tenant-scoped onboarding persistence/route flow with strict readiness gates and explicit no-backfill enablement semantics.
- Updated ingest acceptance to require tenant-enabled sources and emit source-attributed envelopes, with regression coverage for onboarding and attribution behaviors.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define ingest source contracts and stable error taxonomy** - `3dad985` (feat)
2. **Task 2: Implement tenant-scoped source onboarding with readiness gates** - `753656e` (feat)
3. **Task 3: Enforce source attribution on ingest acceptance and add coverage** - `f62d8c5` (feat)

## Files Created/Modified
- `packages/ingest-contracts/src/source-types.ts` - canonical ingest source identifiers and mandatory day-1 source set.
- `packages/ingest-contracts/src/source-envelope.ts` - source-attributed raw envelope contract consumed by ingest route handlers.
- `packages/ingest-contracts/src/ingest-error-codes.ts` - shared versioned reason-code taxonomy for parse/schema/enrichment/transport failures.
- `infra/postgres/migrations/0002_ingest_source_onboarding.sql` - tenant-scoped onboarding table with readiness fields and forward-only enablement constraints.
- `services/ingest-gateway/src/source-onboarding-store.ts` - onboarding state store contract and in-memory implementation keyed by tenant/source/sourceId.
- `services/ingest-gateway/src/routes/source-onboarding.ts` - source onboarding route enforcing admin role checks, readiness thresholds, and no-backfill policy.
- `services/ingest-gateway/src/routes/ingest.ts` - ingest acceptance guard for tenant-enabled sources plus source-attributed envelope stamping.
- `services/ingest-gateway/tests/source-onboarding.spec.ts` - readiness-gated enablement and forward-only onboarding tests.
- `services/ingest-gateway/tests/source-attribution.spec.ts` - source attribution and cloud_audit/edr collision-safety ingest tests.

## Decisions Made
- Enforced readiness gates before any source enablement write to ensure onboarding quality requirements are deterministic and testable.
- Scoped source enablement by `tenantId + sourceType + sourceId` to keep mixed-source ingest paths collision-safe.
- Rejected ingest events timestamped earlier than `enabledFrom` to preserve forward-only onboarding semantics after enablement.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- ING-01 and ING-02 foundations are in place for day-1 source onboarding and deterministic source attribution at gateway acceptance.
- Phase 02-02 can build strict normalization, DLQ segmentation, and source-quality controls on top of the shared contracts and onboarding state.

## Self-Check: PASSED
- FOUND: .planning/phases/02-ingestion-normalization-foundation/02-01-SUMMARY.md
- FOUND: 3dad985
- FOUND: 753656e
- FOUND: f62d8c5

---
*Phase: 02-ingestion-normalization-foundation*
*Completed: 2026-02-26*
