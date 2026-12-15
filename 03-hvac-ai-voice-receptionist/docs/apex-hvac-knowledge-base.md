# Apex Heating & Cooling — Business Knowledge Base (Dallas, TX)

> Upload this document to **Vapi Dashboard > Resources > Files** and attach it to a **Query Tool** (`business_kb_lookup`) so the AI receptionist answers company, service-area, pricing, technician, and policy questions from this verified knowledge base instead of stuffing static business details into the system prompt.

---

## 1. Company Overview

- **Business Name:** Apex Heating & Cooling
- **Service Region:** Greater Dallas Metropolitan Area, Dallas, Texas, USA
- **Timezone:** Central Time (`America/Chicago`)
- **Primary Business Phone (Demo):** `+1-214-555-0100`
- **Owner / General Manager:** Marcus Vance
- **External CRM Connected:** HubSpot (contacts, service deals, and scheduled appointments sync automatically via n8n)

---

## 2. Operating Hours

- **Monday through Friday:** 8:00 AM to 6:00 PM Central Time
- **Saturday:** 9:00 AM to 2:00 PM Central Time
- **Sunday:** Closed (emergency guidance still available; live bookings roll to Monday or next open day)

---

## 3. Approved Service Area (40 Dallas-Metro ZIP Codes)

Apex Heating & Cooling services **only** the following 40 ZIP codes in Dallas and nearby North Texas suburbs. Any ZIP code outside this list is outside our service area.

### Central, Downtown & Uptown Dallas
`75201`, `75202`, `75204`, `75205`, `75206`, `75207`, `75219`

### East Dallas, Lakewood, Lake Highlands & White Rock
`75214`, `75218`, `75228`, `75231`, `75238`

### South & West Dallas, Oak Cliff & Bishop Arts
`75203`, `75208`, `75210`, `75211`, `75212`, `75215`

### North Dallas, Preston Hollow, Park Cities & Far North Dallas
`75209`, `75220`, `75225`, `75229`, `75230`, `75235`, `75240`, `75243`, `75244`, `75248`, `75251`, `75252`

### Surrounding Dallas-Metro Suburbs
- **Addison:** `75001`
- **Carrollton:** `75006`
- **Coppell:** `75019`
- **Frisco / Plano Area:** `75024`, `75034`
- **Irving / Las Colinas:** `75038`, `75062`
- **Richardson:** `75080`, `75081`, `75082`

---

## 4. Services, Appointment Durations & Pricing Guide

All diagnostic fees and typical repair or installation ranges below are our official quoted pricing for Dallas-metro residential service. Exact final repair quotes depend on the technician's on-site inspection.

### AC Repair (`ac_repair`)
- **Service Scope:** Diagnostics and repair for air conditioners blowing warm air, frozen coils, refrigerant leaks, capacitor or compressor failures, thermostat issues, and airflow problems.
- **Appointment Duration:** 90 minutes
- **Diagnostic Fee:** $89
- **Typical Total Price Range:** $150 to $650
- **Emergency Dispatch Eligible:** Yes

### AC Installation (`ac_installation`)
- **Service Scope:** Full central AC system replacement, new unit sizing, condenser and air-handler installation.
- **Appointment Duration:** 180 minutes (3 hours)
- **Diagnostic / Estimate Fee:** $0 (free installation estimate)
- **Typical Total Price Range:** $4,500 to $11,500
- **Emergency Dispatch Eligible:** No

### AC Maintenance (`ac_maintenance`)
- **Service Scope:** Seasonal cooling tune-up, coil cleaning, refrigerant pressure check, capacitor testing, drain line flush, and filter inspection.
- **Appointment Duration:** 60 minutes
- **Diagnostic / Tune-Up Fee:** $79
- **Typical Total Price Range:** $99 to $225
- **Emergency Dispatch Eligible:** No

### Furnace Repair (`furnace_repair`)
- **Service Scope:** Heating diagnostics and repair for furnaces not igniting, pilot or igniter failures, blower motor faults, limit switches, and uneven heating.
- **Appointment Duration:** 90 minutes
- **Diagnostic Fee:** $89
- **Typical Total Price Range:** $175 to $700
- **Emergency Dispatch Eligible:** Yes

### Furnace Installation (`furnace_installation`)
- **Service Scope:** Full gas or electric furnace replacement and new heating system installation.
- **Appointment Duration:** 180 minutes (3 hours)
- **Diagnostic / Estimate Fee:** $0 (free installation estimate)
- **Typical Total Price Range:** $3,200 to $7,800
- **Emergency Dispatch Eligible:** No

### Heating Maintenance (`heating_maintenance`)
- **Service Scope:** Pre-winter furnace safety inspection, heat exchanger check, burner cleaning, carbon monoxide safety check, and airflow verification.
- **Appointment Duration:** 60 minutes
- **Diagnostic / Tune-Up Fee:** $79
- **Typical Total Price Range:** $99 to $225
- **Emergency Dispatch Eligible:** No

### Emergency HVAC Service (`emergency_hvac`)
- **Service Scope:** Priority urgent dispatch for sudden total cooling loss in extreme heat, total heating loss in freezing weather, active water leaks causing property damage, or urgent HVAC equipment failures.
- **Appointment Duration:** 90 minutes
- **Diagnostic Fee:** $149
- **Typical Total Price Range:** $225 to $950
- **Emergency Dispatch Eligible:** Yes

---

## 5. Scheduling & Calendar Policies

