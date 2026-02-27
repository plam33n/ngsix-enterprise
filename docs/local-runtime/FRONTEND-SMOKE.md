# Frontend Runtime Smoke Checklist

Use this checklist after canonical stack bootstrap and seed:

1. `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1`
2. `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-reset.ps1`
3. `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-smoke.ps1`

## Track A: Runtime Reachability Gate

Automated smoke validates live path reachability for:
- web shell marker contract (`/`)
- tenant switcher marker (`/?tenant=tenant-alpha`)
- search shell route (`/search`)
- alert detail shell route (`/alerts/{id}`)
- case panel shell route (`/cases/{id}`)

Smoke fails if nginx placeholder content is detected (`Welcome to nginx!`).
For backward compatibility, index-level SIEM markers remain embedded in the served HTML while routes are now backed by the real `apps/web` runtime build.

## Track B: Product Search Contract Validation (Phase 10 Gate)

Run deterministic suites that validate real search behavior:

```powershell
npm exec --yes --package vitest -- vitest run services/query-api/tests/search-runtime-path.spec.ts services/query-api/tests/search-contract.spec.ts services/query-api/tests/search-tenant-guards.spec.ts
npm exec --yes --package vitest -- vitest run tests/web/search/web-search-ui.spec.ts tests/web/search/web-search-pagination.spec.ts tests/web/search/web-search-state-and-errors.spec.ts
npm exec --yes --package vitest -- vitest run tests/integration/search/search-fixtures-deterministic.spec.ts tests/integration/search/search-integration-contract.spec.ts tests/e2e/search/search-e2e-deterministic.spec.ts
```

These suites enforce:
- deterministic search envelope (`search.v1`)
- tenant-safe denial behavior
- pagination non-overlap
- field-contract stability

## Manual Runtime Checks

1. Open `http://localhost:3000/` and confirm it redirects to the dashboard UI.
2. On `/dashboard`, use the tenant/persona selectors and confirm widgets can be reordered and added.
3. Open `http://localhost:3000/search` and confirm search marker section is present.
4. Open `http://localhost:3000/alerts/alert-phase8-seed-001` and confirm alert marker section is present.
5. Open `http://localhost:3000/cases/case-phase8-seed-001` and confirm case marker section is present.
6. Verify real search contract with tenant context:

```powershell
$body = @{
  memberships = @(@{ tenant_id = "tenant-alpha"; role = "analyst"; state = "active" })
  requestedTenantId = "tenant-alpha"
  lastUsedTenantId = "tenant-alpha"
  queryText = ""
  quickFilters = @()
  from = 0
  size = 10
  sort = @(@{ "@timestamp" = "desc" }, @{ "event.id" = "asc" })
} | ConvertTo-Json -Depth 8

Invoke-RestMethod -Method Post -Uri "http://localhost:8080/search" -ContentType "application/json" -Body $body
```

## Pass/Fail Rules

- PASS only if Track A and Track B are green, and all manual assertions are green.
- FAIL if any critical view lacks explicit `loading`, `empty`, or `error` behavior.
- FAIL if tenant switch context does not update deterministically.
- FAIL if any required path is unreachable over live services.
- FAIL if placeholder nginx content is shown.
