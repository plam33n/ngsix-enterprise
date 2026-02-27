[CmdletBinding()]
param(
  [switch]$ValidateOnly
)

$ErrorActionPreference = "Stop"

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Resolve-Path (Join-Path $scriptRoot "../..")
$composeFile = Join-Path $repoRoot "infra/compose/compose.yaml"
$envExample = Join-Path $repoRoot "infra/compose/.env.example"
$manifestPath = Join-Path $repoRoot "infra/fixtures/phase8-v1/seed-manifest.json"
$runDir = Join-Path $repoRoot "infra/fixtures/phase8-v1/runs"

function Assert-PathExists([string]$Path, [string]$Label) {
  if (-not (Test-Path $Path)) {
    throw "$Label not found: $Path"
  }
}

function Read-Manifest {
  $manifest = Get-Content -Raw $manifestPath | ConvertFrom-Json
  if (-not $manifest.datasetVersion) {
    throw "seed manifest missing datasetVersion"
  }

  $requiredCoverage = @("tenants", "ingest", "alerts", "cases", "aiOutputs", "auditEvidence")
  foreach ($key in $requiredCoverage) {
    if (-not $manifest.coverage.PSObject.Properties.Name.Contains($key)) {
      throw "seed manifest coverage missing '$key'"
    }
  }

  return $manifest
}

function Get-ComposeArgs {
  @("compose", "--project-name", "ngsix", "--env-file", $envExample, "-f", $composeFile)
}

function Invoke-DockerCompose {
  param([string[]]$AdditionalArgs)
  $args = (Get-ComposeArgs) + $AdditionalArgs
  & docker @args
  if ($LASTEXITCODE -ne 0) {
    throw "docker compose failed for args: $($AdditionalArgs -join ' ')"
  }
}

Assert-PathExists $composeFile "compose file"
Assert-PathExists $envExample "compose env example"
Assert-PathExists $manifestPath "seed manifest"
if (-not (Test-Path $runDir)) {
  New-Item -ItemType Directory -Force $runDir | Out-Null
}

$manifest = Read-Manifest
$runStamp = Get-Date -Format "yyyyMMddTHHmmssZ"
$runRecord = [ordered]@{
  runId = "seed-$runStamp"
  datasetVersion = [string]$manifest.datasetVersion
  seededAtUtc = (Get-Date).ToUniversalTime().ToString("o")
  mode = if ($ValidateOnly) { "validate-only" } else { "full-reset" }
  fixtures = $manifest.coverage
}

if (-not $ValidateOnly) {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "docker CLI is required for full reset."
  }

  Invoke-DockerCompose -AdditionalArgs @("down", "--remove-orphans", "--volumes")
  Invoke-DockerCompose -AdditionalArgs @("up", "-d", "postgres", "opensearch", "kafka", "redis", "api-runtime", "web-runtime")
}

$latestPath = Join-Path $runDir "latest-run.json"
$timestampPath = Join-Path $runDir ("run-" + $runStamp + ".json")
($runRecord | ConvertTo-Json -Depth 6) | Set-Content -NoNewline $latestPath
($runRecord | ConvertTo-Json -Depth 6) | Set-Content -NoNewline $timestampPath

Write-Host "RESET COMPLETE: datasetVersion=$($runRecord.datasetVersion) runId=$($runRecord.runId)"