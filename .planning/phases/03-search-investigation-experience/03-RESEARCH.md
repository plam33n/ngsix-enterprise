# Phase 3: Search & Investigation Experience - Research

**Researched:** 2026-02-26
**Domain:** Tenant-scoped event search UX, investigation pivots, retention-tier querying, personalized views, and role-persona dashboards
**Confidence:** MEDIUM-HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
### Search UX
- Primary search input is KQL/free query with quick filters.
- Results table defaults to compact density with a user toggle to comfortable density.
- Event details open in a right-side panel to preserve investigation context.
- Active filters are visible as chips with a persistent top filter bar for quick edit/remove.

### Investigation Pivots
- Pivot quick-action order is fixed: `user -> host -> ip -> process -> rule -> case`.
- Pivot action replaces current search while preserving pivot history.
- Pivot keeps the current time range unchanged.
- Case pivot opens case side panel when linked; otherwise presents CTA to create case.

### Personalization
- Saved view stores: query, filters, selected columns, sort order, density, and relative time range.
- Saved views are scoped per user and per tenant.
- System default view exists, and each user may set their own personal default.
- Sharing saved views is out of scope for Phase 3 (personal views only in this phase).

### Role-Based Dashboards
- Use one shared dashboard layout shell with role-specific widget sets.
- Analyst dashboard prioritizes alert queue, recent events, and most-used pivots.
- Lead dashboard prioritizes detection trends, source quality, and team workload.
- Manager dashboard prioritizes executive KPIs: risk, volume, MTTR, and compliance.

### Claude's Discretion
- Exact visual styling, spacing, and typography within the selected UX model.
- Exact interaction microdetails for pivot history and panel transitions.
- Internal API/data-shaping strategy to support the locked behavior decisions.

### Deferred Ideas (OUT OF SCOPE)
- Sharing saved views across users/teams (future phase).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| SRCH-01 | Analyst can search normalized events within authorized tenant scope. | Reuse existing `resolveActiveTenantContext` + `applyTenantScope` server enforcement pattern, add query compiler path (KQL/free query + quick filters) that always emits tenant-scoped OpenSearch DSL. |
| SRCH-02 | Analyst can pivot investigation by key entities (user, host, IP, process, rule, case). | Implement deterministic pivot resolver that converts selected entity to filter clauses, preserves time range, and appends immutable pivot-history entries. |
| SRCH-03 | Analyst can query hot (7d), warm (30d), and cold (90d) retention tiers with configurable policies. | Use index/state lifecycle policy + tier alias strategy and bounded date-range routing so queries hit appropriate retention windows with explicit tier metadata in results. |
| SRCH-04 | User can save personalized searches and views for later reuse. | Add Postgres-backed `saved_search_views` table scoped by `(tenant_id, user_id)` with JSONB payload for query/filters/columns/sort/density/time range and default-view flags. |
| SRCH-05 | Role-based dashboards are available for analyst, lead, and manager personas. | Build one dashboard shell + widget registry keyed by persona, backed by `_msearch`/aggregations for role-specific KPIs and queue/trend cards. |
</phase_requirements>

## Summary

Phase 3 should be planned as two bounded surfaces: a query surface (search, pivots, retention routing) and a personalization surface (saved views + role dashboards). The repository already has the critical security primitive for SRCH-01: active-tenant resolution and forced tenant filter injection in `services/query-api`. Planning should preserve this model and ensure every new endpoint or dashboard query path goes through the same tenant guard.

The major architecture risk is schema/query-field drift. Current normalized mappings use `tenantId` while query scoping currently injects `tenant_id`. If this mismatch is not resolved first, Phase 3 can appear functionally complete in tests but return empty results in production search paths. Treat this as a Wave 0 prerequisite.

Retention tiers are best implemented as policy-managed index lifecycle windows (7/30/90 day behavior) plus query-time tier routing based on requested time range. For UX, keep pivot/search state local and explicit: replace query on pivot, preserve timerange, preserve history stack, and keep event details in side panel to avoid navigation resets.

**Primary recommendation:** Plan Phase 3 in this order: `(1) query contract + tenant-field alignment, (2) retention routing + tier policy, (3) pivot/state machine, (4) saved views storage/API, (5) dashboard widget aggregation API + persona mapping`.

