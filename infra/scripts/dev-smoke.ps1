[CmdletBinding()]
param(
  [string]$WebBaseUrl = "http://localhost:3000",
  [string]$ApiBaseUrl = "http://localhost:8080",
  [int]$TimeoutSeconds = 12
)

$ErrorActionPreference = "Stop"

function Fail-Smoke {
  param(
    [string]$FailureClass,
    [string]$Message
  )

  Write-Error ("SMOKE_FAILURE[{0}]: {1}" -f $FailureClass, $Message)
  exit 1
}

function Invoke-SmokeRequest {
  param(
    [string]$Name,
    [string]$Uri,
    [string]$Method = "GET"
  )

  try {
    return Invoke-WebRequest -Uri $Uri -Method $Method -TimeoutSec $TimeoutSeconds -UseBasicParsing
  } catch {
    if ($_.Exception.Response) {
      return $_.Exception.Response
    }

    Fail-Smoke -FailureClass "NETWORK_UNREACHABLE" -Message ("{0} request to {1} failed: {2}" -f $Name, $Uri, $_.Exception.Message)
  }
}

function Assert-StatusAllowed {
  param(
    [string]$Name,
    [int]$StatusCode,
    [int[]]$AllowedStatusCodes
  )

  if ($AllowedStatusCodes -notcontains $StatusCode) {
    Fail-Smoke -FailureClass "UNEXPECTED_STATUS" -Message ("{0} returned status {1}; expected one of [{2}]." -f $Name, $StatusCode, ($AllowedStatusCodes -join ", "))
  }
}

function Assert-BodyContains {
  param(
    [string]$Name,
    [string]$Body,
    [string[]]$AnyNeedle
  )

  foreach ($needle in $AnyNeedle) {
    if ($Body -match [regex]::Escape($needle)) {
      return
    }
  }

  Fail-Smoke -FailureClass "SURFACE_MISSING" -Message ("{0} response body missing expected markers: {1}" -f $Name, ($AnyNeedle -join ", "))
}

function Assert-BodyNotContains {
  param(
    [string]$Name,
    [string]$Body,
    [string[]]$ForbiddenNeedle
  )

  foreach ($needle in $ForbiddenNeedle) {
    if ($Body -match [regex]::Escape($needle)) {
      Fail-Smoke -FailureClass "PLACEHOLDER_DETECTED" -Message ("{0} contains forbidden placeholder marker: {1}" -f $Name, $needle)
    }
  }
}

$checks = @()

# 1) shell loads
$shellResponse = Invoke-SmokeRequest -Name "web-shell" -Uri "$WebBaseUrl/"
Assert-StatusAllowed -Name "web-shell" -StatusCode ([int]$shellResponse.StatusCode) -AllowedStatusCodes @(200)
Assert-BodyContains -Name "web-shell" -Body ([string]$shellResponse.Content) -AnyNeedle @(
  "NGSix SIEM Runtime Shell",
  "data-siem-surface=`"tenant`"",
  "data-siem-surface=`"search`"",
  "data-siem-surface=`"alert`"",
  "data-siem-surface=`"case`""
)
Assert-BodyNotContains -Name "web-shell" -Body ([string]$shellResponse.Content) -ForbiddenNeedle @(
  "Welcome to nginx!",
  "If you see this page, the nginx web server is successfully installed"
)
$checks += [ordered]@{
  surface = "web-shell"
  status = [int]$shellResponse.StatusCode
  uri = "$WebBaseUrl/"
}

# 2) tenant switcher operation path (web route/query)
$tenantSwitchResponse = Invoke-SmokeRequest -Name "tenant-switcher" -Uri "$WebBaseUrl/?tenant=tenant-alpha"
Assert-StatusAllowed -Name "tenant-switcher" -StatusCode ([int]$tenantSwitchResponse.StatusCode) -AllowedStatusCodes @(200)
Assert-BodyContains -Name "tenant-switcher" -Body ([string]$tenantSwitchResponse.Content) -AnyNeedle @("data-siem-surface=`"tenant`"")
$checks += [ordered]@{
  surface = "tenant-switcher"
  status = [int]$tenantSwitchResponse.StatusCode
  uri = "$WebBaseUrl/?tenant=tenant-alpha"
}

# 3) search request path (API reachability)
$searchResponse = Invoke-SmokeRequest -Name "search-path" -Uri "$WebBaseUrl/search" -Method "GET"
Assert-StatusAllowed -Name "search-path" -StatusCode ([int]$searchResponse.StatusCode) -AllowedStatusCodes @(200)
Assert-BodyContains -Name "search-path" -Body ([string]$searchResponse.Content) -AnyNeedle @("data-siem-surface=`"search`"")
$checks += [ordered]@{
  surface = "search-path"
  status = [int]$searchResponse.StatusCode
  uri = "$WebBaseUrl/search"
}

# 4) alert detail load path
$alertDetailResponse = Invoke-SmokeRequest -Name "alert-detail-path" -Uri "$WebBaseUrl/alerts/alert-phase8-seed-001" -Method "GET"
Assert-StatusAllowed -Name "alert-detail-path" -StatusCode ([int]$alertDetailResponse.StatusCode) -AllowedStatusCodes @(200)
Assert-BodyContains -Name "alert-detail-path" -Body ([string]$alertDetailResponse.Content) -AnyNeedle @("data-siem-surface=`"alert`"")
$checks += [ordered]@{
  surface = "alert-detail-path"
  status = [int]$alertDetailResponse.StatusCode
  uri = "$WebBaseUrl/alerts/alert-phase8-seed-001"
}

# 5) case panel load path
$casePanelResponse = Invoke-SmokeRequest -Name "case-panel-path" -Uri "$WebBaseUrl/cases/case-phase8-seed-001" -Method "GET"
Assert-StatusAllowed -Name "case-panel-path" -StatusCode ([int]$casePanelResponse.StatusCode) -AllowedStatusCodes @(200)
Assert-BodyContains -Name "case-panel-path" -Body ([string]$casePanelResponse.Content) -AnyNeedle @("data-siem-surface=`"case`"")
$checks += [ordered]@{
  surface = "case-panel-path"
  status = [int]$casePanelResponse.StatusCode
  uri = "$WebBaseUrl/cases/case-phase8-seed-001"
}

$summary = [ordered]@{
  smokeResult = "pass"
  checkedAtUtc = (Get-Date).ToUniversalTime().ToString("o")
  webBaseUrl = $WebBaseUrl
  apiBaseUrl = $ApiBaseUrl
  checks = $checks
}

$summary | ConvertTo-Json -Depth 6
Write-Host "SMOKE PASS: shell, tenant switcher, search path, alert detail path, and case panel path reachable."
exit 0
