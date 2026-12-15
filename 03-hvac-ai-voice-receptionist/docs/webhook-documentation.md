# Webhook API Documentation

Base Production URL: `https://your-n8n-instance.example.com/webhook`  
Authentication: **Required on all webhooks** (`Header Auth account` ID `<CREDENTIAL_ID>`). Unauthenticated requests are rejected with `HTTP 403`.  
All workflows link to `HVAC – WF10 Centralized Error Handling` (`V71V7RSIhXwY1mUx`) via `settings.errorWorkflow`.

---

## Workflow Inventory & Endpoints

| Code | Workflow Name | Workflow ID | Endpoint | Active |
|---|---|---|---|---|
| Phase 1 | `HVAC – Phase 1 Supabase Verification` | `Kk0UTi3fq0dl6e3Y` | Manual Trigger | Manual |
| WF1 | `HVAC – WF1 Inbound Call Processor` | `1i1alJ6qKfqqEMgJ` | `POST /webhook/hvac/inbound` | Yes |
| WF2 | `HVAC – WF2 Customer Lookup` | `InKMqWDtxD0Q2xKS` | `POST /webhook/hvac/customer-lookup` | Yes |
| WF3 | `HVAC – WF3 Service Area Validation` | `dlEJOjVPasd6Iv5D` | `POST /webhook/hvac/check-service-area` | Yes |
| WF4 | `HVAC – WF4 Availability Check` | `AKbp82aVB01pozf9` | `POST /webhook/hvac/check-availability` | Yes |
| WF5 | `HVAC – WF5 Book Service Appointment` | `3wDu2h9WweyLrLPc` | `POST /webhook/hvac/book-job` | Yes |
| WF5B | `HVAC – WF5B Reschedule Appointment` | `Vt5yOOfIr7hcYT8g` | `POST /webhook/hvac/reschedule-job` | Yes |
| WF5C | `HVAC – WF5C Cancel Appointment` | `NoJpTuq3VtmWSAUF` | `POST /webhook/hvac/cancel-job` | Yes |
| WF6 | `HVAC – WF6 Emergency Detection` | `ormAUF8ntUfrxJCy` | `POST /webhook/hvac/emergency` | Yes |
| WF7 | `HVAC – WF7 Human Handoff` | `IYnciK1SLBvCuE0l` | `POST /webhook/hvac/handoff` | Yes |
| WF8 | `HVAC – WF8 After-Call Processor` | `gZu6xYu8ylDuXczy` | `POST /webhook/hvac/after-call` | Yes |
| WF9 | `HVAC – WF9 Customer SMS Notifications` | `sOadWBQR6jsOm7zr` | `POST /webhook/hvac/send-sms` | Yes |
| WF10 | `HVAC – WF10 Centralized Error Handling` | `V71V7RSIhXwY1mUx` | Error Trigger (`errorWorkflow`) | Yes |
| CRM Engine | `HVAC Demo - CRM Synchronization Engine` | `hQkjrNh4JACXHhvB` | `POST /webhook/hvac/crm-sync` & `Execute Workflow` | Yes |
| CRM Adapter | `HVAC Demo - CRM Adapter (HubSpot)` | `PoyBvDfoz7TI1XC5` | `Execute Workflow` (Sub-workflow) | Yes |
| Vapi Bridge | `HVAC Demo - Vapi Server Event Bridge` | `k7mQLSdIHiEW6xUg` | `POST /webhook/hvac/vapi-events` | Yes |

---

## Endpoint Specifications

### 1. WF1 — Inbound Call Processor (`POST /webhook/hvac/inbound`)
- **Required fields**: `business_id` (UUID), `call_id`, `caller_phone`
- **Optional fields**: `caller_name`, `intent`, `service_type`, `description`, `urgency`, `address`, `zip_code`, `conversation_status`, `language`
- **Behavior**: Normalizes phone, identifies customer + recent jobs, scans description/intent for emergency keywords, idempotently creates or updates `calls`, returns business hours, pricing, and routing guidance. Preserves `wrong_number` without creating a customer or job.