## Standard Stack

### Core
| Library/Platform | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| OpenSearch Query DSL + aggregations | Cluster-pinned (current 3.x line in this repo context) | Search, pivot filters, dashboard metrics | Native capability already used by this system and required for tenant-safe query rewriting. |
| OpenSearch Index State Management (ISM) | Cluster-pinned | Tier lifecycle/state transitions for hot/warm/cold behavior | Official mechanism for policy-driven index lifecycle and retention transitions. |
| PostgreSQL | Existing project runtime | Persist personalized saved views and defaults | Already used by project migrations; ideal for per-user/per-tenant relational constraints. |
| TypeScript service modules + Vitest | Existing repo standard | Query API, pivot resolver, dashboard composition, regression coverage | Matches all current services/tests and minimizes integration risk. |

### Supporting
| Library/Feature | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| OpenSearch Point in Time + `search_after` | Cluster-pinned | Stable pagination for large, time-sorted result sets | Use for result tables that go beyond shallow paging and must avoid `from/size` deep-page cost. |
| OpenSearch `_msearch` API | Cluster-pinned | Batch dashboard widget queries | Use on role dashboards to fetch KPI tiles/charts in one request round-trip. |
| Date math range queries (`now-7d`, etc.) | Cluster-pinned | Relative time windows for saved views and tier routing | Use for default/personal relative time ranges and consistent retention-tier selection. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Custom KQL parser implementation | OpenSearch `query_string` plus structured quick-filter compiler | Faster delivery and fewer parser edge cases, but exact KQL parity may be limited unless explicitly validated. |
| Storing saved views in OpenSearch docs | Postgres relational table | OpenSearch doc storage is flexible but harder to enforce per-user default constraints and migration discipline. |
| Separate dashboard per role implementation | Shared shell + role widget registry | Separate pages are simpler initially but create drift and duplicated behavior over time. |

**Installation (if new dependencies are introduced during implementation):**
```bash
npm install zod
```

## Architecture Patterns

### Recommended Project Structure
```
services/
├── query-api/
│   ├── src/routes/search.ts                 # existing tenant-safe search route
│   ├── src/search/query-compiler.ts         # KQL/free query + quick filters -> DSL
│   ├── src/search/pivot-resolver.ts         # entity pivot -> filter clauses/history payload
│   ├── src/search/tier-router.ts            # 7d/30d/90d window routing + tier labels
│   └── src/routes/dashboards.ts             # role-persona widget query endpoint
├── search-preferences/
│   ├── src/saved-view-store.ts              # postgres persistence
│   └── src/routes/saved-views.ts            # CRUD + default-selection rules

apps/web/
├── src/features/search/search-state.ts      # query/filter/chips/history/density state model
├── src/features/search/pivot-actions.ts     # ordered pivot actions
└── src/features/dashboards/widget-registry.ts # shared shell + persona widgets

infra/postgres/migrations/
└── 0003_saved_search_views.sql
```

### Pattern 1: Tenant-Safe Query Compilation Boundary
**What:** Compile user query input (free text + quick filters + pivot clauses) to OpenSearch DSL in one server boundary, then apply forced tenant scope.
**When to use:** Every search and dashboard data request.
**Example:**
```typescript
const compiled = compileSearchInput({ queryText, quickFilters, timeRange, pivots });
const scopedBody = applyTenantScope(compiled, activeTenantId); // existing guard pattern
return search(scopedBody);
```

### Pattern 2: Deterministic Pivot State Machine
**What:** Represent pivots as append-only history entries and derive next query from selected entity + existing timerange.
**When to use:** `user -> host -> ip -> process -> rule -> case` quick-actions.
**Example:**
```typescript
const next = applyPivot(currentState, {
  entityType: "host",
  entityValue: "host-42",
  keepTimeRange: true,
  replaceSearch: true,
});
```

### Pattern 3: Tier-Aware Query Routing
**What:** Determine target tier bucket from relative/absolute time range and route query to matching index alias/pattern.
**When to use:** SRCH-03 hot/warm/cold behavior.
**Example:**
```typescript
const route = resolveTierRoute(timeRange, {
  hotDays: 7,
  warmDays: 30,
  coldDays: 90,
});
return search({ index: route.indexPattern, body: scopedBody });
```

