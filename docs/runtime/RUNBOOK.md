# Runtime E2E Runbook (Phase 9 + Phase 10)

## Canonical Command

```powershell
powershell -ExecutionPolicy Bypass -File infra/scripts/runtime-e2e.ps1 -ValidateOnly
```

## Search Productization Verification (Phase 10)

Phase 10 adds productized search contracts on top of phase-9 runtime hardening.
Run:

```powershell
npm exec --yes --package vitest -- vitest run services/query-api/tests/search-runtime-path.spec.ts services/query-api/tests/search-contract.spec.ts services/query-api/tests/search-tenant-guards.spec.ts
npm exec --yes --package vitest -- vitest run tests/web/search/web-search-ui.spec.ts tests/web/search/web-search-pagination.spec.ts tests/web/search/web-search-state-and-errors.spec.ts
npm exec --yes --package vitest -- vitest run tests/integration/search/search-fixtures-deterministic.spec.ts tests/integration/search/search-integration-contract.spec.ts tests/e2e/search/search-e2e-deterministic.spec.ts
```

## What It Verifies

- Deterministic stage chain exists for `ingest -> normalize -> search -> alert -> case`.
- Artifact bundle is emitted per run under `infra/fixtures/phase9-v1/runs/<run-id>/`.
- Manifest includes run IDs, timestamps, correlation ID, and entity IDs.

## Artifact Schema

`manifest.json` fields:
- `runId`
- `seedVersion`
- `generatedAtUtc`
- `correlationId`
- `entityIds.alertId`
- `entityIds.caseId`
- `stages[]` with deterministic stage order and status

`stages.log` fields:
- one line per stage
- `stage` + `status`

## Acceptance Evidence

A successful run prints JSON with:
- `result = pass`
- `artifactDir`
- `manifest`
- `log`
