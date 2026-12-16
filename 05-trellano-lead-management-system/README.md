# 05 — Trellano Lead Management & Multi-Form Pipeline (Custom-Coded)

**Status:** Deployed in Production (`www.trellano.com`, Cloudflare Workers; `/api/health` Verified)  
**Primary Stack:** TypeScript · React · Cloudflare Workers · Supabase PostgreSQL · Google Sheets (Apps Script) · Google Calendar · Gmail API / Nodemailer

> **No-Code Note:** This system is **100% custom-coded** in TypeScript and deployed on Cloudflare Workers—built without n8n, Make.com, or Zapier.

---

## Business Problem

Agency websites often rely on disconnected form plugins or fragile third-party connectors that drop leads when a downstream integration fails, allow duplicate booking records on webhook retries, or expose database tables to client-side tampering. Trellano AI Solutions needed a unified, code-first backend to capture **three distinct intake flows**—general website enquiries, Founding Partner Pilot applications, and discovery call bookings—while persisting reliably to PostgreSQL, syncing to Google Sheets for operations, and sending immediate confirmation and internal alert emails.

## Project Overview

A custom TypeScript backend (`server/api.ts`, `server/leadRepository.ts`, `server/supabase.ts`, `server/sheets.ts`, `server/emailService.ts`) deployed alongside the React frontend on **Cloudflare Workers** (`www.trellano.com`). It handles three intake pathways, enforces strict Supabase Row-Level Security (service-role-only access), deduplicates bookings via partial unique indexing, mirrors leads into Google Sheets (`Leads` tab via Apps Script `Code.gs`), syncs Google Calendar discovery call events, and dispatches dual-leg (prospect + internal) HTML email notifications.

---

## System Architecture

```mermaid
flowchart LR
    F1["Form 1: Website Enquiry\nPOST /api/leads/enquiry"] --> Repo["Lead Repository\n(server/leadRepository.ts)"]
    F2["Form 2: Pilot Application\nPOST /api/leads/pilot"] --> Repo
    F3["Form 3: Discovery Call Booking\nPOST /api/calendly/client-sync\nPOST /api/calendly/webhook"] --> Repo

    Repo --> SB[("Supabase PostgreSQL\npublic.leads (Forced RLS)")]
    Repo --> GS["Google Sheets Sync\n(Leads Tab via Apps Script)"]
    Repo --> GC["Google Calendar Sync\n(/api/calendar/sync)"]
    Repo --> Mail["Email Service\n(Gmail API / Nodemailer)"]

    Mail --> E1["Prospect Confirmation Email"]
    Mail --> E2["Internal Lead / Booking Alert"]
```

---

## Technologies Used

| Layer | Technologies |
|---|---|
| **Runtime & Hosting** | Cloudflare Workers (`nodejs_compat`), custom Express-to-Fetch shim (`server/workerExpressShim.ts`), TypeScript |
| **Frontend** | React 19, Vite, Tailwind CSS |
| **Primary Database** | Supabase PostgreSQL (`public.leads` table with `RLS ENABLED` + `FORCE ROW LEVEL SECURITY`) |
| **Spreadsheet Operations** | Google Sheets (`Leads` tab) via authenticated Google Apps Script Web App (`apps-script/Code.gs`) |
| **Calendar & Scheduling** | Google Calendar OAuth2 (`/api/google/oauth/*`, `/api/calendar/availability`, `/api/calendar/sync`) & Calendly sync |
| **Email Automation** | Gmail API + Nodemailer (`server/emailService.ts`, `server/emailTemplates.ts`) with retry and audit receipts |

---

## Important Integrations & Endpoints