- **Slot Interval:** Appointments start on 60-minute boundaries within business hours.
- **Buffer Between Jobs:** 15-minute travel and wrap-up buffer between technician visits.
- **Options Offered:** The booking system checks real technician skill qualifications, ZIP coverage, Supabase appointments, and Google Calendar conflicts in `America/Chicago` and returns up to 3 open time slots.
- **Same-Day & Next-Day:** Bookings depend on live technician territory availability; closed Sundays automatically advance availability checks to Monday.
- **If Calendar Confirmation Fails:** Requests are never discarded—jobs are saved with `pending_confirmation` status and dispatched to the office team for manual confirmation.

---

## 6. Technician Roster, Skills & ZIP Territories

Apex Heating & Cooling currently operates with 3 Dallas technicians:

### 1. David Miller (Lead & On-Call Emergency Technician)
- **Schedule:** Monday–Friday 8:00 AM – 6:00 PM, Saturday 9:00 AM – 2:00 PM
- **On-Call Emergency Contact:** Yes
- **Qualified Services:** `ac_repair`, `ac_installation`, `ac_maintenance`, `furnace_repair`, `heating_maintenance`, `emergency_hvac` *(does not perform `furnace_installation`)*
- **Covered ZIP Codes:** `75201`, `75202`, `75204`, `75205`, `75206`, `75214`, `75219`, `75225`, `75230`, `75240`, `75001`, `75080`

### 2. Carlos Ramirez
- **Schedule:** Monday–Friday 8:00 AM – 6:00 PM (Off Saturday & Sunday)
- **On-Call Emergency Contact:** No
- **Qualified Services:** `ac_repair`, `ac_maintenance`, `furnace_repair`, `furnace_installation`, `heating_maintenance`, `emergency_hvac` *(does not perform `ac_installation`)*
- **Covered ZIP Codes:** `75203`, `75207`, `75208`, `75211`, `75212`, `75215`, `75220`, `75235`, `75006`, `75019`, `75038`, `75062`

### 3. Hannah Brooks
- **Schedule:** Tuesday–Friday 8:00 AM – 6:00 PM, Saturday 9:00 AM – 2:00 PM (Off Monday & Sunday)
- **On-Call Emergency Contact:** No
- **Qualified Services:** `ac_repair`, `ac_installation`, `ac_maintenance`, `furnace_installation`, `heating_maintenance` *(does not perform `furnace_repair` or `emergency_hvac`)*
- **Covered ZIP Codes:** `75209`, `75218`, `75228`, `75229`, `75231`, `75238`, `75243`, `75244`, `75248`, `75251`, `75252`, `75024`, `75034`, `75081`, `75082`

> **Important Scheduling Note:** Because skills vary by ZIP territory (for example, `furnace_repair` in Hannah Brooks's ZIPs like `75244` currently has no Monday–Sunday technician assigned), always rely on the live availability check rather than assuming coverage for every service in every ZIP.

---

## 7. Safety & Escalation Policies

### Life-Safety Emergencies (Gas Leak, CO Alarm, Smoke, Fire, Electrical Burning)
- If a caller reports **smelling gas, rotten egg odor, a suspected gas leak, carbon monoxide alarm, smoke, fire, sparks, or a burning electrical smell**:
  1. Immediately instruct the caller to **leave the building right away**.
  2. Tell them **not** to flip any light switches, electrical breakers, or HVAC equipment.
  3. Instruct them to **call 911 and their gas utility from a safe location outside**.
  4. Never claim emergency services (911) have already been contacted on their behalf; instead confirm that our on-call supervisor and owner have been alerted.
- **Languages Supported:** Immediate safety instructions are delivered in **English** or **Spanish** depending on the caller's language.

### Human Handoff & Billing/Management Escalations
- If a caller asks to speak with a human, manager, or dispatch supervisor, has a warranty/billing question, or is upset/frustrated:
  - Log the handoff request and alert the office dispatch desk before initiating transfer.

---

## 8. Customer Communication & Policies

- **Bilingual Support:** English (`en`) and Spanish (`es`). Returning customers preserve their preferred language in Supabase (`preferred_language`).
- **SMS Confirmations & Reminders:** Supports booking confirmations, appointment reminders, reschedules, cancellations, and follow-up messages in English or Spanish.
- **Rescheduling & Cancellations:** Existing appointments can be rescheduled or cancelled over the phone after verifying the customer's phone number and confirming the updated time or cancellation intent.
- **Wrong Numbers:** Wrong-number calls do not create customer profiles, jobs, or CRM records.

---

## 9. Demo Test Scenarios & Seeded Test Profiles (For Live Demo Walkthroughs)

Use these pre-seeded profiles during live client demos to show returning-customer recognition, bilingual Spanish support, and territory edge cases:

- **Returning English Customer — John Carter**
  - **Phone:** `+12145550141`
  - **Address:** `4210 Oak Lawn Ave, Dallas, TX 75219`
  - **Notes:** Carrier 3-ton condenser installed 2022; gate code `#4412`
  - **History:** Completed Spring AC Maintenance (`ac_maintenance`) with David Miller

- **Returning Spanish Customer — Maria Gonzalez**
  - **Phone:** `+12145550142`
  - **Address:** `1825 W Jefferson Blvd, Dallas, TX 75208`
  - **Preferred Language:** Spanish (`es`)

- **Great Live Demo Test Cases:**
  1. **New AC Repair Booking:** Any covered Dallas ZIP (e.g., `75219` for David Miller, `75208` for Carlos Ramirez, `75248` for Hannah Brooks) during Mon–Sat operating hours.
  2. **Outside Service Area:** `90210` or any non-listed ZIP -> politely declines without creating a booking.
  3. **No Qualified Technician Available:** Request `furnace_repair` in ZIP `75244` -> detects zero qualified techs for that skill/ZIP and offers dispatch handoff.
  4. **Gas Leak Safety Test:** Mention smelling gas -> immediate evacuation + 911 warning before webhook logging.
