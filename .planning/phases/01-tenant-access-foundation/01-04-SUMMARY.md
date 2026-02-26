---
phase: 01-tenant-access-foundation
plan: "04"
subsystem: api
tags: [tenant-control, postgres, rbac, runtime-api, vitest]
requires:
  - phase: 01-tenant-access-foundation
    provides: tenant lifecycle and membership domain behavior from Plan 01
provides:
  - Postgres-backed tenant control store adapter for tenants and tenant_memberships persistence
  - Runtime tenant lifecycle and role assignment route handlers with actor-context authorization
  - Control-plane server entrypoint wiring MembershipService to persistent storage
affects: [tenant-control, control-plane-api, phase-01-plan-06, phase-01-plan-07]
tech-stack:
  added: [TypeScript, Vitest]
  patterns: [postgres-store-adapter, route-to-domain-wiring, deterministic-db-harness-testing]
key-files:
  created:
    - services/tenant-control/src/store/postgres-tenant-control-store.ts
    - services/tenant-control/src/routes/tenants.ts
    - services/tenant-control/src/server.ts
    - services/tenant-control/tests/tenant-control-api.spec.ts
  modified: []
key-decisions:
  - "Kept MembershipService synchronous and introduced a synchronous Postgres store contract for deterministic runtime wiring."
  - "Mapped persistence and domain failures into deterministic HTTP-style error payloads at route boundaries."
  - "Used a deterministic Postgres query harness for API integration coverage without external DB bootstrapping."
patterns-established:
  - "Control-plane server bootstraps MembershipService via createMembershipService and PostgresTenantControlStore dependency injection."
  - "Route handlers always pass authenticated actor context directly into MembershipService mutations."
requirements-completed: [TEN-01, TEN-02]
duration: 4 min
completed: 2026-02-26
---

# Phase 01 Plan 04: Runtime tenant-control API wiring with Postgres-backed persistence Summary

**Runtime tenant-control API now uses a Postgres-backed store with lifecycle and role-mutation handlers reachable through a control-plane server entrypoint.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-26T20:58:04Z
- **Completed:** 2026-02-26T21:02:15Z
- **Tasks:** 3
- **Files modified:** 4

## Accomplishments
- Implemented `PostgresTenantControlStore` with tenant and membership persistence queries aligned to `tenants` and `tenant_memberships`.
- Added tenant control runtime routes for create/list/rename/suspend/archive and role assignment/update operations.
- Added `createTenantControlServer` bootstrap that wires `MembershipService` with persistent Postgres storage and path-based request handling.
- Added API integration coverage validating lifecycle flow, durable persistence across server bootstrap, one-role-per-tenant upsert behavior, and immediate entitlement cache invalidation.

## Task Commits

Each task was committed atomically:

1. **Task 1: Implement Postgres-backed tenant control store** - `7228d23` (feat)
2. **Task 2: Wire tenant lifecycle and membership routes into a runtime server** - `62a9b28` (feat)
3. **Task 3: Add API-level integration tests for tenant management and role assignment** - `3691d1f` (test)

**Plan metadata:** pending docs commit for summary/state/roadmap/requirements updates

## Files Created/Modified
- `services/tenant-control/src/store/postgres-tenant-control-store.ts` - Persistent tenant control store adapter over Postgres query contract.
- `services/tenant-control/src/routes/tenants.ts` - Runtime tenant lifecycle and membership mutation route handlers.
- `services/tenant-control/src/server.ts` - Control-plane server bootstrap and path router for tenant-control API.
- `services/tenant-control/tests/tenant-control-api.spec.ts` - Integration tests covering runtime API behavior against deterministic Postgres harness.

## Decisions Made
- Persisted tenant control behavior through an explicit Postgres adapter instead of relying on in-memory test store implementations.
- Standardized route-layer error mapping so policy, lifecycle, and persistence failures return deterministic API responses.
- Verified persistence semantics through a deterministic DB harness to keep integration tests stable and runnable in this repository shape.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Runtime tenant-control behavior is now available via server entrypoint and persistent store wiring for downstream service integration.
- Phase can continue with remaining tenant-access hardening plans (`01-06`, `01-07`) using this control-plane foundation.

---
*Phase: 01-tenant-access-foundation*
*Completed: 2026-02-26*

