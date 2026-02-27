# Phase 8: Local Runtime Bootstrap & Release Hygiene - Research

**Researched:** 2026-02-27
**Domain:** Deterministic local runtime bootstrap, smoke validation, and release-doc closure gates
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
### Local Stack Bootstrap
- Official orchestration path is `docker compose` as the primary and single authoritative runtime substrate.
- Minimum mandatory stack includes: OpenSearch, Postgres, Kafka, Redis, API services, and web frontend runtime.
- Startup UX must be a stable wrapper command (`make up` or `scripts/dev-up`) rather than ad-hoc multi-command invocation.
- "Stack up" definition is strict: all service healthchecks passing plus aggregated smoke endpoint verification.

### Frontend Runtime Minimum Validation
- Frontend minimum surface for sign-off is fixed: shell, tenant switcher, search, alert detail, and case panel.
- Frontend success requires an actually navigable end-to-end flow against seeded live services.
- Validation mode is hybrid: semiautomated smoke script plus short explicit manual checklist.
- Critical views must enforce explicit `loading/empty/error` states; placeholders are not acceptable for sign-off.

### Seed and Reset Strategy
- Seed model is fixed to versioned deterministic fixtures.
- Seed coverage must include: tenants, ingest normal + DLQ, alerts, cases, AI outputs, and audit evidence.
- Reset policy is fixed to one deterministic full-reset script between runs.
- Every run must stamp dataset version metadata for traceability/reproducibility.

### Release Hygiene and Closure Gates
- Phase 8 close gate is combined: stack-up + E2E smoke + planning/doc consistency all green.
- Required release artifacts: bootstrap runbook, troubleshooting guide, release checklist, and run evidence output.
- Consistency gate is strict across ROADMAP, STATE, REQUIREMENTS, and VERIFICATION (no contradictions allowed).
- Gate failure policy is strict: block closure and auto-create structured gap input.

### Claude's Discretion
- Exact wrapper command naming (`make up` vs script alias) as long as one canonical path is documented and enforced.
- Detailed formatting/layout of runbook/checklist documents.
- Specific smoke-script implementation style, provided it covers locked critical flow checks.

### Deferred Ideas (OUT OF SCOPE)
- Multi-cluster bootstrap and distributed topology orchestration are deferred beyond this phase.
- Full browser-E2E automation suite remains deferred; this phase focuses on bootstrap + smoke + manual sign-off readiness.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| OPS-03 | Platform can retain and export audit-relevant records aligned to ISO 27001 controls. | Local runtime must bootstrap OpenSearch + audit service paths, seed deterministic evidence fixtures, and include smoke checks that prove audit/evidence export routes are reachable and consistent with retention artifacts from Phase 6. |
</phase_requirements>

## Summary

Phase 8 should be planned as operational hardening, not feature expansion. The implementation center is one canonical local runtime path (`docker compose` + one wrapper command) that can be started from clean state, seeded deterministically, smoke-checked end-to-end, and reset repeatedly with reproducible run metadata.

Because Phase 7 was blocked by non-runnable environment bootstrap, this phase must produce an executable bootstrap contract: dependency startup ordering with explicit healthchecks, one-shot init/seed tasks, strict smoke gate aggregation, and evidence artifacts (dataset version, timestamp, health snapshot, smoke result). Planning should avoid optional paths and define one mandatory path only.

**Primary recommendation:** Plan Phase 8 as two plans: `08-01` runtime bootstrap contract (compose + wrapper + seed/reset + health/smoke) and `08-02` release hygiene closure (runbook/troubleshooting/checklist/evidence + cross-doc consistency gate + structured gap output).

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Docker Compose v2 (`docker compose`) | Current Docker Desktop/Engine v2 plugin | Single authoritative orchestration path for local stack | Officially supports dependency order, health-gated `depends_on` conditions, profiles, and reproducible config rendering for local environments. |
| OpenSearch Docker image (`opensearchproject/opensearch`) | 2.x (pin exact image tag in plan) | Search, alert, and audit evidence backing store | Current docs provide single-node bootstrap guidance and explicit security/dev-mode behavior needed for deterministic local startup. |
| Deterministic PowerShell wrappers (`scripts/dev-up.ps1`, `scripts/dev-reset.ps1`, `scripts/dev-smoke.ps1`) | Repo-local scripts | Stable one-command UX, Windows-first reproducibility, and run evidence stamping | Matches existing phase scripting style and avoids ad-hoc operator command drift. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `.env` + Compose interpolation | Compose v2 | Single source of local runtime config defaults with explicit overrides | Use for host ports, image tags, fixture version, and run metadata labels. |
| Compose `profiles` | Compose v2 | Optional tooling services without changing canonical core path | Use only for non-core extras (e.g., optional dashboards/dev tools). Core stack should remain profile-free. |
| `docker compose config` | Compose v2 | Rendered config validation before startup | Use in preflight to fail fast on bad interpolation or missing variables. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Docker Compose as sole local runtime substrate | Helm/Kubernetes local clusters (kind/minikube) | More production-like orchestration, but violates locked single-path requirement and increases bootstrap complexity/time. |
| PowerShell wrapper command | Makefile-only path | Works cross-platform in many repos, but this workspace is Windows-first and already script-oriented in prior phase outputs. |
| Scripted semiautomated smoke + manual checklist | Full browser E2E suite | Better automation coverage, but explicitly deferred and would expand phase scope. |

