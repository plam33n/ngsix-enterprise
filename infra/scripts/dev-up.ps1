[CmdletBinding()]
param(
  [switch]$ValidateOnly,
  [int]$HealthTimeoutSeconds = 180
)

$ErrorActionPreference = "Stop"

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Resolve-Path (Join-Path $scriptRoot "../..")
$composeFile = Join-Path $repoRoot "infra/compose/compose.yaml"
$envExample = Join-Path $repoRoot "infra/compose/.env.example"

function Assert-PathExists([string]$Path, [string]$Label) {
  if (-not (Test-Path $Path)) {
    throw "$Label not found: $Path"
  }
}

function Get-RequiredServiceNames {
  @("opensearch", "postgres", "kafka", "redis", "api-runtime", "web-runtime")
}

function Assert-ComposeContainsServices {
  param([string]$ComposePath)
  $content = Get-Content -Raw $ComposePath
  foreach ($name in (Get-RequiredServiceNames)) {
    if ($content -notmatch "(?m)^\s{2}$([regex]::Escape($name)):\s*$") {
      throw "compose contract missing required service '$name'"
    }
  }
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

function Get-UnhealthyServices {
  $json = docker @((Get-ComposeArgs) + @("ps", "--format", "json"))
  if ($LASTEXITCODE -ne 0) {
    throw "docker compose ps failed"
  }

  $rows = @()
  foreach ($line in ($json -split "`n")) {
    $trimmed = $line.Trim()
    if ($trimmed.Length -gt 0) {
      $rows += ($trimmed | ConvertFrom-Json)
    }
  }

  $unhealthy = @()
  $required = Get-RequiredServiceNames
  foreach ($row in $rows) {
    $serviceName = [string]$row.Service
    if ($required -notcontains $serviceName) {
      continue
    }

    $health = [string]$row.Health
    if ([string]::IsNullOrWhiteSpace($health) -or $health -ne "healthy") {
      $unhealthy += $serviceName
    }
  }

  $unhealthy | Sort-Object -Unique
}

Assert-PathExists $composeFile "compose file"
Assert-PathExists $envExample "compose env example"
Assert-ComposeContainsServices -ComposePath $composeFile

if ($ValidateOnly) {
  if (Get-Command docker -ErrorAction SilentlyContinue) {
    try {
      Invoke-DockerCompose -AdditionalArgs @("config")
    } catch {
      throw "validate-only failed compose preflight: $($_.Exception.Message)"
    }
  }

  Write-Host "VALIDATION PASSED: canonical bootstrap contract is present."
  exit 0
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "docker CLI is required for bootstrap."
}

Invoke-DockerCompose -AdditionalArgs @("config")
Invoke-DockerCompose -AdditionalArgs @("up", "-d")

$deadline = (Get-Date).AddSeconds($HealthTimeoutSeconds)
while ((Get-Date) -lt $deadline) {
  $unhealthy = Get-UnhealthyServices
  if ($unhealthy.Count -eq 0) {
    Write-Host "STACK READY: all services healthy."
    exit 0
  }

  Start-Sleep -Seconds 4
}

$remaining = Get-UnhealthyServices
Write-Error "STACK UNHEALTHY: $($remaining -join ', ')"
exit 1
