# Phase 1: Tenant & Access Foundation - Research

**Researched:** 2026-02-26
**Domain:** Multi-tenant access control, query-time isolation, and immutable auditability for SIEM control/data plane
**Confidence:** MEDIUM-HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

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

### Deferred Ideas (OUT OF SCOPE)
- Cross-tenant aggregate/search experiences for privileged workflows (future phase).
- Custom role creation and advanced RBAC composition (future phase).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| TEN-01 | Security admin can create and manage multiple customer tenants in a shared deployment. | Tenant registry schema, lifecycle state machine (`active/suspended/archived`), explicit tenant admin boundaries, and tenancy-aware management APIs. |
| TEN-02 | Security admin can assign role-based permissions to users per tenant. | Tenant membership model (`user_id + tenant_id -> single role`), fixed role matrix, immediate entitlement invalidation strategy, and admin override policy. |
| TEN-03 | Analyst can only view data for authorized tenants, enforced at query time. | Mandatory active-tenant context + server-side query rewrite + OpenSearch DLS defense-in-depth + no cross-tenant query path in v1. |
| TEN-04 | Auditor can review access and configuration changes with immutable audit logs. | OpenSearch Security audit logs + append-only audit index + ISM retention policy + CSV/JSONL export contracts and role-based export scope. |
</phase_requirements>

## Summary

This phase is mostly an authorization architecture phase, not a UI phase. The key planning risk is accidental trust in client-side context or long-lived token claims for tenant authorization. You need server-enforced tenant context, runtime entitlement checks, and query-layer enforcement that cannot be bypassed by crafted requests.

The most important design choice is to keep tenant memberships and per-tenant roles as first-class data owned by your platform (not only embedded in login tokens), then enforce the same tenant boundary in three places: API authorization, query construction, and OpenSearch security controls. This gives immediate role-change effect and makes cross-tenant leakage materially harder.

For immutable auditing, treat audit as a dedicated pipeline with append-only storage and retention policy from day one. OpenSearch gives native building blocks (Security audit logs, append-only index, ISM, reporting export), but you still need strict writer permissions and export authorization rules to satisfy TEN-04 end-to-end.

**Primary recommendation:** Plan Phase 1 around a defense-in-depth tenant isolation model: runtime entitlement checks + enforced query scoping + append-only auditable change trail.

## Standard Stack

### Core
| Library/Platform | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| OpenSearch | 3.5.x current (released 2026-02-10) | Query-time tenant enforcement, security roles/DLS, audit storage | Already core to project; native Security plugin supports RBAC + DLS + audit logging. |
| Keycloak | 26.5.4 downloads current | OIDC identity provider and session/token lifecycle | Mature self-hosted IAM with revocation controls and short-lifetime token patterns. |
| PostgreSQL | 18.x current supported | Authoritative tenant/membership model and control-plane data | Strong transactional model and RLS capabilities for tenancy guardrails. |

### Supporting
| Library/Feature | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| OpenSearch Security Audit Logs | OpenSearch Security (latest docs) | Access/config-change audit capture | Enable at phase start so all admin/security operations are auditable. |
| OpenSearch Append-only Index | Latest docs | Immutable audit event persistence behavior | Use for platform audit events generated by your APIs/services. |
| OpenSearch ISM | Latest docs | 365-day retention workflow | Apply to audit index/data stream for age-based state transitions/deletion. |
| OpenSearch Reporting | Latest docs | CSV export path for auditors | Use for tenant-scoped CSV export; build JSONL export in API as stream. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| OpenSearch 3.x current | OpenSearch 2.19.x maintenance line | 2.19 may reduce upgrade risk if ecosystem plugins lag behind 3.x, but misses newest fixes/features. |
| OpenSearch DLS + API scoping | API scoping only | Simpler, but weaker defense-in-depth and higher leak risk from query bugs. |
| Keycloak as central IdP | In-house auth service | Hand-rolled auth/token lifecycle adds large security and maintenance risk. |

**Installation (pin exact patch in IaC):**
```bash
# Infrastructure baseline (versions pinned in Helm/Terraform/Ansible)
# OpenSearch 3.5.x
# Keycloak 26.5.4
# PostgreSQL 18.x (or 17.x fully patched)
```

