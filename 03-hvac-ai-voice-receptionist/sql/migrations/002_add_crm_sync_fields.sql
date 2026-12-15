-- ============================================================================
-- TRELLANO AI SOLUTIONS — MIGRATION 002: EXTERNAL CRM SYNC METADATA
-- Adds minimal CRM tracking columns to businesses, customers, service_jobs,
-- and appointments while preserving Supabase as the primary database.
-- Idempotent (safe to run multiple times).
-- ============================================================================

-- 1. Tenant CRM selection on businesses
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS crm_provider TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS crm_config JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_businesses_crm_provider'
  ) THEN
    ALTER TABLE public.businesses
      ADD CONSTRAINT chk_businesses_crm_provider
      CHECK (crm_provider IN ('none', 'hubspot', 'jobber', 'housecall_pro'));
  END IF;
END $$;

-- Enable HubSpot as initial CRM for Apex Heating & Cooling demo tenant
UPDATE public.businesses
SET
  crm_provider = 'hubspot',
  crm_config = crm_config || jsonb_build_object(
    'deal_pipeline', 'default',
    'deal_stage_scheduled', 'appointmentscheduled',
    'deal_stage_pending', 'qualifiedtobuy',
    'deal_stage_cancelled', 'closedlost'
  )
WHERE id = '11111111-1111-4111-8111-111111111101';

-- 2. Customers CRM sync fields
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS crm_provider TEXT,
  ADD COLUMN IF NOT EXISTS crm_contact_id TEXT,
  ADD COLUMN IF NOT EXISTS crm_sync_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS crm_last_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS crm_sync_error TEXT;

CREATE INDEX IF NOT EXISTS idx_customers_crm_sync
  ON public.customers (business_id, crm_sync_status);

CREATE INDEX IF NOT EXISTS idx_customers_crm_contact
  ON public.customers (business_id, crm_provider, crm_contact_id)
  WHERE crm_contact_id IS NOT NULL;

-- 3. Service jobs CRM sync fields
ALTER TABLE public.service_jobs
  ADD COLUMN IF NOT EXISTS crm_provider TEXT,
  ADD COLUMN IF NOT EXISTS crm_job_id TEXT,
  ADD COLUMN IF NOT EXISTS crm_sync_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS crm_last_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS crm_sync_error TEXT;

CREATE INDEX IF NOT EXISTS idx_service_jobs_crm_sync
  ON public.service_jobs (business_id, crm_sync_status);

CREATE INDEX IF NOT EXISTS idx_service_jobs_crm_job
  ON public.service_jobs (business_id, crm_provider, crm_job_id)
  WHERE crm_job_id IS NOT NULL;

-- 4. Appointments CRM sync fields
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS crm_provider TEXT,
  ADD COLUMN IF NOT EXISTS crm_appointment_id TEXT,
  ADD COLUMN IF NOT EXISTS crm_sync_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS crm_last_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS crm_sync_error TEXT;

CREATE INDEX IF NOT EXISTS idx_appointments_crm_sync
  ON public.appointments (business_id, crm_sync_status);

CREATE INDEX IF NOT EXISTS idx_appointments_crm_appt
  ON public.appointments (business_id, crm_provider, crm_appointment_id)
  WHERE crm_appointment_id IS NOT NULL;
