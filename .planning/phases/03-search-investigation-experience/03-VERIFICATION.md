---
phase: 03-search-investigation-experience
verified: 2026-02-27T00:05:51Z
status: human_needed
score: 14/14 must-haves verified
human_verification:
  - test: "Search + pivot + dashboard + saved-view end-to-end in running UI"
    expected: "Analyst can complete investigation flow with correct routing metadata, pivot progression, and state restoration"
    why_human: "Cross-service runtime UX flow and interaction latency cannot be fully proven by isolated unit tests"
  - test: "Dashboard visual/layout review across analyst/lead/manager personas"
    expected: "Shared shell layout remains consistent while widget content and ordering differ by persona"
    why_human: "Visual composition and usability quality require manual inspection"
  - test: "Saved-view persistence durability across service restart"
    expected: "Saved views remain available after restart when persistence wiring is active"
    why_human: "Current verification confirms contracts/tests; deployment-time storage wiring durability is environment-specific"
---

# Phase 3: Search & Investigation Experience Verification Report

**Phase Goal:** Analysts can quickly investigate normalized data with tenant-safe search and personalized workflows.
**Verified:** 2026-02-27T00:05:51Z
**Status:** human_needed
**Re-verification:** No - initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Analyst search always enforces authorized tenant scope. | ✓ VERIFIED | `handleSearchRequest` compiles then applies tenant scope before execution (`services/query-api/src/routes/search.ts`:104-116); scoped-term injection + override rejection in `applyTenantScope` (`services/query-api/src/search/query-scope.ts`:145-164); route/spec assertions (`services/query-api/tests/search-query-routing.spec.ts`). |
| 2 | Search routes across hot/warm/cold tiers per requested time range with boundary handling. | ✓ VERIFIED | `resolveTierRoute` computes overlap across 7d/30d/90d windows and returns multi-alias patterns (`services/query-api/src/search/tier-router.ts`:44-95); boundary and fan-out tests in `services/query-api/tests/search-query-routing.spec.ts`. |
| 3 | Search responses expose routing metadata for analyst observability. | ✓ VERIFIED | Search success payload returns `routing.indexPattern`, `tiers`, and `requestedRange` (`services/query-api/src/routes/search.ts`:123-129); validated in tests. |
| 4 | Analysts can pivot in fixed order user -> host -> ip -> process -> rule -> case. | ✓ VERIFIED | Backend order enforcement in resolver (`services/query-api/src/search/pivot-resolver.ts`:75-139); frontend ordered execution in `executeOrderedPivotActions` (`apps/web/src/features/search/pivot-actions.ts`:172-191); verified by backend/frontend pivot tests. |
| 5 | Pivot replaces search while preserving time range and append-only history. | ✓ VERIFIED | Pivot resolver compiles filter + preserves `timeRange` + appends history (`services/query-api/src/search/pivot-resolver.ts`:155-174); route returns history/timeRange (`services/query-api/src/routes/pivots.ts`:175-179); tests assert invariants. |
| 6 | Case pivot returns linked-case context or create-case CTA metadata. | ✓ VERIFIED | Case context branching in resolver (`services/query-api/src/search/pivot-resolver.ts`:100-126); route and tests verify linked/create variants (`services/query-api/tests/pivot-route.spec.ts`). |
| 7 | Analyst/lead/manager dashboards resolve from deterministic role mapping. | ✓ VERIFIED | Explicit role->persona map in `services/query-api/src/dashboard/persona-role-map.ts`; fallback behavior tested in `services/query-api/tests/dashboard-route.spec.ts`. |
| 8 | Dashboard widget queries remain tenant-scoped. | ✓ VERIFIED | Dashboard route applies `applyTenantScope` per widget query (`services/query-api/src/routes/dashboards.ts`:99-107); tenant-isolation tests cover per-tenant request separation. |
| 9 | Shared dashboard shell renders persona-specific widget ordering without layout forks. | ✓ VERIFIED | Shared layout contract in `apps/web/src/features/dashboards/dashboard-shell.ts`; persona ordering in `apps/web/src/features/dashboards/persona-widgets.ts`; verified in `apps/web/tests/role-dashboard-shell.spec.ts`. |
| 10 | Users can save and reopen personal views with query/filters/columns/sort/density/time-range unchanged. | ✓ VERIFIED | Saved-view store payload contract in `services/search-preferences/src/saved-view-store.ts`; restore semantics in `apps/web/src/features/search/search-state.ts`; fidelity tests in `apps/web/tests/search-saved-views.spec.ts`. |
| 11 | Saved views are tenant/user scoped with no sharing in this phase. | ✓ VERIFIED | Ownership guard `actorUserId === userId` in routes (`services/search-preferences/src/routes/saved-views.ts`:107-117); store scope checks and access-denied errors (`services/search-preferences/src/saved-view-store.ts`:303-311); route tests cover denied cross-user access. |
| 12 | System default + personal default behavior is deterministic per tenant context. | ✓ VERIFIED | Personal/system default resolution in store (`services/search-preferences/src/saved-view-store.ts`:220-257); migration unique constraints for system/personal defaults (`infra/postgres/migrations/0003_saved_search_views.sql`). |
| 13 | Search UX state keeps filter chips, compact default density, comfortable toggle support, and right-panel context when restoring views. | ✓ VERIFIED | Search-state defaults + chip generation + density/time restore + right-panel preservation in `apps/web/src/features/search/search-state.ts`; verified in `apps/web/tests/search-saved-views.spec.ts`. |
| 14 | All Phase 03 plan tests pass for search/pivot/dashboard/saved-view behavior. | ✓ VERIFIED | `vitest` run: 7 files, 37 tests, all passed (2026-02-27 verification run). |

