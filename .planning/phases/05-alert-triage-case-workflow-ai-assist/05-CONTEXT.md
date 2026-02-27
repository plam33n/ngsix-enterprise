# Phase 5: Alert Triage, Case Workflow & AI Assist - Context

**Gathered:** 2026-02-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 5 delivers prioritized tenant-safe alert triage, case lifecycle with escalation and evidence retention, and bounded AI assist for summaries and next-step suggestions grounded on case evidence.

</domain>

<decisions>
## Implementation Decisions

### Alert Queue and Ownership
- Queue priority uses combined score of severity, recency, and dedupe count.
- Alerts are `unassigned` by default and require explicit analyst `claim`.
- Alert statuses in v1 are fixed: `new`, `in_progress`, `escalated`, `resolved`, `false_positive`.
- Queue visibility is tenant-scoped with filters for owner, status, and severity.

### Case Workflow and Escalation
- Case creation is one-click from alert, inheriting initial evidence and timeline context.
- Case statuses in v1 are fixed: `open`, `investigating`, `waiting_external`, `escalated`, `closed`.
- Escalation requires mandatory fields: reason, target severity, and destination owner/tier.
- Case notes are append-only; linked evidence is retained with version-aware traceability.

### AI Summary Boundaries
- AI summary may only use artifacts/evidence from the current case.
- Summary output format is structured and fixed: `what happened`, `impact`, `confidence`, `evidence refs`.
- AI must expose uncertainty explicitly, including `insufficient evidence` when applicable.
- AI summaries are persisted as versioned snapshots with exact evidence references used.

### AI Next-Step Suggestions
- Suggestions are prioritized actionable items with brief rationale.
- Each suggestion must cite concrete supporting events/artifacts.
- AI suggestions are advisory only; no automatic execution actions in v1.
- Suggestions can be regenerated on-demand after new evidence, with versioned diff visibility.

### Claude's Discretion
- Exact scoring weights for queue prioritization formula.
- Exact UX component design for timeline cards, note threads, and suggestion cards.
- Internal prompt orchestration and guardrail implementation details for grounded AI.

</decisions>

<specifics>
## Specific Ideas

- Keep workflows deterministic and auditable: fixed statuses, required escalation metadata, append-only note trail.
- AI outputs must be evidence-first and traceable, never opaque/freeform recommendations.

</specifics>

<deferred>
## Deferred Ideas

- Autonomous AI actions or one-click auto-remediation.
- Cross-tenant intelligence sharing for AI summarization/suggestions.

</deferred>

---

*Phase: 05-alert-triage-case-workflow-ai-assist*
*Context gathered: 2026-02-27*
