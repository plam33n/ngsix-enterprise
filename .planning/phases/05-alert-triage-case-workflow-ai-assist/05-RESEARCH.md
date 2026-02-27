# Phase 5: Alert Triage, Case Workflow & AI Assist - Research

**Researched:** 2026-02-27
**Domain:** Alert triage queueing, deterministic case lifecycle/escalation, and evidence-grounded AI assist
**Confidence:** MEDIUM-HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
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

### Deferred Ideas (OUT OF SCOPE)
## Deferred Ideas

- Autonomous AI actions or one-click auto-remediation.
- Cross-tenant intelligence sharing for AI summarization/suggestions.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| CASE-01 | Analyst can view a prioritized alert queue with ownership and status. | Use tenant-scoped queue reads from correlation alerts with deterministic score function, explicit claim transition, fixed status enum, and cursor pagination (`search_after` + PIT) for stable triage views. |
| CASE-02 | Analyst can convert alerts into cases and maintain investigation timeline evidence. | Implement one-click alert->case command that snapshots current alert evidence into a case timeline event stream; store immutable evidence references and append-only timeline entries. |
| CASE-03 | Analyst can assign cases, add notes, and track status transitions. | Use case aggregate with constrained status transition graph, append-only note events, assignment ownership history, and optimistic concurrency token on case head. |
| CASE-04 | Team lead can escalate cases across support tiers. | Model escalation as required transition payload (`reason`, `targetSeverity`, `destination`) with policy guardrails and immutable escalation audit/timeline entries. |
| AI-01 | Analyst can generate AI-assisted incident summary grounded in case evidence. | Build AI summary request from case-scoped evidence snapshot only, enforce structured JSON output schema, require explicit uncertainty field, and persist versioned summary snapshot with evidence IDs. |
| AI-02 | Analyst can receive AI next-step suggestions linked to supporting events/artifacts. | Generate prioritized suggestion list via strict schema with per-item rationale + required evidence refs; mark outputs advisory-only; allow regenerate creating a new version. |
| AI-03 | Platform can show evidence references used by AI outputs. | Persist and return explicit evidence reference arrays (event IDs/artifact IDs + tenant-safe deep links) in every AI output version and diff versions by evidence set changes. |
</phase_requirements>

## Summary

Phase 5 should be planned as three bounded subdomains with strict contracts between them: (1) alert triage queue read/update flows, (2) case lifecycle timeline/event model, and (3) AI assist generation/persistence. The existing repo already favors deterministic route behavior, tenant-first enforcement, create-only writes for idempotency, and append-only audit/event history; Phase 5 should keep those same patterns rather than introducing mutable ad hoc workflow logic.

The highest planning risk is mixing mutable case state with immutable evidence history. Use a split model: a mutable case "head" (current owner/status/version) plus append-only timeline events (note added, status changed, escalation raised, evidence linked, AI snapshot generated). This keeps CASE-02/03/04 auditable and prevents timeline corruption while still allowing quick reads.

A second risk is unbounded AI output shape and citation drift. Plan AI assist as a deterministic pipeline over case-scoped evidence snapshot input, strict JSON schema output, and persisted versioned AI artifacts with required evidence references. This is required to satisfy AI-01/02/03 without violating tenant or explainability constraints.

**Primary recommendation:** Plan Phase 5 in this order: `(1) case domain schema + transition guards + timeline append model, (2) alert queue prioritization/claim/status APIs with stable pagination, (3) AI summary/suggestion generation with strict schema + evidence-cited versioned persistence, (4) analyst UI surfaces wired to those immutable contracts`.

## Standard Stack

### Core
| Library/Platform | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| TypeScript + Vitest service/test pattern | Repo standard (current) | Domain services, route contracts, regression coverage | Matches all completed phases and existing deterministic test style. |
| PostgreSQL | Current stable line (18 docs) | Case head state, assignment/escalation commands, append-only case timeline events | Strong transactional guarantees, row-level locks, and reliable constraint enforcement for workflow state changes. |
| OpenSearch | Cluster-pinned (existing stack) | Alert queue read model and evidence search pivots | Already stores alert/evidence context and supports PIT + `search_after` for stable queue traversal. |
| OpenAI Responses API | Current API (2026 docs) | Structured AI summary/suggestion generation | Supports schema-constrained output (`json_schema`, `strict`) needed for deterministic AI contracts. |