**Score:** 14/14 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
| --- | --- | --- | --- |
| `services/query-api/src/search/query-compiler.ts` | Deterministic OpenSearch DSL compile path | ✓ VERIFIED | Exists, substantive implementation, imported by search + pivot routes and tests. |
| `services/query-api/src/search/tier-router.ts` | Hot/warm/cold route resolution | ✓ VERIFIED | Exists, substantive overlap logic, used by search and pivot routes/tests. |
| `infra/opensearch/normalized-events-ism-policy.json` | 7d/30d/90d lifecycle policy | ✓ VERIFIED | Exists and substantive policy states/transitions. |
| `services/query-api/src/search/pivot-resolver.ts` | Deterministic pivot resolver + history + case context | ✓ VERIFIED | Exists, substantive logic, wired via pivot route/tests. |
| `services/query-api/src/routes/pivots.ts` | Tenant-safe pivot route contract | ✓ VERIFIED | Exists, substantive error mapping/scope/routing/execution wiring, tested. |
| `apps/web/src/features/search/pivot-history.ts` | Append-only ordered history model | ✓ VERIFIED | Exists and used by pivot actions/tests. |
| `services/query-api/src/dashboard/persona-role-map.ts` | Role->persona mapping | ✓ VERIFIED | Exists, substantive mapping + fallback, used by dashboard route/tests. |
| `services/query-api/src/dashboard/widget-registry.ts` | Persona widget contracts | ✓ VERIFIED | Exists, substantive registry, used by dashboard route/tests. |
| `apps/web/src/features/dashboards/dashboard-shell.ts` | Shared dashboard shell model | ✓ VERIFIED | Exists, substantive loader + shared layout model, used by dashboard shell tests. |
| `infra/postgres/migrations/0003_saved_search_views.sql` | Saved-view persistence schema + default constraints | ✓ VERIFIED | Exists, substantive table/index/constraint definitions. |
| `services/search-preferences/src/routes/saved-views.ts` | Saved-view CRUD/default route contracts | ✓ VERIFIED | Exists, substantive route methods + ownership guard + error mapping, tested. |
| `apps/web/src/features/search/search-state.ts` | Saved-view restore + tenant-aware UX state | ✓ VERIFIED | Exists, substantive state/save/load/apply logic, used by search saved-view tests. |

### Key Link Verification

