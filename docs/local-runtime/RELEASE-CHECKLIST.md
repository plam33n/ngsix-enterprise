# Phase 8 Release Checklist

Closure is blocked until every item is complete.

- [ ] Canonical stack bootstrap command (`infra/scripts/dev-up.ps1`) is green.
- [ ] Deterministic reset/reseed command (`infra/scripts/dev-reset.ps1`) is green.
- [ ] Frontend smoke command (`infra/scripts/dev-smoke.ps1`) is green.
- [ ] Evidence command (`infra/scripts/dev-evidence.ps1`) is green.
- [ ] Verification ledger `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-VERIFICATION.md` shows PASS for:
  - stack-up
  - smoke
  - consistency
- [ ] Planning consistency is green across:
  - `.planning/ROADMAP.md`
  - `.planning/STATE.md`
  - `.planning/REQUIREMENTS.md`
  - `.planning/phases/08-local-runtime-bootstrap-release-hygiene/08-VERIFICATION.md`
- [ ] Evidence artifacts are present:
  - `infra/fixtures/phase8-v1/runs/latest-run.json`
  - `infra/fixtures/phase8-v1/runs/latest-evidence.json`
