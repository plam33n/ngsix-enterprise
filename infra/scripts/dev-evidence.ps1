[CmdletBinding()]
param(
  [string]$Phase = "08-local-runtime-bootstrap-release-hygiene",
  [string]$Plan = "02"
)

$ErrorActionPreference = "Stop"

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Resolve-Path (Join-Path $scriptRoot "../..")
$manifestPath = Join-Path $repoRoot "infra/fixtures/phase8-v1/seed-manifest.json"
$runsDir = Join-Path $repoRoot "infra/fixtures/phase8-v1/runs"
$smokeScript = Join-Path $repoRoot "infra/scripts/dev-smoke.ps1"
$verificationPath = Join-Path $repoRoot ".planning/phases/08-local-runtime-bootstrap-release-hygiene/08-VERIFICATION.md"
$roadmapPath = Join-Path $repoRoot ".planning/ROADMAP.md"
$statePath = Join-Path $repoRoot ".planning/STATE.md"
$requirementsPath = Join-Path $repoRoot ".planning/REQUIREMENTS.md"

function Get-CheckResult([string]$Name, [bool]$Passed, [string]$Details) {
  [ordered]@{
    name = $Name
    passed = $Passed
    details = $Details
  }
}

function Read-JsonFile([string]$Path) {
  if (-not (Test-Path $Path)) {
    throw "Missing file: $Path"
  }

  Get-Content -Raw $Path | ConvertFrom-Json
}

function Test-StackHealth {
  try {
    $web = Invoke-WebRequest -Uri "http://localhost:3000/" -TimeoutSec 8 -UseBasicParsing
    $api = Invoke-WebRequest -Uri "http://localhost:8080/" -TimeoutSec 8 -UseBasicParsing
    if (($web.StatusCode -eq 200) -and ($api.StatusCode -eq 200)) {
      return (Get-CheckResult -Name "stack-up" -Passed $true -Details "web-runtime and api-runtime returned 200")
    }

    return (Get-CheckResult -Name "stack-up" -Passed $false -Details ("Unexpected status codes web={0} api={1}" -f $web.StatusCode, $api.StatusCode))
  } catch {
    return (Get-CheckResult -Name "stack-up" -Passed $false -Details ("Stack not reachable: {0}" -f $_.Exception.Message))
  }
}

function Test-Smoke {
  $previousPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  & powershell -ExecutionPolicy Bypass -File $smokeScript *>$null
  $ErrorActionPreference = $previousPreference
  if ($LASTEXITCODE -eq 0) {
    return (Get-CheckResult -Name "smoke" -Passed $true -Details "infra/scripts/dev-smoke.ps1 passed")
  }

  return (Get-CheckResult -Name "smoke" -Passed $false -Details ("infra/scripts/dev-smoke.ps1 failed with exit code {0}" -f $LASTEXITCODE))
}

function Test-Consistency {
  $issues = @()
  $stateText = Get-Content -Raw $statePath
  $roadmapText = Get-Content -Raw $roadmapPath
  $requirementsText = Get-Content -Raw $requirementsPath

  if ($stateText -notmatch "current_phase:\s*8") {
    $issues += "STATE current_phase is not 8."
  }

  $roadmapPhaseChecked = $roadmapText -match "- \[x\] \*\*Phase 8: Local Runtime Bootstrap & Release Hygiene\*\*"
  $roadmapProgressRowComplete = $roadmapText -match "\|\s*8\.\s*Local Runtime Bootstrap & Release Hygiene\s*\|\s*2/2\s*\|\s*Complete"
  if (-not ($roadmapPhaseChecked -and $roadmapProgressRowComplete)) {
    $issues += "ROADMAP phase 8 completion markers are inconsistent."
  }

  if ($requirementsText -notmatch "\[x\]\s+\*\*OPS-03\*\*") {
    $issues += "REQUIREMENTS does not mark OPS-03 complete."
  }

  if ($issues.Count -eq 0) {
    return (Get-CheckResult -Name "consistency" -Passed $true -Details "ROADMAP/STATE/REQUIREMENTS consistency checks passed")
  }

  return (Get-CheckResult -Name "consistency" -Passed $false -Details ($issues -join " "))
}

if (-not (Test-Path $runsDir)) {
  New-Item -ItemType Directory -Force $runsDir | Out-Null
}

$manifest = Read-JsonFile -Path $manifestPath
$datasetVersion = [string]$manifest.datasetVersion
$runTimestampUtc = (Get-Date).ToUniversalTime().ToString("o")
$runStamp = Get-Date -Format "yyyyMMddTHHmmssZ"
$runId = "evidence-$runStamp"

$stackResult = Test-StackHealth
$smokeResult = Test-Smoke
$consistencyResult = Test-Consistency
$gatePassed = $stackResult.passed -and $smokeResult.passed -and $consistencyResult.passed

$evidence = [ordered]@{
  runId = $runId
  phase = $Phase
  plan = $Plan
  runTimestampUtc = $runTimestampUtc
  datasetVersion = $datasetVersion
  stackHealth = $stackResult
  smoke = $smokeResult
  consistency = $consistencyResult
  closureGate = if ($gatePassed) { "GREEN" } else { "BLOCKED" }
}

$evidenceJson = $evidence | ConvertTo-Json -Depth 8
$latestEvidencePath = Join-Path $runsDir "latest-evidence.json"
$timestampEvidencePath = Join-Path $runsDir ("evidence-" + $runStamp + ".json")
$evidenceJson | Set-Content -NoNewline $latestEvidencePath
$evidenceJson | Set-Content -NoNewline $timestampEvidencePath

$verificationTemplate = @'
# Phase 08 Verification Ledger

- Run ID: {0}
- Timestamp (UTC): {1}
- Dataset Version: {2}
- Closure Gate: **{3}**

## Gates

| Gate | Result | Details |
|------|--------|---------|
| Stack-up | {4} | {5} |
| Smoke | {6} | {7} |
| Consistency | {8} | {9} |

## Evidence Artifacts

- `infra/fixtures/phase8-v1/runs/latest-run.json`
- `infra/fixtures/phase8-v1/runs/latest-evidence.json`
- `infra/fixtures/phase8-v1/runs/evidence-{10}.json`
'@

$stackStatus = if ($stackResult.passed) { "PASS" } else { "FAIL" }
$smokeStatus = if ($smokeResult.passed) { "PASS" } else { "FAIL" }
$consistencyStatus = if ($consistencyResult.passed) { "PASS" } else { "FAIL" }

$verificationMd = $verificationTemplate -f @(
  $runId,
  $runTimestampUtc,
  $datasetVersion,
  $evidence.closureGate,
  $stackStatus,
  $stackResult.details,
  $smokeStatus,
  $smokeResult.details,
  $consistencyStatus,
  $consistencyResult.details,
  $runStamp
)

$verificationMd | Set-Content -NoNewline $verificationPath

if ($gatePassed) {
  Write-Host "EVIDENCE PASS: closure gate GREEN ($runId)"
  exit 0
}

Write-Error "EVIDENCE BLOCKED: closure gate BLOCKED ($runId)"
exit 1
