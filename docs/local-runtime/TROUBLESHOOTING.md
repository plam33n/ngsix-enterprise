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

### `Bind for 0.0.0.0:<port> failed: port is already allocated`
- Meaning: duplicate compose projects are running concurrently (for example `ngsix` and `ngsix-local`).
- Action: stop duplicate stacks and use a single project identity:
  - `docker compose --project-name ngsix --env-file infra/compose/.env.example -f infra/compose/compose.yaml down`
  - `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1`

### `SMOKE_FAILURE[UNEXPECTED_STATUS]`
- Meaning: required surface returned a disallowed status.
- Action: verify service health and path routing in the running stack.

### `SMOKE_FAILURE[SURFACE_MISSING]`
- Meaning: shell response body did not include expected HTML marker.
- Action: verify frontend runtime image/content and rerun bootstrap.

### `SEARCH_BACKEND_UNAVAILABLE` / `SEARCH_TIMEOUT`
- Meaning: Search API cannot reach OpenSearch or timed out.
- Action: verify `opensearch` health, index availability, and query-api runtime logs; rerun search suites.

### `SEARCH_QUERY_INVALID`
- Meaning: KQL/Lucene parsing failed for submitted query.
- Action: fix query syntax and confirm API error envelope includes deterministic parse details.

### `TENANT_ACCESS_DENIED`
- Meaning: request tenant is not authorized for current membership context.
- Action: verify active tenant context and membership payload used by request path.

### `EVIDENCE BLOCKED`
- Meaning: one or more closure gates failed.
- Action: open `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-VERIFICATION.md` and resolve failed gate(s) before closure.

## Strict Closure Policy

Release closure is blocked unless all gates are green:
- stack-up gate
- smoke gate
- consistency gate (`ROADMAP`, `STATE`, `REQUIREMENTS`, `08-VERIFICATION`)
- search productization gate (`10-VERIFICATION` + deterministic search suites)
