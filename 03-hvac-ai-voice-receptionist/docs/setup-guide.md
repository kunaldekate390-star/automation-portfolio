# Setup & Operations Guide

## 1. Completed Environment Setup

The following n8n credentials are configured and bound explicitly by credential ID across workflows:
- **Supabase Cloud (`supabaseApi`)**: `Supabase account` (`<CREDENTIAL_ID>`)
- **Webhook Authentication (`httpHeaderAuth`)**: `Header Auth account` (`<CREDENTIAL_ID>`)
- **Google Calendar (`googleCalendarOAuth2Api`)**: `Google Calendar account` (`<CREDENTIAL_ID>` -> `alerts@example.com`)
- **Twilio SMS (`twilioApi`)**: `Twilio account` (`<CREDENTIAL_ID>`)
- **Gmail Alerts (`gmailOAuth2`)**: `Gmail account` (`<CREDENTIAL_ID>`)
- **HubSpot CRM (`hubspotOAuth2Api`)**: `HubSpot account` (`<CREDENTIAL_ID>`)

## 2. Database Provisioning (Already Executed)

1. Schema DDL: [`sql/schema.sql`](../sql/schema.sql) (10 tables: `businesses`, `customers`, `technicians`, `calls`, `service_jobs`, `appointments`, `notifications`, `emergency_events`, `handoff_requests`, `api_requests`).
2. Demo Seed: [`sql/migrations/001_seed_apex_hvac.sql`](../sql/migrations/001_seed_apex_hvac.sql) (`Apex Heating & Cooling`, `11111111-1111-4111-8111-111111111101`).
3. CRM Sync Columns Migration: [`sql/migrations/002_add_crm_sync_fields.sql`](../sql/migrations/002_add_crm_sync_fields.sql) (adds `crm_provider`, `crm_config`, external CRM IDs, sync status, timestamps, and partial indexes; sets Apex tenant `crm_provider = 'hubspot'`).

## 3. Vapi Voice AI Integration (`HVAC AI RECEPTIONIST DEMO`)

- **Assistant ID**: `a7b009e5-eb1e-407f-9b8c-32e3715deabb` (`google/gemini-3.1-flash-lite`, `deepgram/aura/zeus`, `deepgram/nova-3-general`)
- **Attached Vapi Tools (11)**:
  - `lookup_customer`: `448f10e5-1fca-4ddd-b659-581425964a6d` -> `/webhook/hvac/customer-lookup`
  - `check_service_area`: `644e0baa-4d87-4537-ba90-e9dc38f79a50` -> `/webhook/hvac/check-service-area`
  - `check_availability`: `b39d0ea2-9078-4f00-94bc-e4f72335b062` -> `/webhook/hvac/check-availability`
  - `book_job`: `0f1c2765-db00-4790-a2d3-e5cbb0a0a717` -> `/webhook/hvac/book-job`
  - `reschedule_job`: `cc1e9f86-9c48-4480-9821-e4d5b8e0ab4f` -> `/webhook/hvac/reschedule-job`
  - `cancel_job`: `ac9b1657-4930-485b-9941-3c808e088e28` -> `/webhook/hvac/cancel-job`
  - `flag_emergency`: `c5eda911-b0b8-4afc-99ee-38f36bfc00fd` -> `/webhook/hvac/emergency`
  - `log_human_handoff`: `7f560769-a66a-488e-a4ca-146986b9083d` -> `/webhook/hvac/handoff`
  - `send_customer_sms`: `b9091ac6-897d-4dd3-b39a-adad81c30167` -> `/webhook/hvac/send-sms`
  - `transferCall` (Dispatch Supervisor `+12145550150`): `682b127e-452d-4756-9151-2d9edc298494`
  - `endCall`: `fbdd9d39-0145-4acf-b659-c9cfd8f92924`