### Supporting
| Library/Feature | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| OpenSearch Point in Time + `search_after` | Current docs | Stable triage queue pagination without deep offset drift | Use for alert queue pages sorted by priority score + created time. |
| PostgreSQL `SELECT ... FOR UPDATE` and transaction isolation | Current docs | Serialize competing case transitions/claims | Use in write commands that modify case head/version and append timeline events. |
| PostgreSQL `ON CONFLICT` | Current docs | Idempotent alert->case conversion and dedupe-safe inserts | Use when retries can replay the same conversion command. |
| JSON-schema validation (`zod` or equivalent) | Current ecosystem | Validate AI output payloads before persistence | Use on all model responses before accepting summary/suggestions. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Postgres as authoritative case workflow store | OpenSearch-only case docs | OpenSearch-only is weaker for transactional status transitions and append consistency across head+timeline updates. |
| PIT + `search_after` queue pagination | `from` + `size` offsets | Offset paging is simpler but unstable under active updates and limited for deep pagination. |
| Structured AI output with strict schema | Free-form markdown/text responses | Free-form output increases parser fragility and weakens evidence-reference guarantees. |

**Installation (if needed during implementation):**
```bash
npm install openai zod
```

## Architecture Patterns

### Recommended Project Structure
```
services/
├── case-service/
│   ├── src/domain/case.ts                 # status graph, transition guards, escalation invariants
│   ├── src/store/case-store.ts            # case head persistence + OCC token
│   ├── src/store/case-timeline-store.ts   # append-only timeline events
│   ├── src/routes/cases.ts                # assign/status/note/escalate/convert endpoints
│   └── tests/*.spec.ts
├── query-api/
│   ├── src/routes/alert-queue.ts          # prioritized queue list + claim/status updates
│   └── src/routes/alerts.ts               # existing alert detail/evidence contracts
├── ai-assist-service/
│   ├── src/summary.ts                     # summary generation over case evidence snapshot
│   ├── src/suggestions.ts                 # next-step suggestions generation
│   ├── src/contracts.ts                   # strict output schema + validation
│   └── src/store/ai-output-store.ts       # versioned snapshots + evidence refs
infra/
├── postgres/migrations/                   # case + timeline + ai snapshot tables
└── opensearch/                            # queue query/read model updates if needed
```

### Pattern 1: Mutable Case Head + Append-Only Timeline
**What:** Keep current case state in one row/doc and write every investigation action as immutable timeline event.
**When to use:** CASE-02/03/04 operations (convert, assign, note, status, escalate, AI snapshot).
**Example:**
```typescript
await tx.begin();
const head = await caseStore.lockCase(caseId); // SELECT ... FOR UPDATE
const next = transitionCase(head, command);
await caseStore.updateHead(next, expectedVersion);
await timelineStore.append({ caseId, eventType: command.type, payload: command.payload, actor });
await tx.commit();
```

### Pattern 2: Deterministic Alert Queue Read Model
**What:** Compute/store queue priority score and read with tenant filter + stable sort.
**When to use:** CASE-01 queue endpoints and analyst triage dashboard.
**Example:**
```typescript
const query = {
  pit: { id: pitId, keep_alive: "1m" },
  size: 50,
  sort: [
    { triage_priority: "desc" },
    { created_at: "desc" },
    { alert_id: "asc" },
  ],
  search_after: cursor,
  query: {
    bool: { filter: [{ term: { tenant_id: tenantId } }, { terms: { status: statuses } }] },
  },
};
```

### Pattern 3: Escalation as a Required Transition Contract
**What:** Escalation is a status transition with mandatory typed payload and policy checks.
**When to use:** CASE-04 lead escalation command.
**Example:**
```typescript
assertEscalationPayload(input, ["reason", "targetSeverity", "destination"]);
assertActorCanEscalate(actor.role);
caseService.transition(caseId, {
  type: "escalate",
  reason: input.reason,
  targetSeverity: input.targetSeverity,
  destination: input.destination,
});
```

