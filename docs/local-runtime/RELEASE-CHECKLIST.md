# Phase 8 Release Checklist

Closure is blocked until every item is complete.

- [ ] Canonical stack bootstrap command (`infra/scripts/dev-up.ps1`) is green.
- [ ] Deterministic reset/reseed command (`infra/scripts/dev-reset.ps1`) is green.
- [ ] Frontend smoke command (`infra/scripts/dev-smoke.ps1`) is green.
- [ ] Phase 10 product search suites are green:
  - `services/query-api/tests/search-runtime-path.spec.ts`
  - `services/query-api/tests/search-contract.spec.ts`
  - `services/query-api/tests/search-tenant-guards.spec.ts`
  - `tests/web/search/web-search-ui.spec.ts`
  - `tests/web/search/web-search-pagination.spec.ts`
  - `tests/web/search/web-search-state-and-errors.spec.ts`
  - `tests/integration/search/search-fixtures-deterministic.spec.ts`
  - `tests/integration/search/search-integration-contract.spec.ts`
  - `tests/e2e/search/search-e2e-deterministic.spec.ts`
- [ ] Evidence command (`infra/scripts/dev-evidence.ps1`) is green.
- [ ] Verification ledger `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-VERIFICATION.md` shows PASS for:
  - stack-up
  - smoke
  - consistency
- [ ] Verification ledger `.planning/phases/10-search-productization-e2e-real-ui-real-api-opensearch/10-VERIFICATION.md` shows PASS.
- [ ] Planning consistency is green across:
  - `.planning/ROADMAP.md`
  - `.planning/STATE.md`
  - `.planning/REQUIREMENTS.md`
  - `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-VERIFICATION.md`
- [ ] Evidence artifacts are present:
  - `infra/fixtures/phase8-v1/runs/latest-run.json`
  - `infra/fixtures/phase8-v1/runs/latest-evidence.json`
  - `infra/fixtures/search/deterministic-search-fixtures.json`
  - `infra/fixtures/search/expected-search-results.json`
