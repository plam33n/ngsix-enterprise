---
phase: 05-alert-triage-case-workflow-ai-assist
verified: 2026-02-27T09:45:00Z
status: gaps_found
score: 7/10 must-haves verified
gaps:
  - truth: "Analysts triage alerts end-to-end through runtime queue/case/AI routes (not only unit-tested handlers)."
    status: failed
    reason: "Phase 05 route handlers exist and tests pass, but handlers are not wired into runtime server entrypoints."
    artifacts:
      - path: "services/query-api/src/routes/alert-queue.ts"
        issue: "Exported handlers are referenced by tests but no runtime registration/import evidence was found."
      - path: "services/case-service/src/routes/alert-case-conversion.ts"
        issue: "Conversion handler is referenced by tests but no runtime registration/import evidence was found."
      - path: "services/case-service/src/routes/cases.ts"
        issue: "Case command handlers are referenced by tests but no runtime registration/import evidence was found."
      - path: "services/ai-assist-service/src/routes/case-ai-assist.ts"
        issue: "AI assist handler is referenced by tests but no runtime registration/import evidence was found."
    missing:
      - "Register Phase 05 handlers in service runtime composition/HTTP server layers and verify request-path integration."
  - truth: "Case workflow web module posts deterministic commands to case-service routes."
    status: failed
    reason: "Workflow module currently models local state/timeline behavior but has no route/API invocation wiring."
    artifacts:
      - path: "apps/web/src/features/cases/case-workflow.ts"
        issue: "No fetch/client call to case-service command endpoints was found."
    missing:
      - "Add API client wiring from case workflow actions (convert/assign/note/status/escalate) to case-service routes."
  - truth: "AI assist panel consumes ai-assist-service route outputs in runtime flow."
    status: failed
    reason: "Panel module provides state/view-model helpers and request builders but no request execution wiring."
    artifacts:
      - path: "apps/web/src/features/cases/ai-assist-panel.ts"
        issue: "No fetch/client call to ai-assist-service case AI route was found."
    missing:
      - "Wire generate/regenerate panel actions to ai-assist-service route and hydrate panel state from live responses."
---

# Phase 5: Alert Triage, Case Workflow & AI Assist Verification Report

**Phase Goal:** Analysts triage alerts end-to-end through case workflows with bounded AI acceleration.  
**Verified:** 2026-02-27T09:45:00Z  
**Status:** gaps_found  
**Re-verification:** No - initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Case workflow uses fixed statuses and rejects invalid transitions deterministically. | ✓ VERIFIED | `services/case-service/src/domain/case.ts`, `services/case-service/tests/case-domain.spec.ts` |
| 2 | Case head mutations and timeline appends are atomic and append-only. | ✓ VERIFIED | `services/case-service/src/store/case-store.ts`, `services/case-service/src/store/case-timeline-store.ts`, `services/case-service/tests/case-store.spec.ts`, migration append-only triggers |
| 3 | Queue is tenant-scoped, priority-ranked, filterable, and claim/status conflict-safe. | ✓ VERIFIED | `services/query-api/src/routes/alert-queue.ts`, `services/query-api/src/alerts/triage-priority.ts`, `services/query-api/tests/alert-queue-route.spec.ts` |
| 4 | Alert-to-case conversion snapshots evidence refs and enforces claimed-actor guard. | ✓ VERIFIED | `services/case-service/src/routes/alert-case-conversion.ts`, `services/case-service/tests/case-routes.spec.ts` |
| 5 | Case commands support assign/note/status/escalate with deterministic error mapping. | ✓ VERIFIED | `services/case-service/src/routes/cases.ts`, `services/case-service/tests/case-routes.spec.ts` |
| 6 | AI summary/suggestions are schema-validated, citation-required, and snapshot-bounded. | ✓ VERIFIED | `services/ai-assist-service/src/contracts.ts`, `summary.ts`, `suggestions.ts`, `case-ai-assist.spec.ts` |
| 7 | Regenerate creates immutable incrementing versions with evidence deltas. | ✓ VERIFIED | `services/ai-assist-service/src/store/ai-output-store.ts`, `services/ai-assist-service/tests/case-ai-assist.spec.ts` |
| 8 | Runtime end-to-end wiring exists for analyst queue/case/AI route flows. | ✗ FAILED | Route handlers are only observed as test imports; no runtime registration/import evidence found for phase route modules. |
| 9 | Web case workflow is wired to backend case routes. | ✗ FAILED | `apps/web/src/features/cases/case-workflow.ts` has local workflow functions but no route call wiring. |
| 10 | Web AI assist panel is wired to backend AI assist route. | ✗ FAILED | `apps/web/src/features/cases/ai-assist-panel.ts` provides state/view-model helpers and request builder only. |

