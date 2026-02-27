# Local Runtime Troubleshooting

## Canonical Commands

- Bootstrap: `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1`
- Reset/reseed: `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-reset.ps1`
- Frontend smoke: `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-smoke.ps1`
- Evidence gate: `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-evidence.ps1`

## Failure Classes

### `SMOKE_FAILURE[NETWORK_UNREACHABLE]`
- Meaning: web or API runtime cannot be reached.
- Action: run `dev-up.ps1`, then retry smoke.

### `SMOKE_FAILURE[UNEXPECTED_STATUS]`
- Meaning: required surface returned a disallowed status.
- Action: verify service health and path routing in the running stack.

### `SMOKE_FAILURE[SURFACE_MISSING]`
- Meaning: shell response body did not include expected HTML marker.
- Action: verify frontend runtime image/content and rerun bootstrap.

### `EVIDENCE BLOCKED`
- Meaning: one or more closure gates failed.
- Action: open `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-VERIFICATION.md` and resolve failed gate(s) before closure.

## Strict Closure Policy

Release closure is blocked unless all gates are green:
- stack-up gate
- smoke gate
- consistency gate (`ROADMAP`, `STATE`, `REQUIREMENTS`, `08-VERIFICATION`)
