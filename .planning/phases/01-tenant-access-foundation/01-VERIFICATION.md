---
phase: 01-tenant-access-foundation
verified: 2026-02-26T20:40:20Z
status: gaps_found
score: 5/9 must-haves verified
gaps:
  - truth: "Platform Admin can create, rename, suspend, archive, and list customer tenants with immutable tenant_id."
    status: failed
    reason: "Core service logic exists, but it is not wired into any runtime API/entrypoint and uses only in-memory store implementation in this repo."
    artifacts:
      - path: "services/tenant-control/src/membership-service.ts"
        issue: "Referenced only by tests; no runtime integration path"
    missing:
      - "Wire MembershipService into a real control-plane API entrypoint"
      - "Implement and wire a persistent Postgres-backed TenantControlStore"
  - truth: "Suspended tenants are read-only for authorized users and blocked for ingest/rule-write paths."
    status: failed
    reason: "Tenant write blocking exists in membership service, but ingest/rule-write enforcement paths are absent in Phase 1 code."
    artifacts:
      - path: "services/tenant-control/src/membership-service.ts"
        issue: "No integration with ingest or rule-write services"
    missing:
      - "Add shared suspension guard middleware/hooks to ingest and rule mutation services"
      - "Add cross-service tests proving suspended tenant writes are rejected"
  - truth: "Server rejects missing-tenant or cross-tenant query attempts even if client payload is crafted."
    status: failed
    reason: "Cross-tenant crafted payloads are rejected, but missing tenant context falls back to last-used/first-available instead of strict rejection."
    artifacts:
      - path: "services/query-api/src/tenant-context.ts"
        issue: "Implicit fallback to first available tenant"
    missing:
      - "Decide strict behavior for missing tenant context and enforce it consistently"
      - "If strict mode is required, remove implicit first-available fallback"
  - truth: "Authentication and tenant/user/role/rule configuration changes produce immutable audit records."
    status: failed
    reason: "Audit writer and export route are implemented, but no producer wiring from auth/tenant/role/rule mutation paths and no OpenSearch writer integration in repo."
    artifacts:
      - path: "services/audit-service/src/audit-writer.ts"
        issue: "In-memory append store only; no OpenSearch append-only write path"
      - path: "services/audit-service/src/routes/audit-export.ts"
        issue: "Export route exists but is only exercised in tests"
    missing:
      - "Emit audit events from auth and configuration mutation flows"
      - "Implement OpenSearch-backed append-only AuditEventStore using audit-events index alias"
---

# Phase 1: Tenant & Access Foundation Verification Report

**Phase Goal:** Users operate in strictly isolated tenant boundaries with role-based access and auditable changes.
**Verified:** 2026-02-26T20:40:20Z
**Status:** gaps_found
**Re-verification:** No - initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Platform Admin can create, rename, suspend, archive, and list customer tenants with immutable tenant_id. | ✗ FAILED | Service methods exist (`createTenant`, `renameTenant`, `setTenantState`) but module is test-only wiring in this repo (`services/tenant-control/tests/membership-service.spec.ts:10`). |
| 2 | Each user has exactly one built-in role per tenant, and role updates take effect immediately. | ✓ VERIFIED | PK `(tenant_id, user_id)` and role checks in migration (`infra/postgres/migrations/0001_tenant_access.sql:23`) plus cache invalidation in service (`services/tenant-control/src/membership-service.ts:243`). |
| 3 | Suspended tenants are read-only for authorized users and blocked for ingest/rule-write paths. | ✗ FAILED | Tenant write guard exists (`assertTenantWritable`) in membership service (`services/tenant-control/src/membership-service.ts:141,185`), but no ingest/rule services are present to enforce blocked writes. |
| 4 | Analyst can query only the currently selected authorized tenant. | ✓ VERIFIED | Tenant context resolution + server-side scope rewrite are wired (`services/query-api/src/routes/search.ts:1-2,34`) and tests pass (`services/query-api/tests/search-tenant-scope.spec.ts`). |
| 5 | Server rejects missing-tenant or cross-tenant query attempts even if client payload is crafted. | ✗ FAILED | Cross-tenant override detection exists (`services/query-api/src/search/query-scope.ts:153`), but missing tenant falls back to `last_used`/`first_available` (`services/query-api/src/tenant-context.ts:80-103`). |
| 6 | Tenant switching is explicit and performs a hard context reset before next query. | ✓ VERIFIED | `setActiveTenant` triggers `resetTenantContext` and ordered events (`apps/web/src/state/active-tenant-store.ts:132-148`), covered by test event ordering assertions (`apps/web/tests/tenant-switcher-reset.spec.ts`). |
| 7 | Authentication and tenant/user/role/rule configuration changes produce immutable audit records. | ✗ FAILED | Audit writer exists but only in-memory append store (`services/audit-service/src/audit-writer.ts:17-24`) and no producer integration from mutation paths found. |
| 8 | Tenant Admin and Auditor can export only tenant-scoped audit data; Platform Admin can export tenant-scoped and platform-wide data. | ✓ VERIFIED | Role/scope gating is implemented in `resolveScope` (`services/audit-service/src/routes/audit-export.ts:62-82`) and validated in tests (`services/audit-service/tests/audit-export.spec.ts:149-206`). |
| 9 | Auditors can export audit records in both JSONL and CSV formats. | ✓ VERIFIED | Format handling and content types implemented (`services/audit-service/src/routes/audit-export.ts:86,164-177`) with tests for both formats (`services/audit-service/tests/audit-export.spec.ts`). |

