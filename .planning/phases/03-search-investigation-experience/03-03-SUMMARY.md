---
phase: 03-search-investigation-experience
plan: "03"
subsystem: api
tags: [dashboards, persona-mapping, tenant-scope, vitest]
requires:
  - phase: 03-search-investigation-experience
    provides: tenant-safe search scope and retention routing foundations from plan 03-01
provides:
  - deterministic built-in-role to dashboard-persona mapping with fallback semantics
  - shared widget registry for analyst lead and manager experiences
  - tenant-scoped dashboard aggregation route with normalized widget payloads
  - shared web dashboard shell that preserves one layout across persona variants
affects: [phase-03-plan-04, role-dashboards, dashboard-api, investigation-ui]
tech-stack:
  added: []
  patterns: [persona-registry composition, shared-shell widget rendering, server-side tenant-scoped dashboard queries]
key-files:
  created:
    - services/query-api/src/dashboard/persona-role-map.ts
    - services/query-api/src/dashboard/widget-registry.ts
    - services/query-api/src/routes/dashboards.ts
    - services/query-api/tests/dashboard-route.spec.ts
    - apps/web/src/features/dashboards/dashboard-shell.ts
    - apps/web/src/features/dashboards/persona-widgets.ts
    - apps/web/tests/role-dashboard-shell.spec.ts
  modified: []
key-decisions:
  - "Auditor resolves to lead persona by default while tenant_admin and platform_admin default to manager; unsupported requested personas deterministically fall back to role primary."
  - "Dashboard widget definitions stay centralized in one registry so API and UI share a single persona contract."
  - "Dashboard route applies tenant scope to every widget query before execution and returns normalized per-widget payloads."
patterns-established:
  - "Role -> persona resolution is explicit and deterministic, with fallback metadata surfaced to callers."
  - "Shared shell layout remains fixed while persona-specific widget ordering drives dashboard variance."
requirements-completed: [SRCH-05]
duration: 2 min
completed: 2026-02-26
---

# Phase 3 Plan 03: Shared role-dashboard shell with persona widget registry and tenant-safe aggregation API Summary

**Role-based investigation dashboards now run through one tenant-safe API and one shared web shell, with persona-specific widgets determined by explicit role mapping.**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-26T23:51:18Z
- **Completed:** 2026-02-26T23:53:37Z
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments
- Added explicit role-to-persona mapping and fallback behavior for analyst, lead, and manager dashboard experiences.
- Implemented tenant-safe dashboard aggregation route that scopes every widget query server-side and normalizes widget payloads.
- Delivered one reusable dashboard shell in web code that preserves shared layout while rendering persona-prioritized widget sets.

## Task Commits

Each task was committed atomically:

1. **Task 1: Define persona-role map and dashboard widget registry contracts** - `3c4f08f` (feat)
2. **Task 2: Implement tenant-safe dashboard API aggregation route** - `7084575` (feat)
3. **Task 3: Build shared dashboard shell with persona widget rendering** - `95b7d30` (feat)

## Files Created/Modified
- `services/query-api/src/dashboard/persona-role-map.ts` - deterministic built-in role to persona mapping with fallback metadata.
- `services/query-api/src/dashboard/widget-registry.ts` - centralized persona widget query contracts for analyst, lead, and manager.
- `services/query-api/src/routes/dashboards.ts` - tenant-scoped dashboard aggregation route and persona-aware response shaping.
- `services/query-api/tests/dashboard-route.spec.ts` - backend coverage for persona mapping, unsupported role handling, and tenant isolation.
- `apps/web/src/features/dashboards/dashboard-shell.ts` - shared dashboard shell model and payload loader contract.
- `apps/web/src/features/dashboards/persona-widgets.ts` - persona widget priority and rendering view-model builder.
- `apps/web/tests/role-dashboard-shell.spec.ts` - regression tests for shared layout and persona-specific widget ordering.

## Decisions Made
- Mapped `auditor` to `lead` as primary persona and `tenant_admin`/`platform_admin` to `manager` while retaining deterministic fallback reporting.
- Kept persona widget definitions server-authoritative in one registry so role dashboards avoid page/layout forks.
- Normalized route outputs as per-widget payloads keyed by widget ID to keep web shell rendering predictable.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Dashboard persona contracts, API route, and web shell are in place for SRCH-05 consumers.
- No blockers identified for remaining Phase 03 plan execution.

## Self-Check: PASSED
