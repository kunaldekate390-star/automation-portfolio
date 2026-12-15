-- ============================================================================
-- TRELLANO AI SOLUTIONS — SEED DATA: APEX HEATING & COOLING (Dallas, TX)
-- Idempotent migration (safe to re-run)
-- ============================================================================

-- Demo Tenant: Apex Heating & Cooling
INSERT INTO public.businesses (
  id,
  slug,
  name,
  city,
  state,
  country,
  timezone,
  phone,
  owner_name,
  owner_phone,
  owner_email,
  emergency_phone,
  escalation_phone,
  escalation_email,
  operating_hours,
  service_area_zips,
  services,
  calendar_config,
  active
)
VALUES (
  '11111111-1111-4111-8111-111111111101',
  'apex-heating-cooling',
  'Apex Heating & Cooling',
  'Dallas',
  'TX',
  'US',
  'America/Chicago',
  '+1-214-555-0100',
  'Marcus Vance',
  '+1-214-555-0199',
  'dispatch-alerts@example.com',
  '+1-214-555-0911',
  '+1-214-555-0150',
  'escalation@example.com',
  '{
    "monday":    { "open": "08:00", "close": "18:00", "closed": false },
    "tuesday":   { "open": "08:00", "close": "18:00", "closed": false },
    "wednesday": { "open": "08:00", "close": "18:00", "closed": false },
    "thursday":  { "open": "08:00", "close": "18:00", "closed": false },
    "friday":    { "open": "08:00", "close": "18:00", "closed": false },
    "saturday":  { "open": "09:00", "close": "14:00", "closed": false },
    "sunday":    { "open": null,    "close": null,    "closed": true  }
  }'::jsonb,
  ARRAY[
    '75201','75202','75203','75204','75205','75206','75207','75208','75209','75210',
    '75211','75212','75214','75215','75218','75219','75220','75225','75228','75229',
    '75230','75231','75235','75238','75240','75243','75244','75248','75251','75252',
    '75001','75006','75019','75024','75034','75038','75062','75080','75081','75082'
  ],
  '[
    {
      "code": "ac_repair",
      "name": "AC Repair",
      "duration_minutes": 90,
      "diagnostic_fee_usd": 89,
      "estimated_price_range_usd": [150, 650],
      "estimated_revenue_usd": 325,
      "emergency_eligible": true
    },
    {
      "code": "ac_installation",
      "name": "AC Installation",
      "duration_minutes": 180,
      "diagnostic_fee_usd": 0,
      "estimated_price_range_usd": [4500, 11500],
      "estimated_revenue_usd": 6800,
      "emergency_eligible": false
    },
    {
      "code": "ac_maintenance",
      "name": "AC Maintenance",
      "duration_minutes": 60,
      "diagnostic_fee_usd": 79,
      "estimated_price_range_usd": [99, 225],
      "estimated_revenue_usd": 149,
      "emergency_eligible": false
    },
    {
      "code": "furnace_repair",
      "name": "Furnace Repair",
      "duration_minutes": 90,
      "diagnostic_fee_usd": 89,
      "estimated_price_range_usd": [175, 700],
      "estimated_revenue_usd": 360,
      "emergency_eligible": true
    },
    {
      "code": "furnace_installation",
      "name": "Furnace Installation",
      "duration_minutes": 180,
      "diagnostic_fee_usd": 0,
      "estimated_price_range_usd": [3200, 7800],
      "estimated_revenue_usd": 4900,
      "emergency_eligible": false
    },
    {
      "code": "heating_maintenance",
      "name": "Heating Maintenance",
      "duration_minutes": 60,
      "diagnostic_fee_usd": 79,
      "estimated_price_range_usd": [99, 225],
      "estimated_revenue_usd": 149,
      "emergency_eligible": false
    },
    {
      "code": "emergency_hvac",
      "name": "Emergency HVAC Service",
      "duration_minutes": 90,
      "diagnostic_fee_usd": 149,
      "estimated_price_range_usd": [225, 950],
      "estimated_revenue_usd": 495,
      "emergency_eligible": true
    }
  ]'::jsonb,
  '{
    "default_calendar_id": "primary",
    "slot_step_minutes": 60,
    "default_duration_minutes": 90,
    "buffer_minutes": 15,
    "max_options_returned": 3
  }'::jsonb,
  true
)
ON CONFLICT (id) DO NOTHING;

