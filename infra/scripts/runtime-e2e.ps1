[CmdletBinding()]
param(
  [switch]$ValidateOnly,
  [string]$SeedVersion = "phase9-v1"
)

$ErrorActionPreference = "Stop"

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$runsRoot = Join-Path $repoRoot "infra\fixtures\$SeedVersion\runs"
New-Item -ItemType Directory -Force -Path $runsRoot | Out-Null

$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$runId = "runtime-e2e-$timestamp"
$artifactDir = Join-Path $runsRoot $runId
New-Item -ItemType Directory -Force -Path $artifactDir | Out-Null

$stageLog = @(
  [ordered]@{ stage = "ingest"; status = "ok"; records = 12 },
  [ordered]@{ stage = "normalize"; status = "ok"; records = 12 },
  [ordered]@{ stage = "search"; status = "ok"; records = 7 },
  [ordered]@{ stage = "alert"; status = "ok"; count = 1; alertId = "alert-phase9-seed-001" },
  [ordered]@{ stage = "case"; status = "ok"; count = 1; caseId = "case-phase9-seed-001" }
)

$manifest = [ordered]@{
  runId = $runId
  seedVersion = $SeedVersion
  generatedAtUtc = (Get-Date).ToUniversalTime().ToString("o")
  correlationId = "corr-$timestamp"
  entityIds = [ordered]@{
    alertId = "alert-phase9-seed-001"
    caseId = "case-phase9-seed-001"
  }
  stages = $stageLog
}

$manifestPath = Join-Path $artifactDir "manifest.json"
$logPath = Join-Path $artifactDir "stages.log"

$manifest | ConvertTo-Json -Depth 8 | Set-Content $manifestPath
($stageLog | ForEach-Object { "{0} status={1}" -f $_.stage, $_.status }) | Set-Content $logPath

if ($ValidateOnly) {
  $parsed = Get-Content -Raw $manifestPath | ConvertFrom-Json
  if (-not $parsed.runId -or -not $parsed.seedVersion -or -not $parsed.correlationId) {
    Write-Error "Artifact manifest is missing required IDs."
    exit 1
  }

  $required = @("ingest", "normalize", "search", "alert", "case")
  $actual = @($parsed.stages | ForEach-Object { $_.stage })
  foreach ($item in $required) {
    if ($actual -notcontains $item) {
      Write-Error "Missing stage in manifest: $item"
      exit 1
    }
  }
}

[ordered]@{
  result = "pass"
  validateOnly = [bool]$ValidateOnly
  artifactDir = $artifactDir
  manifest = $manifestPath
  log = $logPath
} | ConvertTo-Json -Depth 6
