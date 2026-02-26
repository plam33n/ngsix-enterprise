---
phase: 01-tenant-access-foundation
verified: 2026-02-26T21:32:36Z
status: passed
score: 9/9 must-haves verified
re_verification:
  previous_status: gaps_found
  previous_score: 5/9
  gaps_closed:
    - "Platform Admin can create, rename, suspend, archive, and list customer tenants with immutable tenant_id."
    - "Suspended tenants are read-only for authorized users and blocked for ingest/rule-write paths."
    - "Server rejects missing-tenant or cross-tenant query attempts even if client payload is crafted."
    - "Authentication and tenant/user/role/rule configuration changes produce immutable audit records."
  gaps_remaining: []
  regressions: []
---

# Phase 1: Tenant & Access Foundation Verification Report

**Phase Goal:** Users operate in strictly isolated tenant boundaries with role-based access and auditable changes.
**Verified:** 2026-02-26T21:32:36Z
**Status:** passed
**Re-verification:** Yes - after gap closure

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Platform Admin can create, rename, suspend, archive, and list customer tenants with immutable tenant_id. | ✓ VERIFIED | Runtime API wiring exists via `createTenantControlServer` + `PostgresTenantControlStore` (`services/tenant-control/src/server.ts:34`, `services/tenant-control/src/server.ts:63`), and integration coverage exercises create/rename/suspend/archive/list + durable restart behavior (`services/tenant-control/tests/tenant-control-api.spec.ts:296`, `services/tenant-control/tests/tenant-control-api.spec.ts:344`). |
| 2 | Each user has exactly one built-in role per tenant, and role updates take effect immediately. | ✓ VERIFIED | DB enforces one role per `(tenant_id,user_id)` (`infra/postgres/migrations/0001_tenant_access.sql:23`), membership upsert keeps one record (`services/tenant-control/src/store/postgres-tenant-control-store.ts:69`), and cache-version bump is validated (`services/tenant-control/tests/tenant-control-api.spec.ts:374`). |
| 3 | Suspended tenants are read-only for authorized users and blocked for ingest/rule-write paths. | ✓ VERIFIED | Shared write guard is canonical (`packages/tenancy-model/src/tenant-write-guard.ts:15`) and enforced in ingest/rule routes (`services/ingest-gateway/src/routes/ingest.ts:71`, `services/rule-service/src/routes/rules.ts:110`) with tests asserting blocked tenants never hit downstream handlers (`services/ingest-gateway/tests/suspended-tenant-write-guard.spec.ts:49`, `services/rule-service/tests/suspended-tenant-write-guard.spec.ts:51`). |
| 4 | Analyst can query only the currently selected authorized tenant. | ✓ VERIFIED | Search route resolves tenant context then injects mandatory server-side scope before backend execution (`services/query-api/src/routes/search.ts:68`, `services/query-api/src/routes/search.ts:80`) with route-level test coverage (`services/query-api/tests/search-tenant-scope.spec.ts:133`). |
| 5 | Server rejects missing-tenant or cross-tenant query attempts even if client payload is crafted. | ✓ VERIFIED | Missing context now throws `TENANT_CONTEXT_REQUIRED` (`services/query-api/src/tenant-context.ts:93`) and route returns `TenantContextRequired` with backend skipped (`services/query-api/tests/search-tenant-scope.spec.ts:169`); crafted cross-tenant payload rejection remains covered (`services/query-api/tests/search-tenant-scope.spec.ts:103`). |
| 6 | Tenant switching is explicit and performs a hard context reset before next query. | ✓ VERIFIED | `setActiveTenant` triggers `resetTenantContext` before dispatch (`apps/web/src/state/active-tenant-store.ts:138`, `apps/web/src/state/active-tenant-store.ts:145`) and test asserts event order `context-reset -> tenant-set -> query-dispatched` (`apps/web/tests/tenant-switcher-reset.spec.ts:71`). |
| 7 | Authentication and tenant/user/role/rule configuration changes produce immutable audit records. | ✓ VERIFIED | Auth, tenant, role, and rule mutation routes emit audit events (`services/authn-adapter/src/routes/auth.ts:62`, `services/tenant-control/src/routes/tenants.ts:205`, `services/tenant-control/src/routes/tenants.ts:348`, `services/rule-service/src/routes/rules.ts:79`); persistence uses OpenSearch create-only appends (`services/audit-service/src/stores/opensearch-audit-event-store.ts:64`), and producer integration test confirms category coverage + persisted retrieval (`services/audit-service/tests/audit-producer-integration.spec.ts:33`). |
| 8 | Tenant Admin and Auditor can export only tenant-scoped audit data; Platform Admin can export tenant-scoped and platform-wide data. | ✓ VERIFIED | Scope resolver enforces role boundaries (`services/audit-service/src/routes/audit-export.ts:59`) and test suite validates deny/allow matrix (`services/audit-service/tests/audit-export.spec.ts:149`, `services/audit-service/tests/audit-export.spec.ts:183`). |
| 9 | Auditors can export audit records in both JSONL and CSV formats. | ✓ VERIFIED | Export route supports both formats with explicit content types (`services/audit-service/src/routes/audit-export.ts:164`, `services/audit-service/src/routes/audit-export.ts:175`) and tests assert JSONL + CSV responses (`services/audit-service/tests/audit-export.spec.ts:135`, `services/audit-service/tests/audit-export.spec.ts:186`). |