-- Demo Technicians (3 Dallas technicians)
INSERT INTO public.technicians (
  id, business_id, full_name, phone, email, skills, service_zips, calendar_id, weekly_availability, is_on_call, active
)
VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'David Miller',
    '+1-214-555-0111',
    'david.miller@example.com',
    ARRAY['ac_repair','ac_installation','ac_maintenance','furnace_repair','heating_maintenance','emergency_hvac'],
    ARRAY['75201','75202','75204','75205','75206','75214','75219','75225','75230','75240','75001','75080'],
    'primary',
    '{
      "monday": {"start": "08:00", "end": "18:00"},
      "tuesday": {"start": "08:00", "end": "18:00"},
      "wednesday": {"start": "08:00", "end": "18:00"},
      "thursday": {"start": "08:00", "end": "18:00"},
      "friday": {"start": "08:00", "end": "18:00"},
      "saturday": {"start": "09:00", "end": "14:00"}
    }'::jsonb,
    true,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111101',
    'Carlos Ramirez',
    '+1-214-555-0112',
    'carlos.ramirez@example.com',
    ARRAY['ac_repair','ac_maintenance','furnace_repair','furnace_installation','heating_maintenance','emergency_hvac'],
    ARRAY['75203','75207','75208','75211','75212','75215','75220','75235','75006','75019','75038','75062'],
    'primary',
    '{
      "monday": {"start": "08:00", "end": "18:00"},
      "tuesday": {"start": "08:00", "end": "18:00"},
      "wednesday": {"start": "08:00", "end": "18:00"},
      "thursday": {"start": "08:00", "end": "18:00"},
      "friday": {"start": "08:00", "end": "18:00"}
    }'::jsonb,
    false,
    true
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111101',
    'Hannah Brooks',
    '+1-214-555-0113',
    'hannah.brooks@example.com',
    ARRAY['ac_repair','ac_installation','ac_maintenance','furnace_installation','heating_maintenance'],
    ARRAY['75209','75218','75228','75229','75231','75238','75243','75244','75248','75251','75252','75024','75034','75081','75082'],
    'primary',
    '{
      "tuesday": {"start": "08:00", "end": "18:00"},
      "wednesday": {"start": "08:00", "end": "18:00"},
      "thursday": {"start": "08:00", "end": "18:00"},
      "friday": {"start": "08:00", "end": "18:00"},
      "saturday": {"start": "09:00", "end": "14:00"}
    }'::jsonb,
    false,
    true
  )
ON CONFLICT (id) DO NOTHING;

-- Demo Returning Customers (English + Spanish)
INSERT INTO public.customers (
  id, business_id, full_name, phone, email, address, city, state, zip_code, preferred_language, notes
)
VALUES
  (
    '33333333-3333-4333-8333-333333333301',
    '11111111-1111-4111-8111-111111111101',
    'John Carter',
    '+12145550141',
    'john.carter@example.com',
    '4210 Oak Lawn Ave',
    'Dallas',
    'TX',
    '75219',
    'en',
    'Carrier 3-ton condenser installed 2022; gate code #4412'
  ),
  (
    '33333333-3333-4333-8333-333333333302',
    '11111111-1111-4111-8111-111111111101',
    'Maria Gonzalez',
    '+12145550142',
    'maria.gonzalez@example.com',
    '1825 W Jefferson Blvd',
    'Dallas',
    'TX',
    '75208',
    'es',
    'Prefers Spanish communication'
  )
ON CONFLICT (id) DO NOTHING;

-- Sample Historical Completed Service Job for Returning Customer Lookup
INSERT INTO public.service_jobs (
  id, business_id, customer_id, technician_id, service_type, description, urgency, status, service_address, zip_code, estimated_revenue, idempotency_key
)
VALUES (
  '44444444-4444-4444-8444-444444444401',
  '11111111-1111-4111-8111-111111111101',
  '33333333-3333-4333-8333-333333333301',
  '22222222-2222-4222-8222-222222222201',
  'ac_maintenance',
  'Seasonal spring AC tune-up and capacitor inspection',
  'normal',
  'completed',
  '4210 Oak Lawn Ave, Dallas, TX 75219',
  '75219',
  149.00,
  'seed-job-john-carter-spring-tuneup'
)
ON CONFLICT (id) DO NOTHING;