### Pattern 4: Personal Views as User-Tenant Scoped Records
**What:** Persist saved view payload and default flags under `(tenant_id, user_id)` ownership.
**When to use:** Save/load/default actions for search views.
**Example:**
```typescript
await savedViewStore.upsert({
  tenantId,
  userId,
  name,
  payload: { query, filters, columns, sort, density, relativeTimeRange },
  isDefault,
});
```

### Anti-Patterns to Avoid
- **Client-only tenant enforcement:** never trust client filter chips for tenant isolation.
- **Deep paging with large `from` values:** use PIT + `search_after` for investigation tables.
- **Implicit pivot mutation:** every pivot must be explicit in history for analyst explainability.
- **Role dashboard forks:** avoid separate hard-coded pages per role; use one shell + registry.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Deep-result pagination consistency | Custom cursor protocol over mutable sort | OpenSearch PIT + `search_after` | Native and designed for stable paging across refreshes. |
| Dashboard fan-out transport | Multiple sequential search calls per widget | OpenSearch `_msearch` | Reduces latency and request overhead. |
| Retention movement scheduler | Custom cron scripts for index movement | OpenSearch ISM policy transitions | Built-in policy engine with observable lifecycle states. |
| Arbitrary JSON parsing for saved view payloads | Unvalidated payload writes | Schema validation at route boundary | Prevents corrupt saved view blobs and migration failures. |

**Key insight:** The hard part of this phase is correctness under investigation flow (scope, history, time-range invariants), not UI rendering.

## Common Pitfalls

### Pitfall 1: Tenant Field Name Drift
**What goes wrong:** Queries are correctly scoped but hit the wrong field name and return empty/incorrect results.
**Why it happens:** Existing search scope injects `tenant_id` while normalized mapping currently defines `tenantId`.
**How to avoid:** Standardize one canonical tenant field across mappings, contracts, and query guard in Wave 0; add regression tests on live mapping fixtures.
**Warning signs:** Search returns zero data despite known ingested events for active tenant.

### Pitfall 2: KQL/Free Query Semantics Mismatch
**What goes wrong:** Analysts enter expected KQL-like expressions that parse unexpectedly.
**Why it happens:** Free-text parser semantics are ambiguous without an explicit compatibility profile.
**How to avoid:** Document accepted query grammar, validate parser behavior against fixtures, and provide deterministic parse errors.
**Warning signs:** Same query text yields different results between UI states or after releases.

### Pitfall 3: Tier Routing Creates Invisible Data Gaps
**What goes wrong:** Time-range query only hits one tier alias and misses retained events.
**Why it happens:** Routing logic does not span boundary windows or retention policy changed without route update.
**How to avoid:** Route by date boundaries, not by single selected tier label; add overlap tests at day 7/30/90 edges.
**Warning signs:** Counts drop sharply at retention boundaries.

### Pitfall 4: Persona/Role Vocabulary Drift
**What goes wrong:** Requirement personas (`analyst/lead/manager`) do not align with current built-in roles (`analyst/auditor/tenant_admin/platform_admin`).
**Why it happens:** Dashboard access design is planned before identity mapping is defined.
**How to avoid:** Define explicit persona->role mapping in plan Wave 0 and lock it in API contracts/tests.
**Warning signs:** Users with valid role get wrong or no dashboard widgets.

## Code Examples

Verified patterns from official/local sources:

### Forced tenant scope (existing project pattern)
```typescript
// Source: services/query-api/src/routes/search.ts
const scopedBody = applyTenantScope(request.body, activeTenant.tenant_id);
```

### Stable deep pagination with PIT + search_after (OpenSearch)
```json
{
  "pit": { "id": "PIT_ID", "keep_alive": "1m" },
  "sort": [{ "time": "desc" }, { "_shard_doc": "desc" }],
  "size": 200,
  "search_after": [1700000000000, 12345],
  "query": { "bool": { "filter": [{ "term": { "tenantId": "tenant-alpha" } }] } }
}
```