### 2. WF2 — Customer Lookup (`POST /webhook/hvac/customer-lookup`)
- **Required fields**: `business_id`, `caller_phone`
- **Behavior**: Read-only lookup across `customers`, `service_jobs`, and `appointments`. Never creates a customer on cache miss (`found: false`).

### 3. WF3 — Service Area Validation (`POST /webhook/hvac/check-service-area`)
- **Required fields**: `business_id`, `customer_zip` (5-digit)
- **Optional**: `service_type`
- **Behavior**: Checks `businesses.service_area_zips` and `businesses.services`; returns eligibility + configured diagnostic fees and price ranges.

### 4. WF4 — Availability Check (`POST /webhook/hvac/check-availability`)
- **Required fields**: `business_id`, `service_type`, `customer_zip`
- **Optional**: `preferred_date` (`YYYY-MM-DD`), `urgency`
- **Behavior**: Validates ZIP & service eligibility, filters active technicians by skill & ZIP coverage, checks `appointments` and Google Calendar events in `America/Chicago` (up to 7-day lookahead, skipping closed days like Sunday), returns up to 3 open slots or `no_technician_available: true` + `offer_human_assistance: true`.

### 5. WF5 — Book Service Appointment (`POST /webhook/hvac/book-job`)
- **Required fields**: `business_id`, `customer_name`, `customer_phone`, `service_type`, `service_address`, `zip_code`, `selected_date`, `selected_time`
- **Optional**: `customer_email`, `service_description`, `call_id`, `idempotency_key`, `calendar_id_override` (e.g., to test calendar failure fallback)
- **Behavior**: Checks idempotency (`idempotency_key`), verifies ZIP/tech/conflicts, upserts customer, creates Google Calendar event before confirming (`status: confirmed` & job `scheduled`). If Calendar fails, preserves the request as `pending_confirmation`, emails dispatch, and returns `pending_confirmation`. Triggers async `CRM Synchronization Engine` via `Execute CRM Sync (Confirmed)` / `Execute CRM Sync (Pending)`.

### 6. WF5B — Reschedule Appointment (`POST /webhook/hvac/reschedule-job`)
- **Required fields**: `business_id`, `appointment_id`, `selected_date`, `selected_time`
- **Optional**: `reason`
- **Behavior**: Validates conflicts against existing appointments, updates Google Calendar event start/end times, updates `appointments.status = 'rescheduled'`, and fires async `Execute CRM Sync (Reschedule)`.

### 7. WF5C — Cancel Appointment (`POST /webhook/hvac/cancel-job`)
- **Required fields**: `business_id`, `appointment_id`
- **Optional**: `reason`
- **Behavior**: Deletes Google Calendar event if linked, marks `appointments.status = 'cancelled'`, marks `service_jobs.status = 'cancelled'`, and fires async `Execute CRM Sync (Cancel)`.

### 8. WF6 — Emergency Detection (`POST /webhook/hvac/emergency`)
- **Required fields**: `business_id`, `caller_phone`, `description`
- **Optional**: `call_id`, `caller_name`, `service_address`, `zip_code`, `safety_instructions_given`, `send_real_sms`, `twilio_from`
- **Behavior**: Classifies gas leak, CO alarm, smoke/fire, and electrical burning hazards (`CRITICAL`), records `emergency_events`, finds on-call technician (`is_on_call = true`), emails escalation contact via Gmail, sends Twilio SMS only when `send_real_sms: true` + `twilio_from` is supplied (otherwise records `skipped_dev_mode`), and logs `notifications`.

