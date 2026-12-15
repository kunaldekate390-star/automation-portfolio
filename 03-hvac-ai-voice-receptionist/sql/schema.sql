-- ============================================================================
-- TRELLANO AI SOLUTIONS — HVAC AI RECEPTIONIST & FIELD SERVICE AUTOMATION
-- Phase 1 Database Schema (Supabase Cloud PostgreSQL)
-- Safe to run multiple times (idempotent CREATE IF NOT EXISTS / OR REPLACE)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 1. businesses
-- Multi-tenant HVAC business configuration (operating hours, ZIPs, pricing, escalation)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'US',
  timezone TEXT NOT NULL DEFAULT 'America/Chicago',
  phone TEXT NOT NULL,
  owner_name TEXT,
  owner_phone TEXT,
  owner_email TEXT,
  emergency_phone TEXT,
  escalation_phone TEXT,
  escalation_email TEXT,
  operating_hours JSONB NOT NULL DEFAULT '{}'::jsonb,
  service_area_zips TEXT[] NOT NULL DEFAULT '{}',
  services JSONB NOT NULL DEFAULT '[]'::jsonb,
  calendar_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_businesses_active ON public.businesses (active);

DROP TRIGGER IF EXISTS trg_businesses_updated_at ON public.businesses;
CREATE TRIGGER trg_businesses_updated_at
  BEFORE UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. customers
-- Tenant-scoped customer records with phone uniqueness & language preference
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  full_name TEXT,
  phone TEXT NOT NULL,
  email TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  zip_code TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_customers_business_phone UNIQUE (business_id, phone)
);

CREATE INDEX IF NOT EXISTS idx_customers_business_id ON public.customers (business_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers (phone);
CREATE INDEX IF NOT EXISTS idx_customers_zip_code ON public.customers (zip_code);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. technicians
-- Tenant-scoped technicians, skills, ZIP coverage, availability & calendar mapping
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.technicians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  skills TEXT[] NOT NULL DEFAULT '{}',
  service_zips TEXT[] NOT NULL DEFAULT '{}',
  calendar_id TEXT DEFAULT 'primary',
  weekly_availability JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_on_call BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_technicians_business_active ON public.technicians (business_id, active);
CREATE INDEX IF NOT EXISTS idx_technicians_on_call ON public.technicians (business_id, is_on_call);

DROP TRIGGER IF EXISTS trg_technicians_updated_at ON public.technicians;
CREATE TRIGGER trg_technicians_updated_at
  BEFORE UPDATE ON public.technicians
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. calls
-- Voice AI call lifecycle, transcripts, summaries & idempotent after-call state
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  external_call_id TEXT NOT NULL,
  caller_phone TEXT NOT NULL,
  caller_name TEXT,
  intent TEXT,
  service_type TEXT,
  urgency TEXT NOT NULL DEFAULT 'normal',
  language TEXT NOT NULL DEFAULT 'en',
  conversation_status TEXT NOT NULL DEFAULT 'in_progress',
  booking_outcome TEXT,
  transcript TEXT,
  summary TEXT,
  after_call_processed BOOLEAN NOT NULL DEFAULT false,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_calls_business_external_id UNIQUE (business_id, external_call_id)
);

