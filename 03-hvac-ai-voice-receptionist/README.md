# 03 — HVAC AI Voice Receptionist & Field Service Automation

**Status:** Built & Backend/Webhook-Verified (n8n `WF1`–`WF10`, Supabase, Google Calendar & HubSpot CRM Tested; Live Vapi Voice Call Auth Re-Test Pending)  
**Primary Stack:** Vapi AI · Google Gemini 3.1 Flash Lite · Deepgram Nova-3 · n8n (`16` Workflows) · Supabase PostgreSQL · Google Calendar · HubSpot CRM · Twilio SMS · Gmail

---

## Business Problem

HVAC and field-service businesses lose bookings when calls go to voicemail during peak hours, after-hours emergencies, or busy dispatch windows. Standard answering services cannot check live technician skills/ZIP coverage, prevent double-bookings against Google Calendar, handle bilingual English/Spanish callers, or execute life-safety escalation before database writes.

## Project Overview

An end-to-end AI voice receptionist (**Elliot** for *Apex Heating & Cooling*, a seeded multi-tenant demo business in Dallas, TX) combining **Vapi AI** for real-time voice conversation with a **16-workflow n8n backend**, **10-table Supabase PostgreSQL database**, **Google Calendar** scheduling, **HubSpot CRM** synchronization, **Twilio** SMS notifications (with A2P 10DLC dev-mode safety guard), and **Gmail** dispatch/error alerting.

---

## System Architecture

```mermaid
flowchart TB
    Caller["Inbound Caller (English / Spanish)"] --> Vapi["Vapi Voice Assistant: Elliot\n(Gemini 3.1 Flash Lite + Deepgram Nova-3)"]
    Vapi -- "9 Tool Webhooks\n(X-HVAC-Auth Header Auth)" --> N8N["n8n Automation Backend (16 Workflows)"]
    Vapi -- "Server Events\n(status-update, end-of-call-report)" --> Bridge["Vapi Server Event Bridge (/hvac/vapi-events)"]
    Bridge --> WF1["WF1: Inbound Processor"]
    Bridge --> WF8["WF8: After-Call Processor"]

    N8N --> Core["WF2 Lookup | WF3 Service Area | WF4 Availability\nWF5 Book | WF5B Reschedule | WF5C Cancel"]
    N8N --> Safety["WF6 Emergency Escalation | WF7 Human Handoff\nWF9 Bilingual SMS | WF10 Centralized Error Handler"]

    Core -- "Async Non-Blocking Sub-Workflow" --> CRM["CRM Synchronization Engine"]
    WF8 -- "Async Non-Blocking Sub-Workflow" --> CRM
    CRM --> HubSpot["HubSpot Adapter (Contacts, Deals, Meetings)"]

    Core --> DB[("Supabase Cloud (10 Tables)")]
    Core --> GCal["Google Calendar (America/Chicago DST)"]
    Safety --> Gmail["Gmail Alerts"]
    Safety --> Twilio["Twilio SMS"]
```

Full architectural notes are available in [docs/architecture.md](docs/architecture.md), [docs/database-schema.md](docs/database-schema.md), and [docs/webhook-documentation.md](docs/webhook-documentation.md).

---

## Technologies Used

| Layer | Technologies |
|---|---|
| **Voice AI & Telephony** | Vapi AI (`HVAC AI RECEPTIONIST DEMO`), Google `gemini-3.1-flash-lite`, Deepgram `nova-3-general` STT, Vapi `Elliot` voice, Knowledge Base query support |
| **Workflow Orchestration** | `16` modular n8n workflows (`WF1`–`WF10`, CRM Sync Engine, HubSpot Adapter, Vapi Server Event Bridge, Phase 1 Verifier) |
| **Database** | Supabase Cloud (PostgreSQL) — `10` normalized tables with UUIDs, FKs, `updated_at` triggers, and idempotency keys |
| **Scheduling & CRM** | Google Calendar OAuth2 (`America/Chicago` timezone-aware slot checking) + HubSpot CRM v3 (`contacts`, `deals`, `meetings`) |
| **Messaging & Alerts** | Twilio SMS (EN/ES localized templates with dev-mode simulation guard) + Gmail OAuth2 (dispatch, emergency, and error alerts) |
| **Adapters & Testing** | Node.js provider-agnostic adapter (`src/adapters/voice-ai-adapter.js`), JSON tool schemas, PowerShell test suite (`tests/test-cases/test-suite.ps1`) |