## Architecture Patterns

### Recommended Project Structure
```
services/
├── access-api/              # tenant CRUD, membership CRUD, role assignment APIs
├── search-gateway/          # enforced tenant-scoped query construction/proxying
├── audit-service/           # append-only audit writes + export APIs (CSV/JSONL)
└── authn-adapter/           # OIDC integration and token/session validation

packages/
├── authz-core/              # role matrix, permission checks, tenant-context guards
├── tenancy-model/           # tenant lifecycle and membership domain model
└── audit-schema/            # event schema, versioning, hashing/signing helpers

infra/
├── opensearch-security/     # roles, role mappings, DLS templates, audit settings
├── keycloak/                # realm/client/session/token settings
└── postgres/                # schema migrations, RLS policies, grants
```

### Pattern 1: Runtime Entitlements as Source of Truth
**What:** Keep tenant memberships/roles in platform DB and evaluate authorization at request time (with short cache), not solely from login token claims.
**When to use:** Any operation that changes tenant membership or role and must take effect immediately.
**Example:**
```sql
-- Source: project recommendation (aligned with locked role model)
create table tenant_memberships (
  user_id uuid not null,
  tenant_id uuid not null,
  role text not null check (role in ('platform_admin','tenant_admin','analyst','auditor')),
  assigned_at timestamptz not null default now(),
  assigned_by uuid not null,
  primary key (user_id, tenant_id)
);
```

### Pattern 2: Enforced Tenant Context + Query Rewrite + DLS
**What:** Require a server-validated active tenant context, inject mandatory `tenant_id` filter into all search queries, and backstop with OpenSearch DLS.
**When to use:** All analyst/auditor read paths (TEN-03).
**Example:**
```json
// Source: OpenSearch DLS roles API pattern
PUT _plugins/_security/api/roles/tenant_reader
{
  "index_permissions": [
    {
      "index_patterns": ["events-*"],
      "dls": "{\"term\":{\"tenant_id\":\"${attr.tenant_id}\"}}",
      "allowed_actions": ["read"]
    }
  ]
}
```

### Pattern 3: Immutable Audit Event Stream
**What:** Persist audit events to append-only index/data stream, configure retention with ISM, and expose controlled export endpoints.
**When to use:** All auth/access/configuration changes and export operations (TEN-04).
**Example:**
```json
// Source: OpenSearch append-only index setting
PUT /audit-events-000001
{
  "settings": {
    "index.append_only.enabled": true
  }
}
```

### Anti-Patterns to Avoid
- **Token-only authorization:** role change latency until token expiry breaks "immediate" access-change expectation.
- **Client-trusted tenant selection:** header/UI-only enforcement leads to trivial cross-tenant bypass.
- **Single-layer filtering:** API-only or DLS-only isolation is fragile; use layered enforcement.
- **Mutable audit tables:** update/delete support invalidates immutability and forensic trust.
- **Mixed DLS write/read roles:** OpenSearch warns DLS with write perms can cause inconsistent behavior.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Identity, login, token lifecycle | Custom auth server/token issuer | Keycloak OIDC | Avoids high-risk custom auth and gives revocation/session controls. |
| Query isolation engine | Ad-hoc tenant filter string concatenation | OpenSearch Security DLS + structured query builders | DLS is native and easier to reason about/audit than scattered custom filters. |
| Audit immutability mechanics | Custom "immutable" flags in mutable table | OpenSearch append-only index + restricted writer privileges | Native operation blocking for update/delete paths reduces bypass surface. |
| Retention lifecycle | Manual cron cleanup scripts | OpenSearch ISM policies | Native policy engine with state transitions and operational visibility. |
| CSV report generation | Bespoke CSV rendering layer for Dashboards data | OpenSearch Reporting plugin | Existing role-aware export workflow and scheduler support. |

**Key insight:** In this domain, custom security plumbing fails in edge cases first; native security/storage controls plus narrow custom glue is safer and faster.

## Common Pitfalls

