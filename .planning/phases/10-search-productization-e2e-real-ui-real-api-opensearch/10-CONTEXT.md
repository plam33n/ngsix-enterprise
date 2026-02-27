# Phase 10: Search Productization E2E (real UI + real API + OpenSearch) - Context

**Gathered:** 2026-02-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Productize search end-to-end for real runtime usage:
- real web search UI,
- real query API against OpenSearch indexes,
- strict tenant-safe behavior and deterministic error contracts,
- deterministic acceptance checks for correctness and pagination.

</domain>

<decisions>
## Implementation Decisions

### Search UI Design
- Search experience uses KQL/Lucene search bar plus guided filters.
- Mandatory default columns: `@timestamp`, `tenant_id`, `event.id`, `event.category`, `host.name`, `user.name`, `source.ip`, `rule.id` (when applicable).
- UI must allow adding extra columns from a button-driven picker.
- UI must allow changing column order.
- Row primary action opens right-side detail panel (no forced navigation).
- Empty state must show clear message, troubleshooting suggestions, and reset-filters action.

### Filters and Pagination Behavior
- Query execution is explicit via Search button or Enter.
- Pagination uses `from/size` with page sizes `25/50/100`.
- Any filter/query/sort change resets to page 1.
- Search state is persisted per tenant+user (query, filters, columns, page) and restored.
- Non-overlap between page N and N+1 by `event.id` is mandatory and test-enforced.

### Deterministic Errors (UI/API)
- OpenSearch unavailable => `SEARCH_BACKEND_UNAVAILABLE` (`503`) with deterministic UI error rendering.
- Invalid KQL/Lucene query => `SEARCH_QUERY_INVALID` (`400`) with parse detail and error position.
- Tenant/authz denial => `TENANT_ACCESS_DENIED` (`403`) with hard block of results rendering.
- Search timeout => `SEARCH_TIMEOUT` (`504`) with explicit retry action in UI.

### Search Response Contract
- Response envelope is fixed: `{ ok, trace_id, tenant_id, page:{from,size,total}, sort, items[] }`.
- `items[]` field types are strict (no mixed typing, explicit null when not applicable).
- Default backend ordering is mandatory: `@timestamp desc`, tie-break `event.id asc`.
- Contract must include `schema_version` and backward-compatibility tests.

### Claude's Discretion
- Exact filter widgets (layout and grouping) as long as decisions above are preserved.
- Exact response key ordering and naming beyond required envelope/fields.
- Internal query compiler implementation details for KQL/Lucene translation.
- Additional non-blocking diagnostics/telemetry fields in search responses.

</decisions>

<specifics>
## Specific Ideas

- Keep interaction deterministic first; prioritize predictable behavior over auto-search UX.
- Make field-contract and pagination checks first-class acceptance gates, not optional tests.
- Ensure error codes/messages remain stable and mapped one-to-one between API and UI.

</specifics>

<deferred>
## Deferred Ideas

- Cursor-based pagination (`search_after`) as mandatory path.
- Advanced visualizations and dashboard composition changes.
- Search query autosuggest/ranking tuning.

</deferred>

---

*Phase: 10-search-productization-e2e-real-ui-real-api-opensearch*
*Context gathered: 2026-02-27*