### Pattern 4: Evidence-Scoped AI Pipeline with Versioned Output
**What:** Freeze evidence snapshot for each generation request, run model with strict output schema, persist result + evidence refs as immutable version.
**When to use:** AI-01, AI-02, AI-03.
**Example:**
```typescript
const snapshot = await evidenceService.snapshotCaseEvidence(caseId, tenantId);
const response = await openai.responses.create({
  model: "gpt-5-mini",
  input: buildPrompt(snapshot),
  text: { format: { type: "json_schema", name: "case_summary", strict: true, schema } },
});
const parsed = validateSummary(response.output_text);
await aiOutputStore.appendVersion(caseId, { kind: "summary", parsed, evidenceRefs: snapshot.refs });
```

### Anti-Patterns to Avoid
- **Offset pagination for active queue:** causes missing/duplicate rows during concurrent updates.
- **Editing/deleting case notes in place:** breaks required append-only traceability.
- **Cross-case or cross-tenant evidence in AI context:** violates grounding and tenant boundary rules.
- **Free-form AI response parsing with regex:** brittle and non-deterministic for required fixed output structure.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Concurrent case transition serialization | In-process mutexes per app node | Postgres row locks + transaction isolation | Works correctly across multi-instance deployments and retries. |
| Deep queue pagination | Custom cursor math over offsets | OpenSearch PIT + `search_after` | Officially supported stable pagination path. |
| AI output parser | Ad hoc JSON/text cleaning logic | Responses API strict JSON schema + runtime validator | Stronger contract enforcement and safer persistence. |
| Evidence citation traceability | Implicit prompt text references only | Explicit persisted evidence reference arrays per AI version | Enables deterministic AI-03 rendering and diffing. |

**Key insight:** Phase 5 is primarily a workflow-integrity problem. Native transactional and search primitives are safer than custom coordination logic.

## Common Pitfalls

### Pitfall 1: Queue Pagination Drift Under Active Triage
**What goes wrong:** Analysts see duplicate/missing alerts while paging.
**Why it happens:** `from/size` offset paging over changing datasets.
**How to avoid:** Use PIT + `search_after` and deterministic tie-break sort.
**Warning signs:** Same alert appears on adjacent pages, or page counts fluctuate rapidly.

### Pitfall 2: Non-Atomic Case Head and Timeline Writes
**What goes wrong:** Case status changes without matching timeline event (or vice versa).
**Why it happens:** Separate writes outside one transaction.
**How to avoid:** Execute head update + timeline append in one DB transaction with row lock.
**Warning signs:** Audit/timeline replay cannot reconstruct current case head.

### Pitfall 3: Escalation Rules Enforced in UI Only
**What goes wrong:** API accepts invalid escalation payloads or unauthorized actors.
**Why it happens:** Missing backend invariant checks.
**How to avoid:** Validate mandatory fields and role/transition policy server-side before write.
**Warning signs:** Escalated cases missing reason/destination metadata.

### Pitfall 4: AI Outputs Without Hard Evidence Citation Contract
**What goes wrong:** Summary/suggestions look plausible but cannot be traced to case artifacts.
**Why it happens:** Prompt asks for references but schema does not require them.
**How to avoid:** Make evidence refs required schema fields and reject outputs missing refs.
**Warning signs:** UI renders suggestions with empty/invalid artifact links.

### Pitfall 5: Prompt Injection Via Untrusted Case Content
**What goes wrong:** Model follows malicious instructions embedded in evidence text.
**Why it happens:** Untrusted data mixed with instructions without guardrails.
**How to avoid:** Delimit trusted instructions from evidence content and enforce allowlisted output schema.
**Warning signs:** Output contains actions/instructions unrelated to case evidence.

## Code Examples

Verified patterns from official/local sources:

### OpenSearch stable deep pagination (`search_after`)
```json
{
  "size": 50,
  "query": { "match": { "title": "dark knight" } },
  "sort": [{ "_score": "desc" }, { "_id": "asc" }],
  "search_after": [1.0, "32636"]
}
```

### OpenSearch optimistic concurrency update (`if_seq_no`, `if_primary_term`)
```http
POST /testindex1/_update/1?if_seq_no=1&if_primary_term=1
{
  "doc": { "is_valid": true, "validated": "2025-01-01" }
}
```

### Postgres idempotent insert (`ON CONFLICT`)
```sql
INSERT INTO distributors (did, dname)
VALUES (5, 'Gizmo Transglobal'), (6, 'Associated Computing, Inc')
ON CONFLICT (did) DO UPDATE SET dname = EXCLUDED.dname;
```