### Pitfall 1: RLS Safety Assumptions in Postgres
**What goes wrong:** Team assumes RLS covers all access paths; owner/superuser/bypass roles still see cross-tenant rows.
**Why it happens:** PostgreSQL explicitly allows `BYPASSRLS`, and table owners bypass unless forced.
**How to avoid:** Use dedicated non-owner app roles; apply `FORCE ROW LEVEL SECURITY` where needed; keep privileged roles out of request path.
**Warning signs:** Integration tests pass as owner role but fail under least-privilege runtime role.

### Pitfall 2: DLS Role Composition Surprises
**What goes wrong:** Combining multiple roles yields broader or unexpected visibility.
**Why it happens:** OpenSearch combines DLS clauses with logical `OR`; mixing DLS and non-DLS roles has nuanced behavior.
**How to avoid:** Define explicit, minimal tenant-scoped read roles; test role combinations before production.
**Warning signs:** User with multiple mappings can query documents outside expected tenant scope.

### Pitfall 3: "Immediate" Role Changes Not Actually Immediate
**What goes wrong:** User keeps old access after admin role change.
**Why it happens:** Existing access tokens remain valid unless short-lived or actively invalidated.
**How to avoid:** Keep access tokens short-lived, use refresh rotation, clear entitlement caches on assignment changes, and use not-before revocation for incident response.
**Warning signs:** Access still present after assignment removal until next login/refresh interval.

### Pitfall 4: Incomplete Audit Coverage
**What goes wrong:** Logs exist but miss sensitive actions (role mapping edits, auth failures, export actions).
**Why it happens:** Audit logging defaults and categories are not fully enabled/tuned.
**How to avoid:** Enable OpenSearch audit logging/configuration at bootstrap; define required event taxonomy and coverage tests.
**Warning signs:** Security incidents without corresponding actor/action records.

### Pitfall 5: Export Path Limits Ignored
**What goes wrong:** Large CSV exports fail/truncate unexpectedly.
**Why it happens:** Reporting has version-dependent CSV limits and memory constraints.
**How to avoid:** Pin OpenSearch version behavior in requirements, support paged JSONL API export, and cap/report export size clearly in UI.
**Warning signs:** Auditor exports succeed for small sets but fail for large time windows.

## Code Examples

Verified patterns from official sources:

### OpenSearch DLS Role (tenant filter)
```json
// Source: https://docs.opensearch.org/latest/security/access-control/document-level-security/
PUT _plugins/_security/api/roles/public_data
{
  "index_permissions": [
    {
      "index_patterns": ["events-*"],
      "dls": "{\"term\": { \"tenant_id\": \"<tenant_id>\" }}",
      "allowed_actions": ["read"]
    }
  ]
}
```

### PostgreSQL RLS Enablement
```sql
-- Source: https://www.postgresql.org/docs/current/ddl-rowsecurity.html
alter table tenant_memberships enable row level security;
create policy tenant_isolation on tenant_memberships
  using (tenant_id = current_setting('app.tenant_id')::uuid);
```

### OpenSearch Security Audit Logging Bootstrap
```yaml
# Source: https://docs.opensearch.org/latest/security/audit-logs/index/
plugins.security.audit.type: internal_opensearch
plugins.security.audit.config.enable_rest: true
plugins.security.audit.config.enable_transport: true
```