**Score:** 5/9 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
| --- | --- | --- | --- |
| `infra/postgres/migrations/0001_tenant_access.sql` | Tenant/membership schema + lifecycle constraints | ✓ VERIFIED | Contains lifecycle checks, immutable tenant trigger, membership PK. |
| `packages/authz-core/src/role-matrix.ts` | Built-in roles + assignment/lifecycle policy | ✓ VERIFIED | Exports role matrix and policy helpers; consumed by membership service. |
| `services/tenant-control/src/membership-service.ts` | Tenant CRUD + role assignment service | ⚠️ ORPHANED | Substantive implementation, but no runtime import usage beyond tests. |
| `services/query-api/src/tenant-context.ts` | Active tenant resolution with authorization | ✓ VERIFIED | Imported by search route and covered by tests. |
| `services/query-api/src/search/query-scope.ts` | Mandatory server-side tenant filter rewrite | ✓ VERIFIED | Used by search route and enforced in tests. |
| `apps/web/src/components/header/TenantSwitcher.tsx` | Explicit tenant switcher behavior | ⚠️ ORPHANED | Functional model exists; no app runtime usage found in repo outside tests. |
| `services/audit-service/src/audit-event-schema.ts` | Versioned audit schema | ✓ VERIFIED | Category, actor, scope, evidence schema present and used by writer. |
| `infra/opensearch/audit-index-template.json` | Append-only audit index template | ⚠️ PARTIAL | Config exists; no deployment/app binding evidence in repo. |
| `services/audit-service/src/routes/audit-export.ts` | Role-scoped JSONL/CSV export endpoint logic | ⚠️ ORPHANED | Route logic is substantive but only referenced by tests in repo. |

### Key Link Verification

| From | To | Via | Status | Details |
| --- | --- | --- | --- | --- |
| `services/tenant-control/src/membership-service.ts` | `packages/authz-core/src/role-matrix.ts` | authorization checks before mutations | WIRED | Imports + calls to `canAssignRole`/`canManageTenantLifecycle`. |
| `services/tenant-control/src/membership-service.ts` | `infra/postgres/migrations/0001_tenant_access.sql` | queries against tenants/tenant_memberships schema | PARTIAL | SQL table names are declared as constants, but no DB adapter executes them. |
| `apps/web/src/components/header/TenantSwitcher.tsx` | `apps/web/src/state/active-tenant-store.ts` | explicit switch/reset dispatch | WIRED | `setActiveTenant` and `resetTenantContext` calls are present. |
| `services/query-api/src/routes/search.ts` | `services/query-api/src/search/query-scope.ts` | query rewrite before backend execution | WIRED | `applyTenantScope` enforced before executeSearch callback. |
| `services/audit-service/src/audit-writer.ts` | `infra/opensearch/audit-index-template.json` | writes to append-only audit index/data stream | PARTIAL | Alias string `audit-events` exists, but no OpenSearch write implementation. |
| `services/audit-service/src/routes/audit-export.ts` | `infra/opensearch/security/audit-export-roles.json` | role-scope enforcement | PARTIAL | Role policy is duplicated in TypeScript; JSON policy file is not consumed in code. |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| TEN-01 | 01-01 | Security admin can create/manage multiple tenants in shared deployment | ✗ BLOCKED | Service logic exists, but no runtime API wiring or persistent store integration for shared deployment operation. |
| TEN-02 | 01-01 | Security admin can assign role-based permissions per tenant | ✓ SATISFIED | Role matrix + assignment policy + one-role-per-tenant behavior with cache invalidation tests. |
| TEN-03 | 01-02 | Analyst only sees authorized tenant data at query time | ✓ SATISFIED | `handleSearchRequest` + `applyTenantScope` enforce tenant filter and crafted payload rejection. |
| TEN-04 | 01-03 | Auditor reviews immutable access/config change logs | ✗ BLOCKED | Export logic exists, but event production from auth/config mutations and immutable backend write path are not wired. |

Orphaned requirements check: none. All Phase 1 requirements (`TEN-01..TEN-04`) appear in plan `requirements` fields.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| --- | --- | --- | --- | --- |
| N/A | N/A | No TODO/FIXME/placeholders or empty stub handlers in Phase 1 key files | ℹ️ Info | No direct stub/comment anti-pattern blockers found. |

### Human Verification Required

None for this pass because automated verification already found blocking implementation gaps.

### Gaps Summary

Phase 1 includes strong domain logic and tests for tenant RBAC, tenant-scoped query enforcement, and audit export formatting/authorization. However, goal-backward verification found critical delivery gaps: runtime wiring is missing for tenant management and audit flows, missing-tenant query behavior does not match strict must-have wording, and audit capture is not connected to real auth/config mutation producers nor an immutable OpenSearch-backed store. As implemented, the repository demonstrates foundations, but not complete goal achievement for end-user operation in a shared deployment.

---

_Verified: 2026-02-26T20:40:20Z_
_Verifier: Codex (gsd-verifier)_
