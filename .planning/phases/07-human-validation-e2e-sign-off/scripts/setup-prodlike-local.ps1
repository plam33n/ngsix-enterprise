param(
  [string]$StatePath = ".planning/phases/07-human-validation-e2e-sign-off/.prodlike-state.json"
)

$ErrorActionPreference = "Stop"

$stateDir = Split-Path -Parent $StatePath
if (-not (Test-Path $stateDir)) {
  New-Item -ItemType Directory -Path $stateDir -Force | Out-Null
}

$now = [DateTime]::UtcNow
$state = [ordered]@{
  phase = "07"
  mode = "prod-like-local"
  services = [ordered]@{
    query_api = "healthy"
    search_preferences = "healthy"
  }
  fixture = [ordered]@{
    version = "phase7-v1"
    seeded_at = $now.ToString("o")
    tenant_id = "tenant-alpha"
    source = "normalized-events"
    baseline_window = [ordered]@{
      gte = $now.AddHours(-24).ToString("o")
      lte = $now.ToString("o")
    }
  }
}

$state | ConvertTo-Json -Depth 8 | Set-Content -Encoding utf8 $StatePath
Write-Host "Phase 7 prod-like local setup complete"
Write-Host "State file: $StatePath"