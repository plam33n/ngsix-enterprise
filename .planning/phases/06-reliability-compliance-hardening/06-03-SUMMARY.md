---
phase: 06-reliability-compliance-hardening
plan: "03"
subsystem: infra
tags: [opensearch, evidence-export, jsonl, csv, signature, hash-chain]
requires:
  - phase: 06-02
    provides: deterministic reliability alert transitions and OPS-02 load-gate outputs
provides:
  - signed ISO evidence package export route with JSONL and derived CSV artifacts
  - deterministic hash-chain custody lineage and manifest signature verification helpers
  - append-only OpenSearch evidence template and retention lifecycle policy artifacts
affects: [audit-service, ingest-ops-api, opensearch-retention]
tech-stack:
  added: [node:crypto]
  patterns: [deterministic canonical serialization, append-only evidence indexing, signed manifest exports]
key-files:
  created:
    - services/audit-service/src/evidence/hash-chain.ts
    - services/audit-service/src/evidence/signature.ts
    - services/audit-service/src/routes/evidence-export.ts
    - infra/opensearch/audit-evidence-index-template.json
    - infra/opensearch/audit-evidence-ism-policy.json
  modified:
    - services/audit-service/src/server.ts
    - services/audit-service/tests/evidence-export.spec.ts
key-decisions:
  - "Evidence manifests use stable key-sorted serialization before hashing/signing to keep replayed exports reproducible."
  - "Evidence export route persists immutable export job metadata in append-only history and includes prior jobs in package output."
patterns-established:
  - "Chain-of-custody batches are hash-linked via previousHash pointers and terminalHash manifest metadata."
  - "OPS approval gate is a single combined vitest run spanning ingest SLO, latency SLO, and evidence export suites."
requirements-completed: [OPS-03, OPS-02]
duration: 3 min
completed: 2026-02-27
---

# Phase 06 Plan 03: Signed Evidence Export Hardening Summary

**Signed JSONL/CSV ISO evidence exports with deterministic custody hash-chains, manifest signatures, and append-only retention policy artifacts.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-27T10:56:43Z
- **Completed:** 2026-02-27T10:59:38Z
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments
- Added deterministic SHA-256 hash-chain and RSA-SHA256 sign/verify helpers for evidence manifests.
- Implemented evidence export route that emits signed JSONL artifacts, derived CSV projection, incident sectioning, and immutable export history metadata.
- Added append-only OpenSearch evidence index template plus ISM policy with 365-day baseline retention and archive transition.

## Task Commits

Each task was committed atomically:

1. **Task 1: Add evidence hash-chain and signing modules for export manifests** - `c9371bd` (feat)
2. **Task 2: Implement ISO evidence export route with signed JSONL plus derived CSV** - `f06fb5b` (feat)
3. **Task 3: Add append-only index template and retention lifecycle policy artifacts** - `bf2a371` (feat)

## Files Created/Modified
- `services/audit-service/src/evidence/hash-chain.ts` - Deterministic canonical serialization and batch hash-chain generation.
- `services/audit-service/src/evidence/signature.ts` - Manifest signing and verification helpers.
- `services/audit-service/src/routes/evidence-export.ts` - Signed evidence package route with authorization, artifact shaping, and export job history.
- `services/audit-service/src/server.ts` - Runtime wiring for evidence export routes/signing key configuration.
- `services/audit-service/tests/evidence-export.spec.ts` - Hash/signature, route contract, authorization, and retention artifact assertions.
- `infra/opensearch/audit-evidence-index-template.json` - Append-only evidence index template with custody/export mappings.
- `infra/opensearch/audit-evidence-ism-policy.json` - 365-day hot retention with archive and delete transitions.

## Decisions Made
- Used stable key-sorted serialization before hashing/signing so repeated exports over identical records are reproducible.
- Export history is treated as immutable evidence and included as a package section on subsequent exports.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Created missing evidence module directory**
- **Found during:** Task 1
- **Issue:** `services/audit-service/src/evidence/` did not exist, preventing module creation.
- **Fix:** Created the directory and continued module implementation.
- **Files modified:** `services/audit-service/src/evidence/hash-chain.ts`, `services/audit-service/src/evidence/signature.ts`
- **Verification:** Task 1 vitest command passed.
- **Committed in:** `c9371bd`

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** No scope creep; deviation was required to complete planned implementation.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Combined Phase 6 approval gate passed in one run across ingest SLO, latency SLO, and evidence export suites.
- Phase 6 plan execution is complete; roadmap can transition this phase to complete status.

## Self-Check: PASSED

---
*Phase: 06-reliability-compliance-hardening*
*Completed: 2026-02-27*
