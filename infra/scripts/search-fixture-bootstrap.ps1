param(
  [string]$OutputPath = "infra/fixtures/search/runs/latest-search-fixture-run.json"
)

$ErrorActionPreference = "Stop"

$fixturesPath = "infra/fixtures/search/deterministic-search-fixtures.json"
$expectedPath = "infra/fixtures/search/expected-search-results.json"

if (-not (Test-Path $fixturesPath)) {
  throw "Fixture dataset not found: $fixturesPath"
}
if (-not (Test-Path $expectedPath)) {
  throw "Expected-results manifest not found: $expectedPath"
}

$fixtures = Get-Content -Raw $fixturesPath | ConvertFrom-Json
$expected = Get-Content -Raw $expectedPath | ConvertFrom-Json

$tenants = @($fixtures.events | ForEach-Object { $_.tenant_id } | Sort-Object -Unique)
$queries = @($expected.expectations | ForEach-Object { $_.name })

$run = [ordered]@{
  generated_at = (Get-Date).ToUniversalTime().ToString("o")
  dataset_version = $fixtures.dataset_version
  event_count = @($fixtures.events).Count
  tenant_count = $tenants.Count
  tenants = $tenants
  expectation_count = $queries.Count
  expectations = $queries
}

$directory = Split-Path -Parent $OutputPath
if ($directory -and -not (Test-Path $directory)) {
  New-Item -ItemType Directory -Path $directory | Out-Null
}

$run | ConvertTo-Json -Depth 6 | Set-Content -Path $OutputPath -Encoding UTF8
Write-Output "Search fixture bootstrap manifest written: $OutputPath"
