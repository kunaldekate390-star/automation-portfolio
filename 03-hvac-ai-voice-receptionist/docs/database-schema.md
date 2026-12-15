# Database Schema Documentation (Supabase Cloud PostgreSQL)

All 10 core tables live in the `public` schema, use `UUID` primary keys (`gen_random_uuid()`), enforce foreign-key relationships, isolate tenant data by `business_id`, and maintain `created_at` / `updated_at` timestamps via `public.set_updated_at()`.

Source DDL: [`sql/schema.sql`](../sql/schema.sql)  
Demo Seed: [`sql/migrations/001_seed_apex_hvac.sql`](../sql/migrations/001_seed_apex_hvac.sql)  
CRM Sync Fields Migration: [`sql/migrations/002_add_crm_sync_fields.sql`](../sql/migrations/002_add_crm_sync_fields.sql)

## Tables

| # | Table | Purpose | Key Constraints / Uniques |
|---|---|---|---|
| 1 | `businesses` | Tenant config: hours, timezone, service-area ZIPs, services & pricing, calendar config, escalation contacts | `UNIQUE (slug)` |
| 2 | `customers` | Customer profiles & language preference (`en`, `es`) | `UNIQUE (business_id, phone)`, FK -> `businesses` |
| 3 | `technicians` | Technician skills, covered ZIPs, weekly schedule, on-call flag, Google Calendar ID | FK -> `businesses` |
| 4 | `calls` | Inbound/outbound call records, intent, urgency, language, transcript, summary, `after_call_processed` | `UNIQUE (business_id, external_call_id)`, FKs -> `businesses`, `customers` |
| 5 | `service_jobs` | Service requests & CRM jobs (`pending`, `pending_confirmation`, `scheduled`, `completed`, `cancelled`) | `UNIQUE (business_id, idempotency_key)`, FKs -> `businesses`, `customers`, `technicians`, `calls` |
| 6 | `appointments` | Scheduled technician visits with `google_calendar_event_id` | `CHECK (scheduled_end > scheduled_start)`, `UNIQUE (business_id, idempotency_key)`, FKs -> `businesses`, `service_jobs`, `customers`, `technicians` |
| 7 | `notifications` | SMS & email delivery audit log (`queued`, `simulated_dev`, `sent`, `delivered`, `failed`) | `UNIQUE (business_id, idempotency_key)`, FKs -> `businesses`, `customer_id`, `service_job_id`, `appointment_id`, `call_id` |
| 8 | `emergency_events` | Critical safety events (`gas_leak`, `carbon_monoxide`, `smoke_fire`, `electrical_burning`) | FKs -> `businesses`, `calls`, `customers` |
| 9 | `handoff_requests` | Human call transfer requests, destination, and outcome tracking | FKs -> `businesses`, `calls`, `customers` |
| 10 | `api_requests` | Webhook audit log, idempotency lookup, payload/response snapshots, latency (`duration_ms`) | FK -> `businesses` |

## External CRM Synchronization Columns (Migration 002)

Added via [`sql/migrations/002_add_crm_sync_fields.sql`](../sql/migrations/002_add_crm_sync_fields.sql) without creating redundant tables:

| Table | Added Columns | Notes |
|---|---|---|
| `businesses` | `crm_provider`, `crm_config` | `CHECK (crm_provider IN ('none', 'hubspot', 'jobber', 'housecall_pro'))`; Apex seeded with `'hubspot'` and deal pipeline/stage config |
| `customers` | `crm_provider`, `crm_contact_id`, `crm_sync_status`, `crm_last_synced_at`, `crm_sync_error` | Partial index on `(business_id, crm_provider, crm_contact_id)` |
| `service_jobs` | `crm_provider`, `crm_job_id`, `crm_sync_status`, `crm_last_synced_at`, `crm_sync_error` | Partial index on `(business_id, crm_provider, crm_job_id)` |
| `appointments` | `crm_provider`, `crm_appointment_id`, `crm_sync_status`, `crm_last_synced_at`, `crm_sync_error` | Partial index on `(business_id, crm_provider, crm_appointment_id)` |