### OpenAI strict JSON schema output
```json
{
  "model": "gpt-4.1",
  "input": "Summarize this case using provided evidence refs only",
  "text": {
    "format": {
      "type": "json_schema",
      "name": "case_summary",
      "strict": true,
      "schema": { "type": "object" }
    }
  }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Offset-based queue paging | PIT + `search_after` for mutable result sets | OpenSearch modern guidance/current docs | Reduces paging drift in active triage queues. |
| Mutable incident comments/state blobs | Command + append-only timeline events with transactional head update | Common modern SOC/case-management architecture | Improves auditability and reconstruction reliability. |
| Free-form LLM prose parsing | Schema-constrained structured outputs | Current OpenAI Responses API pattern | Deterministic AI contract validation and safer downstream rendering. |

**Deprecated/outdated for this phase:**
- Relying on UI-only enforcement for escalation and ownership semantics.
- Accepting AI responses that do not include machine-checkable evidence references.

## Open Questions

1. **Authoritative store split for cases and AI snapshots**
   - What we know: Repo uses Postgres for control-plane relational domains and OpenSearch for alert/search artifacts.
   - What's unclear: Whether AI output versions should live only in Postgres or dual-write to OpenSearch for search UX.
   - Recommendation: Choose Postgres as source of truth in Wave 0; optionally project to OpenSearch read index asynchronously.

2. **Priority score formula calibration**
   - What we know: score must combine severity, recency, dedupe count.
   - What's unclear: exact weighting and normalization bounds per tenant.
   - Recommendation: Start with explicit formula + fixtures and keep weights config-driven with deterministic tests.

3. **Assignment/claim race policy**
   - What we know: alerts start `unassigned` and require explicit claim.
   - What's unclear: behavior for simultaneous claims by two analysts.
   - Recommendation: enforce compare-and-set claim semantics and return deterministic conflict error payload.

4. **Evidence reference shape**
   - What we know: AI outputs must include evidence refs and be versioned.
   - What's unclear: minimal canonical ref fields (`event_id` only vs `event_id + artifact_type + deep_link`).
   - Recommendation: define canonical `EvidenceRef` contract in Wave 0 and use it across summary/suggestions/timeline.

## Sources

### Primary (HIGH confidence)
- OpenSearch `search_after`: https://docs.opensearch.org/latest/search-plugins/searching-data/paginate/
- OpenSearch point in time: https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/
- OpenSearch optimistic concurrency for updates (`if_seq_no`, `if_primary_term`): https://docs.opensearch.org/latest/api-reference/document-apis/update-document/
- OpenSearch mapping explosion guidance (`dynamic: strict`): https://docs.opensearch.org/latest/mappings/
- PostgreSQL explicit locking (`FOR UPDATE`): https://www.postgresql.org/docs/current/explicit-locking.html
- PostgreSQL transaction isolation: https://www.postgresql.org/docs/current/transaction-iso.html
- PostgreSQL `INSERT ... ON CONFLICT`: https://www.postgresql.org/docs/current/sql-insert.html
- OpenAI Responses API structured output (`json_schema`, `strict`): https://platform.openai.com/docs/api-reference/responses/create
- OpenAI model behavior controls (migration details): https://platform.openai.com/docs/guides/migrate-to-responses
- OpenAI prompt-injection guardrails: https://platform.openai.com/docs/guides/prompt-injection
- Existing repository patterns:
  - `services/query-api/src/routes/alerts.ts`
  - `services/correlator/src/output/alert-writer.ts`
  - `services/query-api/src/search/pivot-resolver.ts`
  - `services/tenant-control/src/routes/tenants.ts`
  - `services/audit-service/src/stores/opensearch-audit-event-store.ts`
  - `infra/postgres/migrations/0003_saved_search_views.sql`

### Secondary (MEDIUM confidence)
- None.

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM-HIGH - recommendations align with official platform docs and current repo architecture; exact package pinning is not yet present in repo manifests.
- Architecture: MEDIUM-HIGH - deterministic patterns are strongly supported by existing project conventions and data-store capabilities.
- Pitfalls: HIGH - directly tied to locked phase decisions and known failure modes in mutable queue/workflow + AI citation systems.

**Research date:** 2026-02-27
**Valid until:** 2026-03-29 (re-check OpenSearch and OpenAI docs before implementation kickoff)