**Score:** 9/9 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
| --- | --- | --- | --- |
| `infra/postgres/migrations/0001_tenant_access.sql` | Tenant/membership schema + immutable tenant_id + one-role-per-tenant | ✓ VERIFIED | Lifecycle constraints, PK, immutable trigger present. |
| `packages/authz-core/src/role-matrix.ts` | Built-in role and assignment/lifecycle policy checks | ✓ VERIFIED | Role policy helpers wired by membership service. |
| `services/tenant-control/src/store/postgres-tenant-control-store.ts` | Postgres-backed tenant/membership persistence | ✓ VERIFIED | Concrete SQL-backed adapter used by runtime server composition. |
| `services/tenant-control/src/routes/tenants.ts` | Runtime tenant lifecycle + membership mutation endpoints | ✓ VERIFIED | Route handlers call membership service and emit tenant/role audit events. |
| `services/tenant-control/src/server.ts` | Control-plane runtime entrypoint wiring routes + persistent store | ✓ VERIFIED | `createTenantControlServer` composes routes with persistent membership service. |
| `services/query-api/src/tenant-context.ts` | Strict active-tenant resolution with deterministic missing-context rejection | ✓ VERIFIED | No first-available fallback remains; explicit `TENANT_CONTEXT_REQUIRED` path. |
| `services/query-api/src/search/query-scope.ts` | Mandatory server-side tenant filter rewrite + override rejection | ✓ VERIFIED | Cross-tenant/multi-tenant/wildcard payload overrides rejected. |
| `packages/tenancy-model/src/tenant-write-guard.ts` | Shared tenant write-state enforcement contract | ✓ VERIFIED | Canonical write block error + guard for suspended/archived. |
| `services/ingest-gateway/src/routes/ingest.ts` | Ingest write blocking for suspended/archived tenants | ✓ VERIFIED | Guard called pre-write with deterministic 403 response. |
| `services/rule-service/src/routes/rules.ts` | Rule mutation write blocking + audit emission | ✓ VERIFIED | Guard called pre-mutation; rule mutations emit audit events on success. |
| `services/audit-service/src/stores/opensearch-audit-event-store.ts` | OpenSearch-backed append-only audit store | ✓ VERIFIED | Uses alias `audit-events` and `op_type: "create"` writes. |
| `services/audit-service/src/server.ts` | Runtime wiring of audit writer and export routes to persisted stream | ✓ VERIFIED | Export routes read from `store.list()` used by same runtime store. |
| `services/audit-service/src/routes/audit-export.ts` | Role-scoped JSONL/CSV export behavior | ✓ VERIFIED | Enforced scope matrix + dual-format export behavior implemented. |

### Key Link Verification