### OpenSearch Append-Only Audit Index
```json
// Source: https://docs.opensearch.org/latest/im-plugin/append-only-index/
PUT /audit-events-000001
{
  "settings": {
    "index.append_only.enabled": true
  }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| App-only tenant filters in query code | Layered enforcement: API guards + OpenSearch DLS + role mapping | Broadly standardized in modern OpenSearch Security usage | Reduces single-point isolation failures. |
| Mutable audit tables | Append-only index mode for immutable event workloads | OpenSearch append-only index documented in current releases | Stronger forensic integrity and simpler immutability controls. |
| Manual retention scripts | ISM policy-driven lifecycle transitions | ISM long-standing plugin pattern | Predictable retention and lower ops error risk. |
| Realm-wide logout as "revocation" | Token-lifespan + not-before policy + refresh strategy | Reinforced in current Keycloak admin docs | Better control of stale privilege windows after role changes/incidents. |

**Deprecated/outdated:**
- Treating "Sign out all active sessions" as full token revocation in all clients is outdated/incomplete; Keycloak docs explicitly call out limits.

## Open Questions

1. **Where is authoritative tenant-role membership stored for runtime checks?**
   - What we know: One user can belong to multiple tenants, with one role per tenant.
   - What's unclear: Whether entitlements are IdP-claims-driven, DB-driven, or hybrid.
   - Recommendation: Make platform DB authoritative; use IdP for identity/session only.

2. **How strict should immutability be for audit evidence?**
   - What we know: Requirement asks for immutable logs and exportability.
   - What's unclear: Whether logical immutability is enough or legal-hold/WORM evidence is required.
   - Recommendation: Start with append-only + restricted admin + snapshots; decide legal-hold requirements now to avoid redesign.

3. **How will tenant suspension gates be enforced across services?**
   - What we know: Suspended is read-only and disables ingestion/rule execution.
   - What's unclear: Exact control points for ingestion and correlator services.
   - Recommendation: Define shared `tenant_state` contract and mandatory guard middleware in each service.

4. **What is the phase-1 export contract for JSONL?**
   - What we know: CSV and JSONL are required.
   - What's unclear: Whether JSONL comes from Dashboards/reporting or platform API.
   - Recommendation: Implement JSONL as streaming API from audit index; use Dashboards reporting for CSV.

5. **What runtime stack will host access/search/audit services?**
   - What we know: Repo currently contains planning docs only (no scaffolded app code).
   - What's unclear: Backend framework, migration tooling, and testing framework.
   - Recommendation: Make this a Wave-0 planning decision before task breakdown.

## Sources

### Primary (HIGH confidence)
- OpenSearch DLS docs: https://docs.opensearch.org/latest/security/access-control/document-level-security/ (DLS behavior, OR composition, write warning, DLS modes)
- OpenSearch users/roles docs: https://docs.opensearch.org/latest/security/access-control/users-roles/ (roles, DLS/FLS/tenant mapping)
- OpenSearch OIDC docs: https://docs.opensearch.org/latest/security/authentication-backends/openid-connect/ (OIDC integration, key rollover, DoS rate limits)
- OpenSearch audit logs docs: https://docs.opensearch.org/latest/security/audit-logs/index/ (enablement, tracked events, settings)
- OpenSearch append-only index docs: https://docs.opensearch.org/latest/im-plugin/append-only-index/ (immutability behavior and limits)
- OpenSearch ISM docs: https://docs.opensearch.org/latest/im-plugin/ism/index/ (retention/lifecycle policy)
- OpenSearch reporting docs: https://docs.opensearch.org/latest/reporting/report-dashboard-index/ (CSV/PDF/PNG export behavior)
- OpenSearch version history: https://docs.opensearch.org/latest/version-history/ (current release info)
- Keycloak server admin docs: https://www.keycloak.org/docs/latest/server_admin/ (session revocation and token lifespan behavior)
- Keycloak downloads: https://www.keycloak.org/downloads (current downloadable server version)
- PostgreSQL RLS docs (current): https://www.postgresql.org/docs/current/ddl-rowsecurity.html (RLS semantics and bypass behavior)
- PostgreSQL CVE-2024-10976: https://www.postgresql.org/support/security/CVE-2024-10976/ (RLS-related version risk)

### Secondary (MEDIUM confidence)
- OpenSearch release schedule/maintenance: https://opensearch.org/releases/ (release cadence and maintenance status)
- Keycloak 26.5.3 release notes: https://www.keycloak.org/2026/02/keycloak-2653-released (security and bug context for recent patch line)

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM-HIGH - Strong source coverage for OpenSearch/Keycloak/PostgreSQL, but project runtime framework is still undecided.
- Architecture: MEDIUM-HIGH - Patterns are consistent with official platform capabilities and locked phase constraints.
- Pitfalls: HIGH - Directly supported by official docs and security advisories.

**Research date:** 2026-02-26
**Valid until:** 2026-03-28 (re-check before implementation if infrastructure versions change)