### Batched dashboard queries with `_msearch`
```http
POST _msearch
{"index":"normalized-events*"}
{"size":0,"query":{"bool":{"filter":[{"term":{"tenantId":"tenant-alpha"}}]}},"aggs":{"by_severity":{"terms":{"field":"severity_id"}}}}
```

### ISM lifecycle transition baseline for tier windows
```json
{
  "policy": {
    "default_state": "hot",
    "states": [
      { "name": "hot", "transitions": [{ "state_name": "warm", "conditions": { "min_index_age": "7d" } }] },
      { "name": "warm", "transitions": [{ "state_name": "cold", "conditions": { "min_index_age": "30d" } }] },
      { "name": "cold", "transitions": [{ "state_name": "delete", "conditions": { "min_index_age": "90d" } }] }
    ]
  }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Deep paging with `from/size` only | PIT + `search_after` for large result sets | Established in modern OpenSearch guidance | Prevents costly deep-page scans and unstable page boundaries. |
| One-query-per-widget dashboards | `_msearch` batching | OpenSearch multi-search support is standard | Better dashboard latency and lower API chatter. |
| Single retention bucket | ISM-managed lifecycle windows | ISM policy-driven lifecycle became standard in OpenSearch | Enables explicit hot/warm/cold behavior and predictable retention boundaries. |

**Deprecated/outdated for this phase:**
- Building retention-tier movement with ad-hoc cron jobs outside ISM.
- Treating persona dashboards as fully independent pages with duplicated query logic.

## Open Questions

1. **Canonical tenant field name decision**
   - What we know: current mappings use `tenantId`; query guard injects `tenant_id`.
   - What's unclear: which naming convention will be canonical for v1 search surfaces.
   - Recommendation: lock this before Phase 3 implementation tasks and add migration/alias plan.

2. **Persona-to-role mapping for SRCH-05**
   - What we know: requirement uses analyst/lead/manager personas; auth core exposes analyst/auditor/tenant_admin/platform_admin.
   - What's unclear: which runtime role(s) map to lead and manager persona dashboards.
   - Recommendation: define mapping table and authorization policy in first plan.

3. **KQL compatibility scope**
   - What we know: locked UX says KQL/free query.
   - What's unclear: full KQL parity vs bounded supported subset.
   - Recommendation: publish supported grammar list and parser compliance tests early.

## Sources

### Primary (HIGH confidence)
- OpenSearch Query DSL: https://docs.opensearch.org/latest/query-dsl/
- OpenSearch boolean query: https://docs.opensearch.org/latest/query-dsl/compound/bool/
- OpenSearch DQL (Dashboards query language): https://docs.opensearch.org/latest/dashboards/dql/
- OpenSearch paginate results (`from`/`size` and `search_after`): https://docs.opensearch.org/latest/search-plugins/searching-data/paginate/
- OpenSearch Point in Time API: https://docs.opensearch.org/latest/api-reference/search-apis/point-in-time-api/
- OpenSearch Multi-search API (`_msearch`): https://docs.opensearch.org/latest/api-reference/search-apis/multi-search/
- OpenSearch date histogram aggregation: https://docs.opensearch.org/latest/aggregations/bucket/date-histogram/
- OpenSearch ISM policies: https://docs.opensearch.org/latest/im-plugin/ism/policies/
- Existing project tenant search guard: services/query-api/src/routes/search.ts, services/query-api/src/search/query-scope.ts
- Existing project normalized mapping: infra/opensearch/normalized-events-template.json

### Secondary (MEDIUM confidence)
- OpenSearch security role permissions (for dashboard/API access modeling): https://docs.opensearch.org/latest/security/access-control/permissions/

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM-HIGH - aligns with existing repo stack and OpenSearch official APIs, but deployed version pin is not explicit in repo manifests.
- Architecture: MEDIUM-HIGH - strong fit to current tenant-safe query pattern; two key open design decisions remain (tenant field canonical name, persona mapping).
- Pitfalls: HIGH - directly derived from observed repo mismatches plus official query/lifecycle behavior.

**Research date:** 2026-02-26
**Valid until:** 2026-03-28 (re-verify OpenSearch docs/version before implementation starts)
