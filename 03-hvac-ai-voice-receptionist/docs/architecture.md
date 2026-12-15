# Trellano AI Solutions — HVAC AI Receptionist Architecture

## 1. System Overview

```text
CUSTOMER (US Phone)
   |
   v
VOICE AI ASSISTANT (Vapi Assistant `HVAC AI RECEPTIONIST DEMO` a7b009e5-eb1e-407f-9b8c-32e3715deabb: Google Gemini 3.1 Flash Lite + Deepgram Aura Zeus + Deepgram Nova 3)
   |  (11 attached tools: 9 apiRequest webhooks + native transferCall + native endCall; Server URL -> /webhook/hvac/vapi-events)
   v
VOICE TOOL WEBHOOKS (HTTPS POST + Header Auth: <CREDENTIAL_ID>)
   |
   v
N8N AUTOMATION BACKEND (15 Production Workflows + Phase 1 Verifier)
   |-- WF1:        /webhook/hvac/inbound            (1i1alJ6qKfqqEMgJ - Inbound Call Processor)
   |-- WF2:        /webhook/hvac/customer-lookup    (InKMqWDtxD0Q2xKS - Customer Lookup)
   |-- WF3:        /webhook/hvac/check-service-area (dlEJOjVPasd6Iv5D - ZIP & Service Validation)
   |-- WF4:        /webhook/hvac/check-availability (AKbp82aVB01pozf9 - Tech & Calendar Slot Check)
   |-- WF5:        /webhook/hvac/book-job           (3wDu2h9WweyLrLPc - 30 nodes - Booking + Async CRM Hook)
   |-- WF5B:       /webhook/hvac/reschedule-job     (Vt5yOOfIr7hcYT8g - 17 nodes - Reschedule + Async CRM Hook)
   |-- WF5C:       /webhook/hvac/cancel-job         (NoJpTuq3VtmWSAUF - 15 nodes - Cancel + Async CRM Hook)
   |-- WF6:        /webhook/hvac/emergency          (ormAUF8ntUfrxJCy - Safety Escalation & Alerts)
   |-- WF7:        /webhook/hvac/handoff            (IYnciK1SLBvCuE0l - Human Transfer Coordination)
   |-- WF8:        /webhook/hvac/after-call         (gZu6xYu8ylDuXczy - 30 nodes - Transcript, Summary, Owner Email + Async CRM Hook)
   |-- WF9:        /webhook/hvac/send-sms           (sOadWBQR6jsOm7zr - Customer SMS Notifications & Delivery Tracking)
   |-- WF10:       Error Trigger                    (V71V7RSIhXwY1mUx - Centralized Error Handling -> linked across all workflows)
   |-- CRM Engine: /webhook/hvac/crm-sync           (hQkjrNh4JACXHhvB - 32 nodes - External CRM Synchronization Engine)
   |     +-- HubSpot Adapter Sub-workflow           (PoyBvDfoz7TI1XC5 - 21 nodes - Contacts, Deals & Meetings via CRM v3)
   |     +-- Jobber / Housecall Pro Slots           (Modular Phase 2 switch branches via businesses.crm_provider)
   |-- Vapi Bridge:/webhook/hvac/vapi-events        (k7mQLSdIHiEW6xUg - 8 nodes - Routes Vapi status-update & end-of-call-report -> WF1/WF8)
   |
   +--------------------+--------------------+--------------------+--------------------+
   |                    |                    |                    |                    |
   v                    v                    v                    v                    v
SUPABASE CLOUD   GOOGLE CALENDAR          GMAIL                TWILIO          EXTERNAL CRM
(Primary DB /    (alerts@example.com     (Owner &              (Customer &      (HubSpot OAuth2
 Source of Truth)  / OAuth2)             Escalation Alerts)    On-Call SMS)     <CREDENTIAL_ID>)
   |
   v
NEXT.JS DEMO DASHBOARD (Separate Read/Reporting App)
```

