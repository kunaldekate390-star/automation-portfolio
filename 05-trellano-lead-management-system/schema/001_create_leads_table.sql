-- =============================================================================
-- TRELLANO AI SOLUTIONS — Stage 5 Supabase PostgreSQL Migration
-- File: supabase/migrations/001_create_leads_table.sql
--
-- Purpose:
--   Establishes `public.leads` as the persistent primary source of truth for:
--     1. Website Enquiries (`Website Enquiry`)
--     2. Founding Partner Pilot Applications (`Pilot Application`)
--     3. Discovery Call Bookings (`Discovery Call Booking`)
--
-- Security:
--   - Row-Level Security (RLS) is ENABLED and FORCED.
--   - All `anon` and `authenticated` client access is explicitly DENIED.
--   - Only the backend server using `SUPABASE_SERVICE_ROLE_KEY` may access rows.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.leads (
  lead_id          TEXT PRIMARY KEY,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  lead_type        TEXT NOT NULL CHECK (
    lead_type IN ('Website Enquiry', 'Pilot Application', 'Discovery Call Booking')
  ),
  full_name        TEXT NOT NULL DEFAULT '',
  email            TEXT NOT NULL DEFAULT '',
  phone            TEXT NOT NULL DEFAULT '',
  company_name     TEXT NOT NULL DEFAULT '',
  company_website  TEXT NOT NULL DEFAULT '',
  service_interest TEXT NOT NULL DEFAULT '',
  message          TEXT NOT NULL DEFAULT '',
  booking_event_id TEXT NOT NULL DEFAULT '',
  booking_date     TEXT NOT NULL DEFAULT '',
  booking_time     TEXT NOT NULL DEFAULT '',
  booking_timezone TEXT NOT NULL DEFAULT '',
  lead_source      TEXT NOT NULL DEFAULT '',
  booking_status   TEXT NOT NULL DEFAULT 'N/A' CHECK (
    booking_status IN ('N/A', 'Confirmed', 'Rescheduled', 'Canceled', 'Cancelled')
  ),
  email_status     TEXT NOT NULL DEFAULT 'Pending',
  follow_up_status TEXT NOT NULL DEFAULT 'New'
);

-- 1. Partial unique index on non-empty booking_event_id to guarantee booking idempotency
--    while allowing multiple non-booking leads (Website Enquiry / Pilot Application) to have ''
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_booking_event_id_unique
  ON public.leads (booking_event_id)
  WHERE booking_event_id <> '';

-- 2. Index on lower(email) for fast reschedule correlation and prospect lookup
CREATE INDEX IF NOT EXISTS idx_leads_email_lower
  ON public.leads (LOWER(email))
  WHERE email <> '';

-- 3. Index on lead_type for filtering Discovery Call Bookings vs. Pilot/Enquiry leads
CREATE INDEX IF NOT EXISTS idx_leads_lead_type
  ON public.leads (lead_type);

-- 4. Index on created_at DESC for chronological listing and placeholder window checks
CREATE INDEX IF NOT EXISTS idx_leads_created_at_desc
  ON public.leads (created_at DESC);

-- 5. Automatic updated_at timestamp maintenance trigger
CREATE OR REPLACE FUNCTION public.set_leads_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_updated_at ON public.leads;
CREATE TRIGGER trg_leads_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.set_leads_updated_at();

-- 6. Strict Row-Level Security (RLS): Deny all direct client/browser access
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.leads FROM PUBLIC;
REVOKE ALL ON TABLE public.leads FROM anon;
REVOKE ALL ON TABLE public.leads FROM authenticated;
GRANT ALL ON TABLE public.leads TO service_role;

DROP POLICY IF EXISTS "Deny all anon and authenticated client access" ON public.leads;
CREATE POLICY "Deny all anon and authenticated client access"
  ON public.leads
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);
