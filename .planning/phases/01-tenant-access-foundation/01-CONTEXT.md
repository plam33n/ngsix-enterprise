# Phase 1: Tenant & Access Foundation - Context

**Gathered:** 2026-02-26
**Status:** Ready for planning

<domain>
## Phase Boundary

Define tenant boundaries, role-based access, access-scope behavior, and immutable auditability for access/configuration changes in a shared-cluster MSSP deployment. This phase establishes enforcement and governance foundations; new product capabilities remain out of scope.

</domain>

<decisions>
## Implementation Decisions

### Tenant Boundary Model
- Tenant unit in v1 is customer organization only.
- Tenant identity uses immutable `tenant_id` with editable display name.
- Tenant lifecycle states are `active`, `suspended`, and `archived`.
- Suspended tenants are read-only for authorized users; ingestion and rule execution are disabled.

### User Access Scope Behavior
- One user identity can be assigned to multiple tenants.
- Default tenant after login is the last-used tenant.
- Tenant switching is explicit via a header switcher and triggers hard context reset.
- Cross-tenant aggregate views/search are out of v1 scope; interaction is one-tenant-at-a-time.

### Role Model Shape
- v1 uses fixed built-in roles only (no custom role builder).
- Built-in roles are `Platform Admin`, `Tenant Admin`, `Analyst`, and `Auditor`.
- Each user has exactly one role per tenant.
- `Tenant Admin` manages role assignment within their tenant; `Platform Admin` can override across tenants.

### Audit Trail Behavior
- Immutable audit coverage includes authentication events and tenant/user/role/rule configuration changes.
- Audit export formats in v1 are JSONL and CSV.
- Default audit retention is 365 days.
- Export permissions: `Tenant Admin` and `Auditor` can export tenant-scoped logs; `Platform Admin` can export tenant-scoped and platform-wide logs.

### Claude's Discretion
- Exact audit event field schema and key naming conventions.
- UX details for tenant switcher placement/visual treatment.
- Role-assignment UI flow details and confirmation interactions.

</decisions>

<specifics>
## Specific Ideas

- Keep v1 strict and predictable: one-tenant-at-a-time analyst context and fixed role set.
- Preserve operational flexibility with multi-tenant user identities while enforcing hard tenant boundaries.

</specifics>

<deferred>
## Deferred Ideas

- Cross-tenant aggregate/search experiences for privileged workflows (future phase).
- Custom role creation and advanced RBAC composition (future phase).

</deferred>

---

*Phase: 01-tenant-access-foundation*
*Context gathered: 2026-02-26*