**Score:** 7/10 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
| --- | --- | --- | --- |
| `infra/postgres/migrations/0004_case_workflow.sql` | case/timeline schema + escalation constraints | ✓ VERIFIED | Enums, constraints, append-only triggers present |
| `services/case-service/src/domain/case.ts` | transition graph + escalation validation | ✓ VERIFIED | Fixed statuses + deterministic domain errors |
| `services/case-service/src/store/case-timeline-store.ts` | append-only timeline contract | ✓ VERIFIED | append/list contract and ordered immutable event snapshots |
| `services/query-api/src/alerts/triage-priority.ts` | deterministic scoring | ✓ VERIFIED | stable weighted score + tie-break tuple |
| `services/query-api/src/routes/alert-queue.ts` | tenant-safe queue list/claim/status | ✓ VERIFIED | tenant resolution, filters, cursor, claim/status conflict handling |
| `services/case-service/src/routes/alert-case-conversion.ts` | one-click conversion + evidence snapshot | ✓ VERIFIED | conversion contract, claimed actor guard, evidence snapshot seed |
| `services/case-service/src/domain/evidence-ref.ts` | canonical evidence refs | ✓ VERIFIED | deterministic ref IDs + tenant-safe deep-link checks |
| `apps/web/src/features/cases/case-workflow.ts` | workflow UI actions | ⚠ ORPHANED | functional model present but no backend route invocation wiring |
| `services/ai-assist-service/src/contracts.ts` | strict AI schemas | ✓ VERIFIED | deterministic validation + citation/uncertainty constraints |
| `services/ai-assist-service/src/store/ai-output-store.ts` | versioned AI persistence + diffs | ✓ VERIFIED | version append + evidence delta metadata |
| `apps/web/src/features/cases/ai-assist-panel.ts` | AI panel behavior | ⚠ ORPHANED | panel state/view-model present but no backend route invocation wiring |

### Key Link Verification

| From | To | Via | Status | Details |
| --- | --- | --- | --- | --- |
| `services/case-service/src/store/case-store.ts` | `services/case-service/src/store/case-timeline-store.ts` | mutation + append | ✓ WIRED | `timelineStore.append(...)` in create/mutate flow |
| `services/case-service/src/domain/case.ts` | `services/case-service/src/store/case-store.ts` | transition/escalation guards | ✓ WIRED | `assertCaseTransition`, `validateEscalationPayload` used |
| `services/query-api/src/routes/alert-queue.ts` | `services/query-api/src/alerts/triage-priority.ts` | queue ranking | ✓ WIRED | `computeTriagePriority` used in queue list |
| `services/query-api/src/routes/alert-queue.ts` | `services/query-api/src/routes/alerts.ts` | shared status/tenant vocabulary | ✓ WIRED | imports `ALERT_STATUS_VALUES`, `isAlertStatus`, `AlertStatus` |
| `services/case-service/src/routes/alert-case-conversion.ts` | `services/query-api/src/routes/alert-queue.ts` | claim/linkage continuity | ⚠ PARTIAL | conversion validates owner claim and links alert->case via callback, but no direct runtime queue route integration evidence |
| `services/case-service/src/routes/cases.ts` | `services/case-service/src/domain/case.ts` | enforce invariants pre-persistence | ✓ WIRED | status assertion + domain/store error mapping present |
| `apps/web/src/features/cases/case-workflow.ts` | `services/case-service/src/routes/cases.ts` | UI commands -> routes | ✗ NOT_WIRED | no API/transport call evidence |
| `services/ai-assist-service/src/routes/case-ai-assist.ts` | `services/case-service/src/domain/evidence-ref.ts` | canonical evidence snapshot | ✓ WIRED | typed `EvidenceRef` snapshot path + bounded citation conversion |
| `services/ai-assist-service/src/summary.ts` | `services/ai-assist-service/src/contracts.ts` | strict validation | ✓ WIRED | `validateAiCaseSummary` + snapshot-bound citation assertion |
| `apps/web/src/features/cases/ai-assist-panel.ts` | `services/ai-assist-service/src/routes/case-ai-assist.ts` | panel consume/generate flow | ✗ NOT_WIRED | no API/transport call evidence |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| CASE-01 | 05-02 | prioritized queue with ownership/status | ✓ SATISFIED (contract-level) | queue list + claim/status handlers + tests |
| CASE-02 | 05-01, 05-03 | alert->case conversion + timeline evidence | ✓ SATISFIED (contract-level) | conversion route + evidence ref/timeline seed tests |
| CASE-03 | 05-01, 05-02, 05-03 | assign/notes/status transitions | ✓ SATISFIED (contract-level) | case store/route commands + tests |
| CASE-04 | 05-01, 05-03 | escalation across tiers | ✓ SATISFIED (contract-level) | escalation validation in domain/store/route + tests |
| AI-01 | 05-04 | grounded AI summary from case evidence | ✓ SATISFIED (contract-level) | summary schema + snapshot-bound citation checks |
| AI-02 | 05-04 | AI next-step suggestions with refs | ✓ SATISFIED (contract-level) | suggestions schema + citation checks |
| AI-03 | 05-04 | evidence refs shown with AI outputs | ✓ SATISFIED (contract-level) | output store + panel view-model evidence refs/diffs |

**Orphaned requirements:** None found (all phase 05 requirement IDs are declared in phase 05 plans).

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| --- | --- | --- | --- | --- |
| `services/query-api/src/routes/alert-queue.ts` | 181 | `return null` | ℹ INFO | cursor decode branch, not a stub |
| `services/query-api/src/routes/alerts.ts` | 243 | `return null` | ℹ INFO | ownership helper branch, not a stub |

### Human Verification Required

Not applicable for this report state. Blocking wiring gaps were found first.

### Gaps Summary

Phase 05 delivers strong deterministic domain, route-contract, and test coverage for queue, case workflow, and AI assist logic.  
However, the phase goal is explicitly end-to-end analyst triage. Current evidence shows critical runtime wiring gaps:

1. Phase 05 route handlers are not demonstrated as registered in runtime server composition.
2. Web case workflow and AI assist modules are helper/state layers without backend route invocation wiring.

Until those links are implemented and verified, the phase cannot be considered goal-complete.

---

_Verified: 2026-02-27T09:45:00Z_  
_Verifier: Claude (gsd-verifier)_
