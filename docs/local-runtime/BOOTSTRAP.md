# Local Runtime Bootstrap

Use exactly one command path to bootstrap the local Phase 8 runtime.

## Canonical Bootstrap Command

```powershell
powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1
```

This command:
- runs docker compose preflight validation (`docker compose config`),
- starts the canonical stack from `infra/compose/compose.yaml`,
- waits until every required service reports `healthy`,
- exits non-zero if any service remains unhealthy.

## What "Stack Up" Means

`stack up` is true only when all required services are healthy:
- `opensearch`
- `postgres`
- `zookeeper`
- `kafka`
- `redis`
- `api-runtime`
- `web-runtime`

## Validate Contract (No Startup)

```powershell
powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1 -ValidateOnly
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