CREATE INDEX IF NOT EXISTS idx_calls_business_started ON public.calls (business_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_calls_caller_phone ON public.calls (business_id, caller_phone);
CREATE INDEX IF NOT EXISTS idx_calls_status ON public.calls (business_id, conversation_status);

DROP TRIGGER IF EXISTS trg_calls_updated_at ON public.calls;
CREATE TRIGGER trg_calls_updated_at
  BEFORE UPDATE ON public.calls
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. service_jobs
-- Field service requests & CRM job records (supports pending_confirmation fallback)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  technician_id UUID REFERENCES public.technicians(id) ON DELETE SET NULL,
  call_id UUID REFERENCES public.calls(id) ON DELETE SET NULL,
  service_type TEXT NOT NULL,
  description TEXT,
  urgency TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'pending',
  service_address TEXT,
  zip_code TEXT,
  estimated_revenue NUMERIC(10, 2) NOT NULL DEFAULT 0,
  idempotency_key TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_service_jobs_idempotency UNIQUE (business_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_service_jobs_business_status ON public.service_jobs (business_id, status);
CREATE INDEX IF NOT EXISTS idx_service_jobs_customer_id ON public.service_jobs (customer_id);
CREATE INDEX IF NOT EXISTS idx_service_jobs_technician_id ON public.service_jobs (technician_id);

DROP TRIGGER IF EXISTS trg_service_jobs_updated_at ON public.service_jobs;
CREATE TRIGGER trg_service_jobs_updated_at
  BEFORE UPDATE ON public.service_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. appointments
-- Scheduled technician visits linked to Google Calendar events
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  service_job_id UUID NOT NULL REFERENCES public.service_jobs(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  technician_id UUID REFERENCES public.technicians(id) ON DELETE SET NULL,
  scheduled_start TIMESTAMPTZ NOT NULL,
  scheduled_end TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'America/Chicago',
  status TEXT NOT NULL DEFAULT 'confirmed',
  google_calendar_event_id TEXT,
  google_calendar_id TEXT,
  idempotency_key TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_appointments_time_order CHECK (scheduled_end > scheduled_start),
  CONSTRAINT uq_appointments_idempotency UNIQUE (business_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_appointments_business_window
  ON public.appointments (business_id, scheduled_start, scheduled_end);
CREATE INDEX IF NOT EXISTS idx_appointments_tech_window
  ON public.appointments (technician_id, scheduled_start, scheduled_end);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON public.appointments (business_id, status);

DROP TRIGGER IF EXISTS trg_appointments_updated_at ON public.appointments;
CREATE TRIGGER trg_appointments_updated_at
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. notifications
-- SMS & email audit log with delivery tracking & idempotency
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  service_job_id UUID REFERENCES public.service_jobs(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  call_id UUID REFERENCES public.calls(id) ON DELETE SET NULL,
  channel TEXT NOT NULL,
  notification_type TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  provider TEXT,
  provider_message_id TEXT,
  error_message TEXT,
  idempotency_key TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_notifications_idempotency UNIQUE (business_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_notifications_business_created
  ON public.notifications (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_status ON public.notifications (business_id, status);

DROP TRIGGER IF EXISTS trg_notifications_updated_at ON public.notifications;
CREATE TRIGGER trg_notifications_updated_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. emergency_events
-- Critical safety escalations (gas leak, CO alarm, smoke/fire, electrical burning)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.emergency_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  call_id UUID REFERENCES public.calls(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  caller_phone TEXT,
  service_address TEXT,
  zip_code TEXT,
  emergency_type TEXT NOT NULL,
  urgency TEXT NOT NULL DEFAULT 'CRITICAL',
  detected_keywords TEXT[] NOT NULL DEFAULT '{}',
  safety_instructions_given BOOLEAN NOT NULL DEFAULT false,
  on_call_contact_name TEXT,
  on_call_contact_phone TEXT,
  on_call_contact_email TEXT,
  sms_status TEXT NOT NULL DEFAULT 'pending',
  email_status TEXT NOT NULL DEFAULT 'pending',
  status TEXT NOT NULL DEFAULT 'escalated',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_emergency_events_business_created
  ON public.emergency_events (business_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_emergency_events_updated_at ON public.emergency_events;
CREATE TRIGGER trg_emergency_events_updated_at
  BEFORE UPDATE ON public.emergency_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. handoff_requests
-- Human transfer coordination records
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.handoff_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  call_id UUID REFERENCES public.calls(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  caller_phone TEXT NOT NULL,
  reason TEXT NOT NULL,
  conversation_summary TEXT,
  urgency TEXT NOT NULL DEFAULT 'normal',
  transfer_destination TEXT,
  transfer_status TEXT NOT NULL DEFAULT 'initiated',
  office_notified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_handoff_requests_business_created
  ON public.handoff_requests (business_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_handoff_requests_updated_at ON public.handoff_requests;
CREATE TRIGGER trg_handoff_requests_updated_at
  BEFORE UPDATE ON public.handoff_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. api_requests
-- Webhook audit trail, idempotency, latency, and error diagnostics
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.api_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID REFERENCES public.businesses(id) ON DELETE SET NULL,
  workflow_name TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  http_method TEXT NOT NULL DEFAULT 'POST',
  idempotency_key TEXT,
  request_id TEXT,
  status_code INTEGER,
  request_payload JSONB,
  response_payload JSONB,
  error_message TEXT,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_requests_created ON public.api_requests (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_requests_endpoint ON public.api_requests (endpoint, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_requests_idempotency ON public.api_requests (endpoint, idempotency_key);
