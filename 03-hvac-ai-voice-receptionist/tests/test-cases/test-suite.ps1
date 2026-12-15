<#
.SYNOPSIS
  End-to-end HTTP smoke & auth verification script for Trellano HVAC AI Receptionist webhooks.
.EXAMPLE
  $env:N8N_HEADER_AUTH_NAME = 'X-HVAC-Auth'
  $env:N8N_HEADER_AUTH_VALUE = '<your-secret>'
  .\test-suite.ps1
#>
param(
  [string]$BaseUrl = 'https://your-n8n-instance.example.com/webhook',
  [string]$AuthHeaderName = $env:N8N_HEADER_AUTH_NAME,
  [string]$AuthHeaderValue = $env:N8N_HEADER_AUTH_VALUE
)

$ErrorActionPreference = 'Stop'
$payloadDir = Join-Path (Split-Path $PSScriptRoot -Parent) 'payloads'

Write-Host '1) Verifying unauthenticated rejection (expects HTTP 403)...'
foreach ($ep in @('/hvac/customer-lookup', '/hvac/book-job', '/hvac/after-call', '/hvac/send-sms', '/hvac/crm-sync', '/hvac/vapi-events')) {
  try {
    Invoke-WebRequest -Uri "$BaseUrl$ep" -Method POST -ContentType 'application/json' -Body '{"business_id":"11111111-1111-4111-8111-111111111101"}' -UseBasicParsing | Out-Null
    throw "Expected 403 on $ep"
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    Write-Host "   $ep => HTTP $code"
    if ($code -ne 403 -and $code -ne 401) { throw "Unexpected status $code on $ep" }
  }
}

if (-not $AuthHeaderName -or -not $AuthHeaderValue) {
  Write-Host 'Skipping authenticated webhook calls (set N8N_HEADER_AUTH_NAME & N8N_HEADER_AUTH_VALUE to run).'
  exit 0
}

$headers = @{ $AuthHeaderName = $AuthHeaderValue; 'Content-Type' = 'application/json' }
$tests = @(
  @{ Path = '/hvac/inbound'; File = 'wf1-inbound-returning.json' },
  @{ Path = '/hvac/customer-lookup'; File = 'wf2-customer-lookup-found.json' },
  @{ Path = '/hvac/check-service-area'; File = 'wf3-service-area-covered.json' },
  @{ Path = '/hvac/check-availability'; File = 'wf4-availability-covered.json' },
  @{ Path = '/hvac/book-job'; File = 'wf5-book-job-valid.json' },
  @{ Path = '/hvac/emergency'; File = 'wf6-emergency-gas-leak.json' },
  @{ Path = '/hvac/handoff'; File = 'wf7-handoff-initiated.json' },
  @{ Path = '/hvac/after-call'; File = 'wf8-after-call.json' },
  @{ Path = '/hvac/send-sms'; File = 'wf9-sms-confirmation.json' },
  @{ Path = '/hvac/crm-sync'; File = 'crm-sync-hubspot.json' }
)

foreach ($t in $tests) {
  $body = Get-Content -Raw (Join-Path $payloadDir $t.File)
  $resp = Invoke-RestMethod -Uri "$BaseUrl$($t.Path)" -Method POST -Headers $headers -Body $body
  Write-Host "PASS $($t.Path) => $($resp | ConvertTo-Json -Compress)"
}