- **Vapi Custom Credential (`X-HVAC-Auth`)**: `<CREDENTIAL_ID>` (attached to all `9` `apiRequest` tools and `assistant.server`)
- **Live Demo Phone Number**: `+1XXXXXXXXXX` (`00c9f232-7026-40fd-9e4c-b2f74fede4f7`) routed to `a7b009e5-eb1e-407f-9b8c-32e3715deabb`
- **Vapi Business Knowledge Base Setup**:
  1. Upload [`docs/apex-hvac-knowledge-base.md`](../docs/apex-hvac-knowledge-base.md) in **Vapi Dashboard > Resources > Files**.
  2. Create a **Query Tool** (`business_kb_lookup`) referencing that uploaded file ID and attach it to `HVAC AI RECEPTIONIST DEMO` (`a7b009e5-eb1e-407f-9b8c-32e3715deabb`) with a system-prompt rule naming `business_kb_lookup` for general policy/hours/territory/pricing questions.
- **Final Optional/UI Steps (for `server.url` After-Call Bridge & Voice Timing Polish)**:
  Vapi's MCP `update_assistant` schema strips `server`, `serverMessages`, `analysisPlan`, `stopSpeakingPlan`, and `backgroundSpeechDenoisingPlan`. Apply those remaining assistant fields via [`src/adapters/configure-vapi.ps1`](../src/adapters/configure-vapi.ps1) (using `$env:VAPI_API_KEY` and `$env:VAPI_N8N_CREDENTIAL_ID = '<CREDENTIAL_ID>'`) or in the Vapi Dashboard (**Advanced > Server URL** = `https://your-n8n-instance.example.com/webhook/hvac/vapi-events`, Credential `<CREDENTIAL_ID>`, Server Messages = `status-update`, `end-of-call-report`, plus **Analysis > Summary** enabled).

### Generic Provider Adapter (`src/adapters/voice-ai-adapter.js`)

Configure the standalone JS Voice AI runtime using [`src/adapters/voice-ai-adapter.js`](../src/adapters/voice-ai-adapter.js):
- Set environment variables:
  - `N8N_WEBHOOK_BASE_URL=https://your-n8n-instance.example.com/webhook`
  - `N8N_HEADER_AUTH_NAME=<exact Header Name in n8n Header Auth account>`
  - `N8N_HEADER_AUTH_VALUE=<exact Header Value in n8n Header Auth account>`
  - `HVAC_DEFAULT_BUSINESS_ID=11111111-1111-4111-8111-111111111101`
- Register tools with `toGeminiFunctionDeclarations()` (9 tools) and wire telephony call-start -> `adapter.logInboundCall(...)` and call-end -> `adapter.processAfterCall(...)`.
- Never place Supabase keys or Google/Twilio tokens in voice agent prompts or frontend `.env` files.

## 4. Enabling Live Customer & Emergency SMS (Optional Go-Live Step)

During development testing, `WF6` and `WF9` default to `send_real_sms: false` (logging `simulated_dev` / `skipped_dev_mode` rows in Supabase `notifications`) so demo callers or seeded test phone numbers do not receive unsolicited SMS messages. To send live Twilio SMS after registering your US A2P 10DLC campaign and buying a Twilio sender number:
1. Pass `send_real_sms: true` and `twilio_from: "+1XXXXXXXXXX"` in the tool request payload (or business metadata), AND optionally update the demo business phone/email addresses (`dispatch-alerts@example.com`, `escalation@example.com`) in Supabase `businesses` to real recipient addresses.

## 5. Running the Test Suite

```powershell
# Unauthenticated security check (always safe)
powershell -ExecutionPolicy Bypass -File .\trellano-hvac-demo\tests\test-cases\test-suite.ps1

# Authenticated full smoke test across WF1-WF9 & /hvac/crm-sync webhooks
$env:N8N_HEADER_AUTH_NAME = '<your-header-name>'
$env:N8N_HEADER_AUTH_VALUE = '<your-header-value>'
powershell -ExecutionPolicy Bypass -File .\trellano-hvac-demo\tests\test-cases\test-suite.ps1
```
