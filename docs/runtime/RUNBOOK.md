# Runtime E2E Runbook (Phase 9)

## Canonical Command

```powershell
powershell -ExecutionPolicy Bypass -File infra/scripts/runtime-e2e.ps1 -ValidateOnly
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
