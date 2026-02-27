---
phase: 08-local-runtime-bootstrap-release-hygiene
plan: 03
subsystem: infra
tags: [docker-compose, kafka, zookeeper, opensearch, bootstrap, reset]
requires:
  - phase: 08-local-runtime-bootstrap-release-hygiene
    provides: canonical bootstrap wrappers and deterministic reset flow
provides:
  - runtime-valid pinned Kafka/Zookeeper image references
  - healthy bootstrap path through infra/scripts/dev-up.ps1
  - successful deterministic full reset execution with metadata stamping
affects: [phase-07-validation, release-hygiene, local-runtime]
tech-stack:
  added: []
  patterns: [health-gated compose startup, deterministic reset metadata emission]
key-files:
  created: []
  modified:
    - infra/compose/compose.yaml
    - infra/compose/.env.example
key-decisions:
  - "Switched Kafka/Zookeeper from unavailable Bitnami tags to pinned Confluent 7.6.1 images."
  - "Updated service healthchecks to match Confluent runtime binaries and enabled Zookeeper probe command set."
  - "Hardened OpenSearch default admin password in compose env example to satisfy startup policy checks."
patterns-established:
  - "Compose healthchecks must target commands present in selected runtime images."
  - "Local bootstrap defaults must satisfy upstream service password/security policy changes."
requirements-completed: [OPS-03]
duration: 12 min
completed: 2026-02-27
---

# Phase 08 Plan 03: Local Runtime Bootstrap Recovery Summary

**Local bootstrap now starts all required compose services with runtime-valid Kafka/Zookeeper images and full reset completes in one deterministic pass.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-02-27T13:36:29+01:00
- **Completed:** 2026-02-27T13:48:54+01:00
- **Tasks:** 3
- **Files modified:** 2

## Accomplishments
- Replaced unavailable Kafka/Zookeeper image tags with pinned pullable tags.
- Restored canonical `dev-up.ps1` success by fixing image-specific healthchecks and OpenSearch startup defaults.
- Re-ran full deterministic reset and verified reseed metadata output (`datasetVersion=phase8-v1`).

## Task Commits

Each task was committed atomically:

1. **Task 1: Replace unavailable Kafka/Zookeeper image tags with runtime-valid pinned tags** - `390ab7b` (fix)
2. **Task 2: Validate canonical bootstrap reaches healthy stack-up** - `1c9574d` (fix)
3. **Task 3: Re-run deterministic full reset end-to-end** - `90ec260` (chore)

## Files Created/Modified
- `infra/compose/compose.yaml` - Updated Kafka/Zookeeper images, compatible env vars, and corrected healthchecks.
- `infra/compose/.env.example` - Updated OpenSearch admin password default to a policy-compliant value.

## Decisions Made
- Selected `confluentinc/cp-zookeeper:7.6.1` and `confluentinc/cp-kafka:7.6.1` as pullable pinned replacements for unavailable Bitnami tags.
- Kept canonical bootstrap/reset scripts intact and resolved runtime blockers through compose contract updates.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Zookeeper health probe incompatible with Confluent image defaults**
- **Found during:** Task 2 (Validate canonical bootstrap reaches healthy stack-up)
- **Issue:** `ruok` probe stayed unhealthy because Confluent image enabled `srvr` command instead.
- **Fix:** Updated healthcheck to `echo srvr | nc -w 2 localhost 2181 | grep -q 'Mode:'`.
- **Files modified:** `infra/compose/compose.yaml`
- **Verification:** `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1`
- **Committed in:** `1c9574d`

**2. [Rule 3 - Blocking] OpenSearch startup rejected default bootstrap password**
- **Found during:** Task 2 (Validate canonical bootstrap reaches healthy stack-up)
- **Issue:** `adminadmin` and initial replacements failed OpenSearch password validation/policy checks.
- **Fix:** Set strong, policy-compliant default in compose + env example.
- **Files modified:** `infra/compose/compose.yaml`, `infra/compose/.env.example`
- **Verification:** `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1`
- **Committed in:** `1c9574d`

**3. [Rule 3 - Blocking] Kafka health probe referenced missing binary name**
- **Found during:** Task 2 (Validate canonical bootstrap reaches healthy stack-up)
- **Issue:** `kafka-topics.sh` absent in Confluent image produced unhealthy status.
- **Fix:** Switched healthcheck to `kafka-topics --bootstrap-server localhost:9092 --list`.
- **Files modified:** `infra/compose/compose.yaml`
- **Verification:** `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1`
- **Committed in:** `1c9574d`

---

**Total deviations:** 3 auto-fixed (3 blocking)
**Impact on plan:** All fixes were directly required to restore bootstrap and reset execution; no scope expansion.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Runtime bootstrap and deterministic reset gates are now executable end-to-end.
- Ready for downstream plan `08-04` execution and final release closure checks.

## Self-Check: PASSED