| From | To | Via | Status | Details |
| --- | --- | --- | --- | --- |
| `services/tenant-control/src/server.ts` | `services/tenant-control/src/store/postgres-tenant-control-store.ts` | persistent store injection into membership service | WIRED | `new PostgresTenantControlStore(...)` in `createMembershipService`. |
| `services/tenant-control/src/routes/tenants.ts` | `services/tenant-control/src/membership-service.ts` | lifecycle and role mutations | WIRED | Routes call `createTenant`, `setTenantState`, `assignTenantRole`. |
| `services/query-api/src/routes/search.ts` | `services/query-api/src/tenant-context.ts` | strict context resolution before query execution | WIRED | `resolveActiveTenantContext` is first gate in handler. |
| `services/query-api/src/routes/search.ts` | `services/query-api/src/search/query-scope.ts` | mandatory tenant filter rewrite | WIRED | `applyTenantScope` applied before backend execution. |
| `services/ingest-gateway/src/routes/ingest.ts` | `packages/tenancy-model/src/tenant-write-guard.ts` | pre-write tenant lifecycle guard | WIRED | `assertTenantWritable` called before ingest write handler. |
| `services/rule-service/src/routes/rules.ts` | `packages/tenancy-model/src/tenant-write-guard.ts` | pre-mutation tenant lifecycle guard | WIRED | `assertTenantWritable` called before rule mutation handler. |
| `services/authn-adapter/src/routes/auth.ts` | `services/audit-service/src/audit-writer.ts` | auth mutation audit emission | WIRED | `auditWriter.write(...)` emits authentication records. |
| `services/tenant-control/src/routes/tenants.ts` | `services/audit-service/src/audit-writer.ts` | tenant/role mutation audit emission | WIRED | `auditWriter.write(...)` emits tenant/role configuration records. |
| `services/rule-service/src/routes/rules.ts` | `services/audit-service/src/audit-writer.ts` | rule mutation audit emission | WIRED | `auditWriter.write(...)` emits rule configuration records. |
| `services/audit-service/src/server.ts` | `services/audit-service/src/stores/opensearch-audit-event-store.ts` | persisted stream shared by producers/export | WIRED | Runtime composes writer and export reader over the same store instance. |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| TEN-01 | 01-01, 01-04, 01-06 | Security admin can create/manage multiple customer tenants in shared deployment | ✓ SATISFIED | Runtime tenant-control server + Postgres-backed store + lifecycle route integration tests (`services/tenant-control/tests/tenant-control-api.spec.ts`). |
| TEN-02 | 01-01, 01-04 | Security admin can assign role-based permissions per tenant | ✓ SATISFIED | Membership upsert policy + one-role-per-tenant DB constraint + immediate cache invalidation tests (`infra/postgres/migrations/0001_tenant_access.sql:23`, `services/tenant-control/tests/tenant-control-api.spec.ts:374`). |
| TEN-03 | 01-02, 01-05, 01-06 | Analyst can only view authorized tenant data at query time | ✓ SATISFIED | Strict tenant-context resolution and scoped query rewrite with missing-context/crafted-payload rejection tests (`services/query-api/tests/search-tenant-scope.spec.ts`). |
| TEN-04 | 01-03, 01-07 | Auditor can review immutable access/config change logs | ✓ SATISFIED | Producer wiring from auth/tenant/role/rule mutations + OpenSearch create-only store + role-scoped JSONL/CSV exports (`services/audit-service/tests/audit-producer-integration.spec.ts`, `services/audit-service/tests/audit-export.spec.ts`). |

Orphaned requirements check: none. All Phase 1 requirement IDs (`TEN-01..TEN-04`) are represented in phase plan frontmatter.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| --- | --- | --- | --- | --- |
| N/A | N/A | No TODO/FIXME/placeholders or empty stub implementations that block Phase 1 must-haves | ℹ️ Info | No blocker anti-patterns found in verified Phase 1 implementation paths. |

### Human Verification Required

None required for this pass. Automated and code-level verification of all Phase 1 must-haves succeeded.

### Re-verification Check Run

- `npm exec --yes --package vitest -- vitest run services/tenant-control/tests/tenant-control-api.spec.ts services/tenant-control/tests/membership-service.spec.ts services/query-api/tests/search-tenant-scope.spec.ts services/ingest-gateway/tests/suspended-tenant-write-guard.spec.ts services/rule-service/tests/suspended-tenant-write-guard.spec.ts services/audit-service/tests/audit-export.spec.ts services/audit-service/tests/opensearch-audit-store.spec.ts services/audit-service/tests/audit-producer-integration.spec.ts apps/web/tests/tenant-switcher-reset.spec.ts`
- Result: 9 test files passed, 37 tests passed.

### Gaps Summary

All previously reported Phase 1 blocking gaps are closed. Tenant-control behavior is runtime-reachable with persistent store wiring, missing tenant context is explicitly rejected, suspended-tenant write blocking now covers ingest and rule mutation paths, and audit producers are wired to append-only OpenSearch-backed persistence with export on the same event stream.

---

_Verified: 2026-02-26T21:32:36Z_
_Verifier: Codex (gsd-verifier)_