| Flow / Endpoint | Purpose |
|---|---|
| `POST /api/leads/enquiry` | Captures Website Enquiry submissions, persists to Supabase + Google Sheets, sends prospect confirmation + internal alert |
| `POST /api/leads/pilot` | Captures Founding Partner Pilot Applications (`Pilot Application`), logs qualification fields, triggers pilot confirmation + internal alert |
| `POST /api/calendly/client-sync` & `/api/calendly/webhook` | Syncs Discovery Call bookings and reschedules/cancellations, merging pre-qualification fields (`Trade`, `Fleet`, `Need`) |
| `GET /api/calendar/availability` & `POST /api/calendar/sync` | Exposes live Google Calendar availability and event synchronization |
| `GET /api/health` | Reports runtime health for Supabase, repository storage, Calendly config, and AI Concierge readiness |

---

## Main Functionality

1. **Three Unified Intake Flows:** Handles `Website Enquiry`, `Pilot Application`, and `Discovery Call Booking` in a single normalized `public.leads` schema (`schema/001_create_leads_table.sql`).
2. **Database Security & Idempotency:**
   - Denies all `anon` and `authenticated` client access via `FORCE ROW LEVEL SECURITY` (`service_role` only).
   - Uses a partial unique index (`idx_leads_booking_event_id_unique` where `booking_event_id <> ''`) to prevent duplicate calendar bookings while allowing multiple non-booking leads.
3. **Qualification Preservation:** `mergeQualificationServiceInterest()` prevents generic calendar titles from overwriting structured lead-qualification tags (`Trade:`, `Fleet:`, `Need:`).
4. **Dual-Leg Email Delivery & Audit:** Sends both prospect confirmation and internal alert emails with per-leg delivery receipts (`sent`, `failed`, `duplicate_skipped`, `invalid_recipient`) tracked in `email_status`.

---

## Actual Testing Status

- **Live Deployment Check (`2026-12-17` against `https://www.trellano.com/api/health`):**
  - Returned `HTTP 200` (`status: "healthy"`).
  - Reported `supabase.configured: true`, `primaryDatabase.provider: "supabase-postgres"`, `primaryDatabase.permanentStorageConfigured: true` (note: live `/api/health` reported `supabase.connected: false` / `hydrated: false` at check time, so cold/lazy connection behavior should be kept in mind).
- **Schema & Code Verification:**
  - Inspected `supabase/migrations/001_create_leads_table.sql`, `server/api.ts`, `server/leadRepository.ts`, `server/emailService.ts`, `wrangler.jsonc`, and `google-apps-script/Code.gs`.
  - No synthetic test leads were submitted to production during portfolio verification to avoid polluting live business records.

---

## Screenshots

### Deployed Landing Page (`www.trellano.com`)
![Trellano Landing Page](screenshots/trellano-hero.jpg)

### Form 1 — Discovery Call Booking
![Discovery Call Booking Form](screenshots/discovery-call-booking-form.jpg)

### Form 2 — Founding Partner Pilot Application
![Founding Partner Pilot Application Form](screenshots/pilot-application-form.jpg)

### Form 3 — Operational Enquiry Form
![Operational Enquiry Form](screenshots/operational-enquiry-form.jpg)

---

## Included Artifacts & Setup

- [schema/001_create_leads_table.sql](schema/001_create_leads_table.sql) — Supabase PostgreSQL DDL, indexes, `updated_at` trigger, and RLS policies.
- [apps-script/Code.gs](apps-script/Code.gs) — Google Apps Script Web App (`doPost`) for appending/updating rows in the `Leads` sheet.
- [samples/lead-record.json](samples/lead-record.json) — Example normalized `LeadRecord` payload.

### Setup Summary

1. Run `schema/001_create_leads_table.sql` in your Supabase SQL editor and set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`.
2. Deploy `apps-script/Code.gs` as a Google Apps Script Web App with Script Properties `SPREADSHEET_ID`, `SHEET_TAB_NAME=Leads`, and `SHARED_SECRET`.
3. Configure Google OAuth / Gmail credentials and deploy the Cloudflare Worker via `npm run cf:deploy`.