---

## Important Integrations & Workflow Modules

| Module | Endpoint / Trigger | Responsibility |
|---|---|---|
| **WF1** | `POST /webhook/hvac/inbound` | Phone normalization, returning caller lookup, keyword emergency scan, `wrong_number` guard |
| **WF2** | `POST /webhook/hvac/customer-lookup` | Read-only customer, job, and appointment lookup (never creates phantom records) |
| **WF3** | `POST /webhook/hvac/check-service-area` | Validates 5-digit Dallas ZIP coverage and returns configured diagnostic fees & price ranges |
| **WF4** | `POST /webhook/hvac/check-availability` | Filters active technicians by skill/ZIP and checks Supabase + Google Calendar conflicts |
| **WF5 / 5B / 5C** | `/book-job`, `/reschedule-job`, `/cancel-job` | Idempotent booking, Google Calendar sync (with `pending_confirmation` fallback), reschedule, cancel |
| **WF6** | `POST /webhook/hvac/emergency` | Gas leak / CO / fire / electrical hazard escalation, on-call routing, emergency logging |
| **WF7** | `POST /webhook/hvac/handoff` | Logs `handoff_requests` and emails dispatch before or on failed `transferCall` |
| **WF8** | `POST /webhook/hvac/after-call` | Idempotent transcript/summary extraction, customer sync, owner email, async CRM trigger |
| **WF9** | `POST /webhook/hvac/send-sms` | Localized EN/ES SMS confirmation, reschedule, cancellation, and reminder logging/delivery |
| **WF10** | `Error Trigger` | Linked via `settings.errorWorkflow` across operational workflows; logs to `api_requests` + emails owner |
| **CRM Engine & Adapter** | `/webhook/hvac/crm-sync` + Sub-workflow | Non-blocking HubSpot Contact/Deal/Meeting sync with phone-only contact deduplication |
| **Vapi Bridge** | `POST /webhook/hvac/vapi-events` | Routes `status-update` → `WF1` and `end-of-call-report` → `WF8` |

---

## Main Functionality

- **Life-Safety First Guardrails:** Immediately instructs callers to evacuate and call 911 for suspected gas leaks, carbon monoxide alarms, smoke/fire, or burning electrical smells before waiting on downstream writes.
- **Returning Caller Recognition & Bilingual Support:** Identifies returning customers by phone number and supports seamless English and Spanish (`en`/`es`) conversations and SMS templates.
- **Zero-Hallucination Scheduling:** Never invents prices or open slots; queries live technician qualifications, business hours (`Mon–Fri 08:00–18:00`, `Sat 09:00–14:00`, closed Sunday), and Google Calendar conflicts in `America/Chicago`.
- **Graceful Degradation & Idempotency:** Duplicate webhook/booking/SMS requests are guarded by `idempotency_key`; Google Calendar errors fall back to `pending_confirmation` + dispatch email rather than dropping the lead.
- **Provider-Agnostic Voice Adapter:** Includes `src/adapters/voice-ai-adapter.js` and `src/adapters/voice-tool-schemas.json` alongside the sanitized Vapi configuration (`vapi/assistant-config.sanitized.json`).

---

## Actual Testing Status

