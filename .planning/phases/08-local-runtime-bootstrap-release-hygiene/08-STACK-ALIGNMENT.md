# Phase 08 Stack Alignment Matrix

Updated: 2026-02-27

## Decision Posture

Phase 8 uses a bounded local-runtime delta from `.planning/research/STACK.md` to preserve deterministic bootstrap on developer laptops while keeping baseline intent explicit.

No silent drift is allowed:
- every mismatch is tracked below,
- each mismatch is either aligned now or marked as an approved local delta,
- verification impact is linked in `08-VERIFICATION.md`.

## Baseline vs Runtime Matrix

| Service | STACK baseline | Local runtime now | Decision | Rationale | Verification impact |
| --- | --- | --- | --- | --- | --- |
| OpenSearch | 3.5.0 | `opensearchproject/opensearch:2.14.0` | Approved delta | Keeps current local fixtures stable for phase-8 smoke path while prod target remains 3.5.0. | Marked as bounded version delta; not a blocker for bootstrap/smoke contract. |
| Kafka topology | Kafka 4.1.1 KRaft | `cp-kafka:7.6.1` + ZooKeeper | Approved delta | Existing bootstrap scripts and health gates are tied to current compose topology; migration to KRaft is deferred to dedicated infra phase. | Explicitly tracked as local-only topology delta. |
| Redis | 8.6.1 | `redis:7-alpine` | Approved delta | Local cache behavior required by phase smoke is version-agnostic; keep stable image for deterministic runs. | Version delta documented; no truth depending on Redis 8-only features in this phase. |
| Flink | 2.1.1 | Optional profile (`flink:2.1.1`) | Aligned in local optional scope | Added compose `flink` profile to represent baseline component without forcing default bootstrap overhead. | Baseline presence now explicit and runnable via opt-in profile. |
| PostgreSQL | 18.3 | `postgres:16-alpine` | Approved delta | Seed/reset scripts and fixture contract currently validated on Postgres 16. | Delta documented as non-blocking for phase-8 goal. |

## Canonical Local Contract

- Default command path remains `infra/scripts/dev-up.ps1`.
- Default profile validates core runtime (`opensearch`, `postgres`, `zookeeper`, `kafka`, `redis`, `api-runtime`, `web-runtime`).
- Flink baseline component is available through optional compose profile:
  - `docker compose -f infra/compose/compose.yaml --profile flink up -d`

## Approved Delta Guardrails

1. Do not claim baseline parity without this matrix.
2. Keep delta scope local-runtime only; production recommendations stay in `STACK.md`.
3. Any new stack drift must update this document and `08-VERIFICATION.md` in the same change set.
