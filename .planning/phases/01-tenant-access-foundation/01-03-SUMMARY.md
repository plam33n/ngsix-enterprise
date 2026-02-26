---
phase: 01-tenant-access-foundation
plan: "03"
subsystem: audit
tags: [audit, opensearch, csv, jsonl, rbac]
requires:
  - phase: 01-tenant-access-foundation
    provides: tenant lifecycle and fixed role primitives from Plan 01
provides:
  - Immutable append-only audit event schema and writer for access/configuration changes
  - OpenSearch append-only index template plus 365-day ISM retention policy
  - Role-scoped JSONL/CSV export routes with tenant/platform authorization coverage
affects: [audit-service, opensearch-security, phase-01-plan-04, phase-06]
tech-stack:
  added: [TypeScript, Vitest, OpenSearch index template, OpenSearch ISM]
  patterns: [append-only-audit-writes, deterministic-audit-event-id, role-scoped-export-contracts]
key-files:
  created:
    - services/audit-service/src/audit-event-schema.ts
    - services/audit-service/src/audit-writer.ts
    - services/audit-service/src/routes/audit-export.ts
    - services/audit-service/tests/audit-export.spec.ts
    - infra/opensearch/audit-index-template.json
    - infra/opensearch/audit-ism-policy.json
    - infra/opensearch/security/audit-export-roles.json
  modified: []
key-decisions:
  - "Audit writer IDs are deterministic SHA-256 hashes over normalized event payloads for traceable dedup/debugging."
  - "Tenant-scoped roles (`tenant_admin`, `auditor`) are hard-blocked from cross-tenant and platform-wide exports."
  - "Platform-wide exports are restricted to records with null tenant scope / explicit platform scope markers."
patterns-established:
  - "Audit route surface returns explicit content types for JSONL (`application/x-ndjson`) and CSV (`text/csv`)."
  - "Audit export authorization is validated before format rendering to avoid data leakage via serialization paths."
requirements-completed: [TEN-04]
duration: 3 min
completed: 2026-02-26
---

# Phase 01 Plan 03: Immutable audit log pipeline and role-scoped JSONL/CSV export Summary

**Immutable audit event schema, append-only writer, OpenSearch retention controls, and role-scoped JSONL/CSV export APIs shipped for TEN-04.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-26T20:27:32Z
- **Completed:** 2026-02-26T20:30:27Z
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments
- Defined versioned audit contracts covering authentication and tenant/user/role/rule configuration changes.
- Added OpenSearch append-only index template and 365-day ISM retention policy for immutable audit persistence.
- Implemented governed export routes with JSONL/CSV output and strict tenant/platform scope enforcement by role.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define immutable audit schema and OpenSearch retention baseline** - `7dd648c` (feat)
2. **Task 2: Implement append-only audit writer for access and configuration changes** - `4c10c94` (feat)
3. **Task 3: Add role-scoped audit export routes for JSONL and CSV** - `6983dc9` (feat)

**Plan metadata:** included in the docs commit for this plan completion

## Files Created/Modified
- `services/audit-service/src/audit-event-schema.ts` - Versioned audit contracts and category validation.
- `services/audit-service/src/audit-writer.ts` - Append-only writer with deterministic event IDs.
- `services/audit-service/src/routes/audit-export.ts` - Role/scoped JSONL/CSV export contract.
- `services/audit-service/tests/audit-export.spec.ts` - Append-only writer and export authorization/format tests.
- `infra/opensearch/audit-index-template.json` - Append-only template and audit mappings.
- `infra/opensearch/audit-ism-policy.json` - 365-day audit lifecycle policy.
- `infra/opensearch/security/audit-export-roles.json` - Export role scope/format matrix.

## Decisions Made
- Used deterministic hash IDs for audit events to keep event lineage reproducible.
- Enforced strict tenant-scope defaults for `tenant_admin` and `auditor` exports.
- Limited platform-wide export view to platform-scoped records rather than all tenant records.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Planned `pnpm vitest` verification could not run due missing importer manifest**
- **Found during:** Task 2 and Task 3 verification
- **Issue:** `pnpm` exited with `ERR_PNPM_NO_IMPORTER_MANIFEST_FOUND` because repository root has no `package.json`.
- **Fix:** Ran equivalent validations via `npm exec --yes --package vitest -- vitest run ...`.
- **Files modified:** none
- **Verification:** Task 2 filter run (`-t "append-only writer"`) and full Task 3 spec both passed.
- **Committed in:** `4c10c94` and `6983dc9` (task commits)

**2. [Rule 1 - Bug] Test fixture collapsed `null` tenant override into tenant default**
- **Found during:** Task 3 verification
- **Issue:** Platform-scoped fixture event was incorrectly produced as tenant-scoped due nullish coalescing.
- **Fix:** Updated fixture helper to preserve explicit `tenantId: null` overrides.
- **Files modified:** services/audit-service/tests/audit-export.spec.ts
- **Verification:** `services/audit-service/tests/audit-export.spec.ts` passed (6/6).
- **Committed in:** `6983dc9` (Task 3 commit)

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug)
**Impact on plan:** No scope creep; both fixes were required for valid verification and platform-scope correctness.

## Issues Encountered
- `pnpm vitest` could not execute in this repository shape due missing importer manifest; resolved with toolchain fallback.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- TEN-04 implementation artifacts are in place and tested for audit immutability + scoped export behavior.
- Phase still has pending Plan 01-02 summary; run that plan completion path before phase closure.

---
*Phase: 01-tenant-access-foundation*
*Completed: 2026-02-26*
