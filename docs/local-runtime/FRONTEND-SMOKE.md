# Frontend Runtime Smoke Checklist

Use this checklist after canonical stack bootstrap and seed:

1. `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-up.ps1`
2. `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-reset.ps1`
3. `powershell -ExecutionPolicy Bypass -File infra/scripts/dev-smoke.ps1`

Automated smoke validates live path reachability for:
- web shell (`/`)
- tenant switcher route/query
- search request path
- alert detail load path
- case panel load path

## Manual Validation Steps

1. Open `http://localhost:3000/` and confirm shell loads without console/network errors.
2. Use tenant switcher to move between seeded tenants and confirm visible context changes.
3. Run a search from the shell and confirm request completes with one of: results, explicit empty state, or explicit error state.
4. Open seeded alert detail and confirm detail panel renders with one of: loading, empty, or error state handled explicitly.
5. Open seeded case panel and confirm panel renders with one of: loading, empty, or error state handled explicitly.

## Pass/Fail Rules

- PASS only if automation is green and all manual assertions are green.
- FAIL if any critical view lacks explicit `loading`, `empty`, or `error` behavior.
- FAIL if tenant switch context does not update deterministically.
- FAIL if any required path is unreachable over live services.