**Installation:**
```bash
docker compose version
```

## Architecture Patterns

### Recommended Project Structure
```
infra/
  compose/
    compose.yaml                # canonical stack definition
    .env.example                # required variables and defaults
  scripts/
    dev-up.ps1                  # one-command bootstrap wrapper
    dev-reset.ps1               # deterministic full reset + reseed
    dev-smoke.ps1               # aggregated smoke checks
    dev-evidence.ps1            # writes run metadata/artifacts
  fixtures/
    phase8-v1/
      seed-manifest.json        # deterministic dataset contract
      *.jsonl                   # normalized events / alerts / audit fixtures

.planning/phases/08-local-runtime-bootstrap-release-hygiene/
  08-RUNBOOK.md
  08-TROUBLESHOOTING.md
  08-RELEASE-CHECKLIST.md
  08-RUN-EVIDENCE.md
```

### Pattern 1: Health-Gated Dependency Startup
**What:** Define healthchecks for each dependency and gate service startup via `depends_on.condition: service_healthy`.
**When to use:** All API and web services that require OpenSearch/Postgres/Kafka/Redis readiness.
**Example:**
```yaml
# Source: https://docs.docker.com/compose/how-tos/startup-order/
services:
  query-api:
    depends_on:
      opensearch:
        condition: service_healthy
      postgres:
        condition: service_healthy
```

### Pattern 2: One-Shot Init/Seed Jobs as First-Class Services
**What:** Model schema/template/fixture setup as explicit one-shot tasks and gate dependents with `service_completed_successfully`.
**When to use:** OpenSearch template install, Postgres migration/seed, and fixture version stamping.

### Pattern 3: Aggregate Smoke Gate
**What:** A single smoke wrapper executes service liveness + critical API flows + frontend route checks and exits non-zero on first failure class.
**When to use:** End of `dev-up` and as release checklist gate.

### Anti-Patterns to Avoid
- **No healthchecks with naive startup order:** Containers may be running but not ready; this caused prior non-runnable stack outcomes.
- **Multiple bootstrap command paths:** Creates ambiguous operator behavior and unverifiable documentation.
- **Unversioned seeds:** Makes reruns non-comparable and weakens OPS-03 audit traceability evidence.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Service dependency readiness orchestration | Custom polling orchestrator from scratch | Compose healthchecks + conditional `depends_on` | Native Compose semantics cover startup dependency and reduce fragile bespoke logic. |
| Runtime environment matrix management | Hard-coded command variants in docs/scripts | `.env` interpolation + `docker compose config` preflight | Keeps one source of truth and catches config drift before runtime. |
| Ad-hoc audit evidence snapshots | Manual copy/paste run notes | Structured run-evidence artifact with timestamp + fixture version + smoke result | Needed for deterministic reruns and OPS-03-adjacent release closure evidence. |

**Key insight:** Determinism is a product requirement in this phase; bootstrap simplicity and artifact consistency are more important than adding new runtime features.

## Common Pitfalls

### Pitfall 1: "Running" containers mistaken for ready services
**What goes wrong:** Stack appears up, but API/web fail due to unready dependencies.
**Why it happens:** Compose starts dependency order but does not imply readiness without healthchecks.
**How to avoid:** Require healthchecks for all core dependencies and conditional startup on `service_healthy`.
**Warning signs:** Immediate connection errors after `docker compose up`, transient failures that disappear on retries.

### Pitfall 2: OpenSearch local bootstrap drift across versions
**What goes wrong:** Local cluster fails or behaves differently due to missing required password/config for current OpenSearch image.
**Why it happens:** OpenSearch Docker setup requirements changed across versions.
**How to avoid:** Pin exact OpenSearch image tag and codify required env vars in compose with documented defaults.
**Warning signs:** OpenSearch container exits during startup or repeatedly restarts.

