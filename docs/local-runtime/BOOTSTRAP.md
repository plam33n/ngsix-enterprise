# Local Runtime Bootstrap

Use exactly one command path to bootstrap the local Phase 8 runtime.

## Runtime Mode (After Phase 10)

Current local runtime uses productized frontend/backend paths:
- `web-runtime` container (`http://localhost:3000`) builds from `apps/web` (React/Vite app).
- `api-runtime` serves runtime API routes used by web app under `/api/*`.
- Productized Search E2E logic is validated through deterministic suites and fixtures in Phase 10.

This means:
- `dev-up.ps1` + `dev-smoke.ps1` validate stack readiness and route reachability.
- Product search behavior is validated by Phase 10 suites and deterministic fixtures.

## Canonical Bootstrap Command

```powershell
powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1
```

This command:
- runs docker compose preflight validation (`docker compose config`),
- starts the canonical stack from `infra/compose/compose.yaml`,
- waits until every required service reports `healthy`,
- exits non-zero if any service remains unhealthy.

If you run docker compose manually, use the same project name to avoid duplicate stacks:

```powershell
docker compose --project-name ngsix --env-file infra/compose/.env.example -f infra/compose/compose.yaml up -d --build
```

For stack-baseline reconciliation details and approved local deltas, see:
- `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-STACK-ALIGNMENT.md`

## What "Stack Up" Means

`stack up` is true only when all required services are healthy:
- `opensearch`
- `postgres`
- `kafka` (KRaft mode)
- `redis`
- `api-runtime`
- `web-runtime`

Optional baseline component profile:
- `flink-jobmanager`
- `flink-taskmanager`

Run with:

```powershell
docker compose -f infra/compose/compose.yaml --profile flink up -d
```

## Validate Contract (No Startup)

```powershell
powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1 -ValidateOnly
```

## Phase 10 Search Productization Checks

Run these to validate productized search contracts introduced in Phase 10:

```powershell
npm exec --yes --package vitest -- vitest run services/query-api/tests/search-runtime-path.spec.ts services/query-api/tests/search-contract.spec.ts services/query-api/tests/search-tenant-guards.spec.ts
npm exec --yes --package vitest -- vitest run tests/web/search/web-search-ui.spec.ts tests/web/search/web-search-pagination.spec.ts tests/web/search/web-search-state-and-errors.spec.ts
npm exec --yes --package vitest -- vitest run tests/integration/search/search-fixtures-deterministic.spec.ts tests/integration/search/search-integration-contract.spec.ts tests/e2e/search/search-e2e-deterministic.spec.ts
```

## Deterministic Reset and Reseed

```powershell
powershell -ExecutionPolicy Bypass -File infra/scripts/dev-reset.ps1
```

Validation-only reset contract check:

```powershell
powershell -ExecutionPolicy Bypass -File infra/scripts/dev-reset.ps1 -ValidateOnly
```

Reset output metadata is stamped to:
- `infra/fixtures/phase8-v1/runs/latest-run.json`
- `infra/fixtures/phase8-v1/runs/run-<timestamp>.json`

Fixture version contract source:
- `infra/fixtures/phase8-v1/seed-manifest.json`
