param(
  [string]$StatePath = ".planning/phases/07-human-validation-e2e-sign-off/.prodlike-state.json"
)

$ErrorActionPreference = "Stop"

if (Test-Path $StatePath) {
  Remove-Item $StatePath -Force
}

$now = [DateTime]::UtcNow
$resetState = [ordered]@{
  phase = "07"
  mode = "prod-like-local"
  reset_at = $now.ToString("o")
  fixture = [ordered]@{
    version = "phase7-v1"
    status = "reseeded"
    tenant_id = "tenant-alpha"
    source = "normalized-events"
    baseline_window = [ordered]@{
      gte = $now.AddHours(-24).ToString("o")
      lte = $now.ToString("o")
    }
  }
}

$resetState | ConvertTo-Json -Depth 8 | Set-Content -Encoding utf8 $StatePath
Write-Host "Phase 7 prod-like local reset complete"
Write-Host "State file: $StatePath"