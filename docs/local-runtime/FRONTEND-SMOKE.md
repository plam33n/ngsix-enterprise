# Frontend Runtime Smoke Checklist

Use this checklist after canonical stack bootstrap and seed:

1. `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1`
2. `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-reset.ps1`
3. `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-smoke.ps1`

## Track A: Runtime Shell Reachability (Phase 8 Gate)

Automated smoke validates live path reachability for:
- web shell marker contract (`/`)
- tenant switcher marker (`/?tenant=tenant-alpha`)
- search shell route (`/search`)
- alert detail shell route (`/alerts/{id}`)
- case panel shell route (`/cases/{id}`)

Smoke fails if nginx placeholder content is detected (`Welcome to nginx!`).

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

1. Open `http://localhost:3000/` and confirm `NGSix SIEM Runtime Shell` is visible.
2. Use tenant switcher to move between seeded tenants and confirm visible context changes.
3. Open `http://localhost:3000/search` and confirm search marker section is present.
4. Open `http://localhost:3000/alerts/alert-phase8-seed-001` and confirm alert marker section is present.
5. Open `http://localhost:3000/cases/case-phase8-seed-001` and confirm case marker section is present.

## Pass/Fail Rules

- PASS only if Track A and Track B are green, and all manual assertions are green.
- FAIL if any critical view lacks explicit `loading`, `empty`, or `error` behavior.
- FAIL if tenant switch context does not update deterministically.
- FAIL if any required path is unreachable over live services.
- FAIL if placeholder nginx content is shown.