### Pitfall 3: Documentation says stack is runnable but gate evidence is missing
**What goes wrong:** Milestone closure blocked because runbook/checklist are not backed by concrete run artifacts.
**Why it happens:** Docs updated without strict execution evidence contract.
**How to avoid:** Make checklist completion contingent on generated run-evidence file and smoke run ID.
**Warning signs:** Checklists marked complete with no timestamped artifact references.

## Code Examples

Verified patterns from official sources:

### Compose health-gated startup
```yaml
# Source: https://docs.docker.com/compose/how-tos/startup-order/
services:
  web:
    depends_on:
      db:
        condition: service_healthy
```

### Compose variable interpolation with `.env`
```yaml
# Source: https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/
services:
  opensearch:
    image: opensearchproject/opensearch:${OPENSEARCH_TAG}
```

### OpenSearch single-node local bootstrap baseline
```bash
# Source: https://docs.opensearch.org/latest/install-and-configure/install-opensearch/docker/
docker run -d -p 9200:9200 -p 9600:9600 \
  -e "discovery.type=single-node" \
  -e "OPENSEARCH_INITIAL_ADMIN_PASSWORD=<custom-admin-password>" \
  opensearchproject/opensearch:latest
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Local stack startup documented as loose command sets | Single canonical `docker compose` path with strict health/smoke gates | Current Docker Compose v2 operational guidance | Improves determinism and operator reproducibility for sign-off runs. |
| Implicit OpenSearch dev startup assumptions | Explicit OpenSearch Docker bootstrap requirements per version (including admin password requirement in newer versions) | OpenSearch 2.12+ docs | Requires pinned image + explicit env config in bootstrap artifacts. |

**Deprecated/outdated:**
- Treating local runtime proof as optional narrative output. In this phase it is a hard closure gate artifact.

## Open Questions

1. **What are the authoritative runtime entrypoints for all API services and web in this repo?**
- What we know: Service modules and tests exist, but no compose/dockerfile/runtime command surface is currently present in repository root.
- What's unclear: Exact process commands, ports, and dependency maps for every service in a real booted topology.
- Recommendation: Make runtime command inventory the first task in `08-01` and fail planning if not resolved.

2. **How should Kafka be provisioned in local mode (single broker KRaft image + topic init flow) while preserving deterministic reset?**
- What we know: Kafka is a locked mandatory dependency.
- What's unclear: Existing topic contracts and whether explicit topic creation scripts are required pre-smoke.
- Recommendation: Add a one-shot topic-init step in compose or wrapper scripts with idempotent create semantics.

3. **Which exact cross-document consistency rules should be enforced automatically?**
- What we know: ROADMAP/STATE/REQUIREMENTS/VERIFICATION consistency is a strict close gate.
- What's unclear: Whether consistency means IDs only, status only, or full semantic parity checks.
- Recommendation: Define a minimal deterministic lint contract (phase status, requirement mappings, blocker disposition, artifact links) in `08-02`.

## Sources

### Primary (HIGH confidence)
- `C:/Users/pvasi/Desktop/ngsix-stack/.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-CONTEXT.md` - Locked decisions, gate criteria, mandatory artifacts, and deferrals.
- `C:/Users/pvasi/Desktop/ngsix-stack/.planning/REQUIREMENTS.md` - OPS-03 requirement definition and traceability context.
- `C:/Users/pvasi/Desktop/ngsix-stack/.planning/STATE.md` - Phase 7 bootstrap blocker and current project continuity state.
- `https://docs.docker.com/compose/how-tos/startup-order/` - `depends_on` conditions and readiness model for Compose.
- `https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/` - `.env` interpolation and config render discipline.
- `https://docs.docker.com/compose/how-tos/profiles/` - profile semantics for optional non-core services.
- `https://docs.opensearch.org/latest/install-and-configure/install-opensearch/docker/` - current Docker bootstrap guidance and version-sensitive startup requirements.

### Secondary (MEDIUM confidence)
- `https://docs.opensearch.org/latest/security/configuration/disable-enable-security/` - security plugin behavior relevant to local dev-mode choices.
- `https://docs.confluent.io/platform/current/installation/docker/config-reference.html` - Kafka Docker image configuration reference for local containerized Kafka setup.

### Tertiary (LOW confidence)
- None.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - locked by phase context and validated against current official Docker/OpenSearch docs.
- Architecture: HIGH - directly aligned to deterministic bootstrap constraints and known Phase 7 blocker root cause.
- Pitfalls: MEDIUM - two pitfalls are source-verified; repo-specific runtime command/port gaps remain unresolved until implementation inventory.

**Research date:** 2026-02-27
**Valid until:** 2026-03-29
