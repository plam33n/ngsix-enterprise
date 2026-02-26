# Phase 3: Search & Investigation Experience - Context

**Gathered:** 2026-02-26
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 3 delivers tenant-safe search and investigation workflows over normalized events, including pivot navigation, retention-tier querying behavior, personalized saved views, and role-based dashboards (analyst/lead/manager).

</domain>

<decisions>
## Implementation Decisions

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

</decisions>

<specifics>
## Specific Ideas

- Preserve investigation context aggressively: side panels and persistent filter chips are preferred over navigation resets.
- Keep defaults optimized for high-volume analyst workflows (compact density, quick pivots, role-oriented widgets).

</specifics>

<deferred>
## Deferred Ideas

- Sharing saved views across users/teams (future phase).

</deferred>

---

*Phase: 03-search-investigation-experience*
*Context gathered: 2026-02-26*
