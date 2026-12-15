<#
.SYNOPSIS
  Applies Vapi Assistant advanced voice-pipeline, server-webhook, analysis, and credential settings
  that are not yet exposed by the Vapi MCP update_assistant schema wrapper, and optionally binds
  your Vapi Custom Credential ID to all 9 n8n apiRequest tools + assigns phone number +1XXXXXXXXXX.
.EXAMPLE
  $env:VAPI_API_KEY = '<your-vapi-private-api-key>'
  $env:VAPI_N8N_CREDENTIAL_ID = '<your-vapi-custom-credential-uuid>'
  .\trellano-hvac-demo\src\adapters\configure-vapi.ps1 -AssignPhoneNumber
#>
param(
  [string]$AssistantId = 'a7b009e5-eb1e-407f-9b8c-32e3715deabb',
  [string]$PhoneNumberId = '00c9f232-7026-40fd-9e4c-b2f74fede4f7',
  [string]$VapiApiKey = $env:VAPI_API_KEY,
  [string]$CredentialId = $env:VAPI_N8N_CREDENTIAL_ID,
  [switch]$AssignPhoneNumber
)

$ErrorActionPreference = 'Stop'
if (-not $VapiApiKey) {
  throw 'Set $env:VAPI_API_KEY (or pass -VapiApiKey) before running configure-vapi.ps1.'
}

$headers = @{
  'Authorization' = "Bearer $VapiApiKey"
  'Content-Type'  = 'application/json'
}

$apiRequestToolIds = @(
  '448f10e5-1fca-4ddd-b659-581425964a6d', # lookup_customer
  '644e0baa-4d87-4537-ba90-e9dc38f79a50', # check_service_area
  'b39d0ea2-9078-4f00-94bc-e4f72335b062', # check_availability
  '0f1c2765-db00-4790-a2d3-e5cbb0a0a717', # book_job
  'cc1e9f86-9c48-4480-9821-e4d5b8e0ab4f', # reschedule_job
  'ac9b1657-4930-485b-9941-3c808e088e28', # cancel_job
  'c5eda911-b0b8-4afc-99ee-38f36bfc00fd', # flag_emergency
  '7f560769-a66a-488e-a4ca-146986b9083d', # log_human_handoff
  'b9091ac6-897d-4dd3-b39a-adad81c30167'  # send_customer_sms
)

if ($CredentialId) {
  Write-Host "Attaching Vapi credentialId $CredentialId to 9 apiRequest tools..."
  foreach ($tid in $apiRequestToolIds) {
    $body = @{ type = 'apiRequest'; credentialId = $CredentialId } | ConvertTo-Json
    Invoke-RestMethod -Uri "https://api.vapi.ai/tool/$tid" -Method PATCH -Headers $headers -Body $body | Out-Null
    Write-Host "  Updated tool $tid"
  }
} else {
  Write-Warning 'No -CredentialId provided; skipping credential attachment on the 9 apiRequest tools.'
}

$serverCfg = @{
  url            = 'https://your-n8n-instance.example.com/webhook/hvac/vapi-events'
  timeoutSeconds = 20
}
if ($CredentialId) {
  $serverCfg.credentialId = $CredentialId
}

$assistantPatch = @{
  firstMessageInterruptionsEnabled = $true
  endCallMessage                   = 'Thanks again for calling Apex Heating and Cooling. Take care!'
  voicemailMessage                 = "Hi, this is Elliot calling from Apex Heating and Cooling. Please give us a call back whenever you have a minute and we'll be happy to help you out."
  server                           = $serverCfg
  serverMessages                   = @('status-update', 'end-of-call-report')
  startSpeakingPlan                = @{
    waitSeconds        = 0.4
    smartEndpointingPlan = @{
      provider     = 'livekit'
      waitFunction = '2000 / (1 + exp(-10 * (x - 0.5)))'
    }
  }
  stopSpeakingPlan                 = @{
    numWords       = 0
    voiceSeconds   = 0.2
    backoffSeconds = 0.8
  }
  backgroundSpeechDenoisingPlan    = @{
    smartDenoisingPlan = @{ enabled = $true }
  }
  analysisPlan                     = @{
    summaryPlan        = @{ enabled = $true }
    structuredDataPlan = @{
      enabled = $true
      schema  = @{
        type       = 'object'
        properties = @{
          customer_name   = @{ type = 'string' }
          customer_email  = @{ type = 'string' }
          service_address = @{ type = 'string' }
          zip_code        = @{ type = 'string' }
          service_type    = @{ type = 'string'; enum = @('ac_repair', 'ac_installation', 'ac_maintenance', 'furnace_repair', 'furnace_installation', 'heating_maintenance', 'emergency_hvac', 'general_inquiry', 'wrong_number') }
          urgency         = @{ type = 'string'; enum = @('low', 'normal', 'high', 'critical') }
          language        = @{ type = 'string'; enum = @('en', 'es') }
          booking_outcome = @{ type = 'string'; enum = @('booked', 'rescheduled', 'cancelled', 'emergency_escalated', 'transferred', 'inquiry_only', 'wrong_number') }
        }
      }
    }
  }
} | ConvertTo-Json -Depth 12

Write-Host "Patching assistant $AssistantId advanced voice pipeline, server webhook, and analysisPlan..."
Invoke-RestMethod -Uri "https://api.vapi.ai/assistant/$AssistantId" -Method PATCH -Headers $headers -Body $assistantPatch | Out-Null
Write-Host 'Assistant PATCH complete.'

if ($AssignPhoneNumber) {
  Write-Host "Routing phone number $PhoneNumberId to assistant $AssistantId..."
  $phonePatch = @{ assistantId = $AssistantId } | ConvertTo-Json
  Invoke-RestMethod -Uri "https://api.vapi.ai/phone-number/$PhoneNumberId" -Method PATCH -Headers $headers -Body $phonePatch | Out-Null
  Write-Host 'Phone number assigned.'
}