| From | To | Via | Status | Details |
| --- | --- | --- | --- | --- |
| `services/query-api/src/routes/search.ts` | `services/query-api/src/search/query-scope.ts` | Server-enforced tenant filter injection | ✓ WIRED | `applyTenantScope` called before execution (`routes/search.ts`:113). |
| `services/query-api/src/routes/search.ts` | `services/query-api/src/search/tier-router.ts` | Time-range to index pattern selection | ✓ WIRED | `resolveTierRoute` called and `indexPattern` forwarded (`routes/search.ts`:104-117). |
| `infra/opensearch/normalized-events-template.json` | `services/query-api/src/search/query-scope.ts` | Canonical tenant field alignment | ✓ WIRED | Mapping exposes `tenantId` + `tenant_id` alias; scope injects canonical `tenantId`. |
| `apps/web/src/features/search/pivot-actions.ts` | `services/query-api/src/routes/pivots.ts` | Ordered pivot request/response contract | ✓ WIRED | `client.pivot(...)` request shape matches route contract; covered by frontend/backend route tests. |
| `services/query-api/src/routes/pivots.ts` | `services/query-api/src/search/query-scope.ts` | Tenant scoping before execution | ✓ WIRED | `applyTenantScope` applied to compiled pivot query (`routes/pivots.ts`:159). |
| `apps/web/src/features/search/pivot-history.ts` | `services/query-api/src/routes/pivots.ts` | Append-only history from pivot responses | ✓ WIRED | `pivot-actions` validates/loads route `history` into `pivot-history` model (`pivot-actions.ts`:158-164). |
| `services/query-api/src/routes/dashboards.ts` | `services/query-api/src/dashboard/widget-registry.ts` | Persona widget query resolution | ✓ WIRED | `getWidgetsForPersona` drives widget query set (`routes/dashboards.ts`:158). |
| `services/query-api/src/routes/dashboards.ts` | `services/query-api/src/search/query-scope.ts` | Tenant-safe dashboard query scope | ✓ WIRED | `applyTenantScope` applied per widget query (`routes/dashboards.ts`:106). |
| `apps/web/src/features/dashboards/dashboard-shell.ts` | `services/query-api/src/routes/dashboards.ts` | Persona widget payload consumption | ✓ WIRED | Shell consumes route-compatible payload contract (`activeTenantId/persona/widgets`) via loader. |
| `services/search-preferences/src/routes/saved-views.ts` | `infra/postgres/migrations/0003_saved_search_views.sql` | Tenant/user/default constraints | ✓ WIRED | Route/store enforce tenant+user ownership and default semantics aligned with schema constraints. |
| `apps/web/src/features/search/search-state.ts` | `services/search-preferences/src/routes/saved-views.ts` | Save/load payload parity | ✓ WIRED | Field contract parity validated by tests; integration adapter call site requires human E2E confirmation. |
| `apps/web/src/features/search/search-state.ts` | `apps/web/src/state/active-tenant-store.ts` | Active-tenant scoped restore | ✓ WIRED | `SearchStateStore` depends on `ActiveTenantStore` and enforces tenant match on apply. |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| SRCH-01 | 03-01 | Analyst can search normalized events within authorized tenant scope | ✓ SATISFIED | Search route compile->scope->execute path; tenant override rejection tests. |
| SRCH-02 | 03-02 | Analyst can pivot investigation by user/host/IP/process/rule/case | ✓ SATISFIED | Deterministic pivot order/resolution in backend + frontend adapters and tests. |
| SRCH-03 | 03-01 | Analyst can query hot/warm/cold retention tiers | ✓ SATISFIED | Tier router window overlap logic + boundary tests + routing metadata in responses. |
| SRCH-04 | 03-04 | User can save personalized searches/views | ✓ SATISFIED | Saved-view store/routes + search-state restore and tenant/user isolation tests. |
| SRCH-05 | 03-03 | Role-based dashboards for analyst/lead/manager | ✓ SATISFIED | Persona mapping + widget registry + tenant-scoped dashboard route + shared shell tests. |

Orphaned requirements: None. All Phase 03 requirement IDs in REQUIREMENTS traceability are declared by Phase 03 plans.

### Anti-Patterns Found

No blocker/warning anti-patterns found in phase key files.
- No `TODO/FIXME/PLACEHOLDER` markers in key implementation/test files.
- No `console.log`-only implementations.
- No empty/stub route handlers returning placeholder payloads in verified paths.

### Human Verification Required

### 1. End-to-End Investigation Flow

**Test:** In running app, execute scoped search -> perform full ordered pivots -> open dashboard -> save/reload view.
**Expected:** Tenant-safe results throughout, deterministic pivot progression, dashboard persona output matches role, restored view matches prior state.
**Why human:** Requires integrated runtime behavior across UI + APIs and real user interaction flow.

### 2. Dashboard UX Quality

**Test:** Compare analyst/lead/manager dashboard screens under same tenant data.
**Expected:** Same shell layout, persona-appropriate widgets/order, no layout regressions.
**Why human:** Visual hierarchy and UX clarity are not fully programmatically verifiable.

### 3. Saved-View Durability in Deployment

**Test:** Save personal views, restart relevant services, reopen defaults/views.
**Expected:** Views/defaults persist and remain tenant/user isolated.
**Why human:** Environment persistence wiring and operational durability exceed unit-test scope.

### Gaps Summary

No code-level implementation gaps were found against Phase 03 must-haves and requirements. Automated verification passed (`37/37` tests). Remaining checks are human-only integrated UX and deployment-runtime confirmation items.

---

_Verified: 2026-02-27T00:05:51Z_
_Verifier: Claude (gsd-verifier)_