## 2. Database Integration & Engineering Decisions

1. **Supabase Node (`n8n-nodes-base.supabase`)**: Per project specification, workflows use the native n8n Supabase node (`Supabase account` `<CREDENTIAL_ID>`) rather than PostgreSQL nodes.
2. **Schema & Migrations**: [`sql/schema.sql`](../sql/schema.sql), [`sql/migrations/001_seed_apex_hvac.sql`](../sql/migrations/001_seed_apex_hvac.sql), and [`sql/migrations/002_add_crm_sync_fields.sql`](../sql/migrations/002_add_crm_sync_fields.sql) provision all 10 PostgreSQL tables with UUIDs, foreign keys, idempotency constraints, indexes, `updated_at` triggers, and per-tenant external CRM sync tracking columns.
3. **Zero External AI Credits in n8n**: All parsing, keyword safety rules, slot computation (`America/Chicago` DST via `Intl.DateTimeFormat`), and post-call summaries run deterministically in n8n nodes without paid n8n AI credits.
4. **Centralized Error Handling**: `HVAC – WF10 Centralized Error Handling` (`V71V7RSIhXwY1mUx`) is configured as `settings.errorWorkflow` on every operational workflow (`WF1`–`WF9`) and logs production failures to `api_requests` + `notifications` while emailing the configured business owner.
5. **Graceful Calendar Fallback**: `WF5` catches Google Calendar errors (`continueErrorOutput`) so customer service requests are never lost—saving the job as `pending_confirmation` and emailing office dispatch.
6. **Provider-Agnostic Voice Integration**: [`src/adapters/voice-ai-adapter.js`](../src/adapters/voice-ai-adapter.js) and [`src/adapters/voice-tool-schemas.json`](../src/adapters/voice-tool-schemas.json) expose all 9 voice tools + lifecycle hooks for Gemini + Deepgram, Vapi, and Retell without leaking database/API credentials. The voice agent never communicates directly with external CRMs.
7. **Modular External CRM Synchronization Layer**:
   - **Supabase Primary Source of Truth**: All receptionist writes persist to Supabase first; `WF5`, `WF5B`, `WF5C`, and `WF8` (skipping `wrong_number`) fire non-blocking `Execute Sub-workflow` calls (`waitForSubWorkflow: false`, `onError: 'continueRegularOutput'`) to `HVAC Demo - CRM Synchronization Engine` (`hQkjrNh4JACXHhvB`).
   - **Per-Tenant Provider Routing**: `CRM Engine` reads `businesses.crm_provider` (`hubspot`, `jobber`, `housecall_pro`, or `none`), routes HubSpot tenants to `HVAC Demo - CRM Adapter (HubSpot)` (`PoyBvDfoz7TI1XC5`), and writes `crm_contact_id` / `crm_job_id` / `crm_appointment_id`, `crm_sync_status`, `crm_last_synced_at`, and `crm_sync_error` back to Supabase.
   - **Phone-Only & Email Contact Deduplication**: `CRM Adapter (HubSpot)` uses `n8n-nodes-base.httpRequest` v4.5 with `hubspotOAuth2Api` (`<CREDENTIAL_ID>`) against HubSpot CRM v3 (`contacts/search`, `contacts`, `deals`, `meetings`) with `retryOnFail` so callers without email (phone-only) deduplicate reliably and sync Contacts, associated Deals, and associated Meetings.

## 3. Initial Demo Tenant

- **Business Name**: Apex Heating & Cooling
- **Business ID**: `11111111-1111-4111-8111-111111111101`
- **Location**: Dallas, Texas, USA (`40` configured service ZIPs, `7` service categories, `3` technicians)
- **Timezone**: `America/Chicago`
- **Operating Hours**: Mon–Fri `08:00–18:00`, Sat `09:00–14:00`, Sun `Closed`
- **External CRM (`crm_provider`)**: `hubspot`
