---
phase: 01-tenant-access-foundation
plan: "01"
subsystem: auth
tags: [tenant, rbac, postgres, lifecycle, vitest]
requires: []
provides:
  - Tenant and tenant membership schema contracts with lifecycle enforcement
  - Built-in role matrix with assignment and tenant lifecycle policy checks
  - Tenant control service with immediate entitlement cache invalidation
affects: [tenant-control, authz, tenancy-model, phase-01-plan-02]
tech-stack:
  added: [PostgreSQL DDL, TypeScript, Vitest]
  patterns: [immutable-tenant-id, one-role-per-tenant, cached-entitlement-invalidation]
key-files:
  created:
    - infra/postgres/migrations/0001_tenant_access.sql
    - packages/tenancy-model/src/tenant.ts
    - packages/authz-core/src/role-matrix.ts
    - services/tenant-control/src/membership-service.ts
    - services/tenant-control/tests/membership-service.spec.ts
  modified: []
key-decisions:
  - "Tenant lifecycle writes are blocked whenever state is suspended or archived."
  - "Role assignment authorization is centralized in authz-core and consumed by tenant-control service."
  - "Membership entitlement cache entries are invalidated immediately after assignment/state mutations."
patterns-established:
  - "Control-plane schema contracts in migration + matching TypeScript domain types."
  - "Policy gate helpers in shared authz package and reused by service layer."
requirements-completed: [TEN-01, TEN-02]
duration: 4 min
completed: 2026-02-26
---

# Phase 01 Plan 01: Tenant lifecycle, membership model, and fixed-role authorization baseline Summary

**Tenant lifecycle and tenant-scoped RBAC foundations shipped with immutable tenant identity, fixed built-in roles, and immediate cache-invalidated membership updates.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-26T20:16:51Z
- **Completed:** 2026-02-26T20:21:27Z
- **Tasks:** 3
- **Files modified:** 5

## Accomplishments
- Added tenant and tenant_membership schema artifacts with lifecycle state constraints and immutable `tenant_id` protection.
- Centralized fixed built-in role matrix policies (`Platform Admin`, `Tenant Admin`, `Analyst`, `Auditor`) and reusable authorization helpers.
- Implemented tenant control service + tests covering tenant lifecycle operations, single-role-per-tenant enforcement, suspended write blocking, and immediate role-change effect.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define tenant and membership contracts with lifecycle constraints** - `d117458` (feat)
2. **Task 2: Implement fixed built-in role matrix and assignment policy checks** - `f20276a` (feat)
3. **Task 3: Build tenant control service and tests for immediate-effect membership changes** - `f13020b` (feat)

**Plan metadata:** included in the docs commit for this plan completion

## Files Created/Modified
- `infra/postgres/migrations/0001_tenant_access.sql` - Tenant and membership schema with lifecycle checks and immutability trigger.
- `packages/tenancy-model/src/tenant.ts` - Tenant domain contracts and explicit tenant write-state guard helpers.
- `packages/authz-core/src/role-matrix.ts` - Built-in role matrix plus reusable authorization policy helpers.
- `services/tenant-control/src/membership-service.ts` - Tenant CRUD/state and role assignment service with cache invalidation.
- `services/tenant-control/tests/membership-service.spec.ts` - Vitest coverage for lifecycle, role, and immediate-effect behavior.

## Decisions Made
- Runtime tenant write operations are blocked when tenant state is not `active`.
- Custom role creation paths are explicitly denied in v1 (`CustomRoleNotSupportedError`).
- Entitlement cache invalidation occurs immediately on membership changes to avoid stale access.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Missing pnpm executable and project manifest for requested test command**
- **Found during:** Task 3 (service verification)
- **Issue:** `pnpm vitest run ...` could not execute because `pnpm` was not installed, and then failed again because no `package.json` exists in the repository root.
- **Fix:** Installed `pnpm` globally and verified the same test file using `npm exec --yes --package vitest vitest run ...` as a toolchain fallback.
- **Files modified:** none
- **Verification:** `services/tenant-control/tests/membership-service.spec.ts` passed (5/5 tests).
- **Committed in:** `f13020b` (Task 3 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** No scope creep. Verification still executed against the planned test file and behavior.

## Issues Encountered
- `pnpm vitest run services/tenant-control/tests/membership-service.spec.ts` failed due missing project manifest in repo root; resolved by fallback invocation with `npm exec`.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Tenant lifecycle, role matrix, and membership service contracts are ready for query-time isolation integration in Plan 01-02.
- No blockers carried forward.

---
*Phase: 01-tenant-access-foundation*
*Completed: 2026-02-26*