### 9. WF7 — Human Handoff (`POST /webhook/hvac/handoff`)
- **Required fields**: `business_id`, `caller_phone`, `reason`
- **Optional**: `call_id`, `conversation_summary`, `urgency`, `transfer_status` (`initiated`, `completed`, `failed`)
- **Behavior**: Fetches `escalation_phone` / `owner_phone` transfer destination, emails office dispatch when urgency is `high`/`critical` or `transfer_status === 'failed'` (recording `office_notified`), and creates `handoff_requests`.

### 10. WF8 — After-Call Processor (`POST /webhook/hvac/after-call`)
- **Required fields**: `business_id`, `call_id` (or `external_call_id` / `call_uuid`), `transcript` (or `summary`)
- **Behavior**: Enforces idempotency via `calls.after_call_processed`. Extracts `service_type`, `urgency`, `booking_outcome`, `language`, email, and ZIP; syncs customer profile (unless `wrong_number`), updates/creates `calls` (`after_call_processed = true`), updates any linked `service_jobs`, sends owner email summary via Gmail (unless `notify_owner: false`), logs `notifications`, and fires async `Execute CRM Sync (After-Call)` when `wrong_number` is false.

### 11. WF9 — Customer SMS Notifications (`POST /webhook/hvac/send-sms`)
- **Required fields**: `business_id`, `customer_phone`, `notification_type` (`booking_confirmation`, `reminder`, `reschedule`, `cancellation`, `follow_up`)
- **Optional**: `customer_id`, `service_job_id`, `appointment_id`, `call_id`, `customer_name`, `service_type`, `date_label`, `time_label`, `language` (`en`|`es`), `message`, `idempotency_key`, `send_real_sms`, `twilio_from`, `status_callback`
- **Behavior**: Checks `idempotency_key` in `notifications`, renders localized EN/ES message, sends via Twilio ONLY when `send_real_sms: true` and `twilio_from` is provided (respecting US A2P 10DLC compliance in dev mode via `simulated_dev`), and logs delivery status (`sent`, `failed`, or `simulated_dev`).

### 12. CRM Synchronization Engine (`POST /webhook/hvac/crm-sync` & Sub-Workflow)
- **Required fields**: `business_id` (UUID), plus at least one of `customer_id`, `service_job_id`, or `appointment_id` (UUID)
- **Optional**: `event_type`, `call_id`, `source_workflow`
- **Behavior**: Validates input (`400` on invalid webhook input), reads `businesses.crm_provider`, skips gracefully if disabled/missing (`crm_sync_status: "skipped"` with `business_id: null` on missing tenants), loads customer/job/appointment records from Supabase, routes to the configured adapter (`hubspot` -> `PoyBvDfoz7TI1XC5`, with modular Phase 2 slots for `jobber` and `housecall_pro`), updates Supabase CRM IDs/status/timestamps, and logs to `api_requests`.

### 13. CRM Adapter — HubSpot (`PoyBvDfoz7TI1XC5`, Sub-Workflow Only)
- **Inputs**: `event_type`, `business_config`, `customer`, `service_job`, `appointment`
- **Behavior**: Searches/deduplicates HubSpot Contacts (using existing `crm_contact_id`, email, or phone number — supporting phone-only HVAC callers), creates or patches Contact, creates/updates associated Deal (`associationTypeId: 3`) with pipeline/stage mapping (`closedlost` on cancellation), and creates/updates associated Meeting (`200`/`212`) with `RESCHEDULED` / `CANCELED` state.

### 14. Vapi Server Event Bridge (`POST /webhook/hvac/vapi-events`)
- **Inputs**: Vapi Server URL `message` payloads (`status-update`, `end-of-call-report`, etc.)
- **Behavior**: Parses `message.call.id`, `message.customer.number`, `artifact.transcript`, `analysis.summary`, and `analysis.structuredData`; forwards `status-update` (`in-progress`) to `WF1` `/webhook/hvac/inbound` and `end-of-call-report` to `WF8` `/webhook/hvac/after-call` using `Header Auth account` (`<CREDENTIAL_ID>`), while fast-acknowledging non-lifecycle events (`200 { received: true, routed: "ignored" }`).