- **Backend, Database, Webhooks & CRM (Verified):**
  - Detailed execution records are documented in [docs/testing-results.md](docs/testing-results.md).
  - Verified `WF1`–`WF10`, `CRM Synchronization Engine`, `CRM Adapter (HubSpot)`, and `Vapi Server Event Bridge` across `n8n` executions (`Exec 36–95`) covering Supabase CRUD, booking/reschedule/cancel, Google Calendar fallback, emergency detection, Spanish SMS generation, idempotency, HubSpot phone-only deduplication, and `HTTP 403` rejection on unauthenticated webhook calls via [tests/test-cases/test-suite.ps1](tests/test-cases/test-suite.ps1).
- **Live Vapi Voice Call Status (Re-Test Pending):**
  - During two initial Vapi `webCall` tests (`2026-12-14`), the assistant invoked `lookup_customer`, `check_service_area`, `check_availability`, `book_job`, `log_human_handoff`, and `transferCall`, and n8n rejected the webhook tool calls with `Authorization data is wrong!` prior to updating the Vapi tool credential bindings (`15:44Z`) and assistant configuration (`16:44Z`), while `transferCall` could not complete inside a `webCall` session.
  - Consequently, backend webhooks and Vapi event routing (`VAPI-1`) are verified individually, while a fresh end-to-end live phone call test confirming the updated `X-HVAC-Auth` custom credential across Vapi → n8n remains pending.

---

## Folder Contents

- `workflows/` — `16` sanitized n8n workflow JSON exports (UTF-8, credentials and instance IDs stripped)
- `vapi/` — Sanitized Vapi Assistant export (`assistant-config.sanitized.json`)
- `sql/` — PostgreSQL DDL (`schema.sql`) and migrations (`001_seed_apex_hvac.sql`, `002_add_crm_sync_fields.sql`)
- `src/` — Voice AI provider adapter, tool JSON schemas, timezone/safety utilities, and `configure-vapi.ps1`
- `tests/` — `14` realistic webhook test payloads and PowerShell verification suite (`test-suite.ps1`)
- `docs/` — Architecture, database schema, webhook API specs, knowledge base, setup guide, and test matrix

---

## Workflow Export & Setup Instructions

All workflow JSONs, scripts, and docs have been sanitized: n8n `credentials` blocks, `meta.instanceId`, credential IDs (`<CREDENTIAL_ID>`), personal email addresses (`alerts@example.com`), live n8n hostnames (`https://your-n8n-instance.example.com`), and live Vapi phone numbers (`+1XXXXXXXXXX`) have been replaced with placeholders.

### Setup Summary

1. **Provision Supabase:** Run [sql/schema.sql](sql/schema.sql), [sql/migrations/001_seed_apex_hvac.sql](sql/migrations/001_seed_apex_hvac.sql), and [sql/migrations/002_add_crm_sync_fields.sql](sql/migrations/002_add_crm_sync_fields.sql) in your Supabase SQL editor.
2. **Import n8n Workflows:** Import the `16` files in `workflows/`, create and bind **Supabase**, **Header Auth (`X-HVAC-Auth`)**, **Google Calendar**, **Gmail**, **Twilio**, and **HubSpot OAuth2** credentials, and link `WF10` as each workflow's Error Workflow.
3. **Configure Vapi Assistant:** Import/replicate [vapi/assistant-config.sanitized.json](vapi/assistant-config.sanitized.json), attach the `9` webhook tools + `transferCall` + `endCall`, upload [docs/apex-hvac-knowledge-base.md](docs/apex-hvac-knowledge-base.md), and apply server settings via [src/adapters/configure-vapi.ps1](src/adapters/configure-vapi.ps1).
4. **Verify:** Run [tests/test-cases/test-suite.ps1](tests/test-cases/test-suite.ps1) first without auth (verifying `HTTP 403` enforcement), then with `$env:N8N_HEADER_AUTH_NAME` and `$env:N8N_HEADER_AUTH_VALUE` set. See [docs/setup-guide.md](docs/setup-guide.md) for complete details.
