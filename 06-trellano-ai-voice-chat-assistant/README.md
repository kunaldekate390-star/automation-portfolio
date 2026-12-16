# 06 — Trellano AI Voice & Chat Receptionist (Custom-Coded)

**Status:** Deployed & Tested in Production (`www.trellano.com`)  
**Primary Stack:** TypeScript · React · Cloudflare Workers WebSockets · Deepgram Voice Agent · Google Gemini · Google Calendar · Supabase · Google Sheets (HMAC-Signed Apps Script)

> **No-Code Note:** This assistant is **100% custom-coded** in TypeScript and deployed on Cloudflare Workers—built without n8n, Make.com, or Vapi.

---

## Business Problem

Website visitors often want immediate answers about service scope, CRM integrations, or onboarding timelines—and want to book, reschedule, or check a consultation slot right inside the conversation without navigating separate pages or waiting on slow multi-hop webhooks.

## Project Overview

A real-time, dual-mode **AI Voice + Text Chat Receptionist** embedded into `www.trellano.com`. Both **Live Voice Mode** (streaming bidirectional audio via a Cloudflare Worker WebSocket proxy to **Deepgram Voice Agent** + **Gemini 2.5 Flash**) and **Text Chat Mode** (powered by **Google Gemini** with automatic model fallback) share the same grounded knowledge base (`knowledge/*.json`), server-side tool execution (`tools.ts`), live Google Calendar slot lookup, and HMAC-SHA256-authenticated appointment persistence into **Supabase** and **Google Sheets**.

---

## System Architecture

```mermaid
flowchart TB
    User["Website Visitor\n(Text Chat or Live Mic Voice)"] --> UI["React Concierge Widget\n(Chat Bubbles, Slot Cards, Voice Orb)"]

    UI -- "POST /api/concierge/chat" --> Chat["Gemini Chat Service\n(gemini-4-hydrogen + fallback chain)"]
    UI -- "WS /api/concierge/voice/ws" --> Voice["Deepgram Voice Agent Proxy\n(wss://agent.deepgram.com/v1/agent/converse\n+ gemini-2.5-flash + flux-cole-en)"]

    Chat --> Tools["Shared Concierge Tool Executor\n(server/concierge/tools.ts)"]
    Voice --> Tools

    Tools --> KB["Grounded Knowledge Base\n(company, services, faq, qualification)"]
    Tools --> Adapter["Booking Adapter\n(HMAC-SHA256 Signed Requests)"]

    Adapter --> GAS["Google Apps Script (ConciergeBooking.gs)"]
    GAS --> GCal["Google Calendar (Freebusy + Events, sendUpdates: none)"]
    GAS --> GSheet["Google Sheets (20-Column Leads Tab)"]
    Adapter --> SB[("Supabase PostgreSQL\npublic.leads")]
```

---

## Technologies Used

| Layer | Technologies |
|---|---|
| **Live Voice Pipeline** | Cloudflare Workers `WebSocketPair` proxy → Deepgram Voice Agent (`wss://agent.deepgram.com/v1/agent/converse`), `flux-cole-en` voice, `gemini-2.5-flash` think model |
| **Text Chat Pipeline** | `@google/genai` (`gemini-4-hydrogen` primary with `gemini-3.1-flash-lite`, `gemini-2.5-flash`, `gemini-2.5-flash-lite` fallbacks) |
| **Knowledge Grounding** | Structured JSON knowledge files (`company.json`, `services.json`, `faq.json`, `qualification.json`) |
| **Scheduling & Persistence** | Google Calendar (`Freebusy` + `Events`), Google Sheets (`20`-column `Leads` tab), Supabase PostgreSQL (`public.leads`) |
| **Security & Controls** | HMAC-SHA256 signed Apps Script envelopes (5-minute timestamp skew + nonce replay cache), per-route rate limiters, strict email/field validation |
| **Frontend UI** | React 19, custom Voice Orb & Dynamic Island (`ConciergeWidget`, `ConciergeVoiceStage`, `ConciergeBookingSlotsCard`, `ConciergeBookingConfirmationCard`) |

---

## Important Integrations & API Routes

| Endpoint | Purpose |
|---|---|
| `GET /api/concierge/config` | Returns non-sensitive assistant capabilities, voice readiness, booking settings, and suggested prompts |
| `WS /api/concierge/voice/ws` | Real-time WebSocket bridge between browser audio and Deepgram Voice Agent with server-side tool execution |
| `POST /api/concierge/chat` | Executes multi-turn Gemini conversation with tool calls (`get_services`, availability, booking) and structured action cards |
| `POST /api/concierge/availability` | Fetches live open 30-minute consultation slots from Google Calendar (`4h` min notice, `21d` horizon, `15m` buffer) |
| `POST /api/concierge/book` | Books a slot on Google Calendar (without sending automated email invites) and logs the lead to Supabase + Google Sheets |
| `POST /api/concierge/appointments/lookup` & `/update` | Lets visitors look up, reschedule, or cancel existing appointments |

---

## Main Functionality

1. **Zero-Delay Voice & Chat Modes:** Visitors can talk live in Voice Mode or type in Chat Mode using the same conversation context, knowledge base, and booking tools.
2. **Support & Qualification Guidance:** Answers questions about Trellano's services (*AI Inbound Receptionist*, *Lead Reactivation*, *Speed-to-Lead*), supported CRMs (*ServiceTitan*, *Housecall Pro*, *Jobber*, *FieldEdge*), and pricing/timelines strictly from grounded JSON data.
3. **Interactive Appointment Booking & Logging:** Checks real-time Google Calendar availability, renders interactive slot selection cards, creates the calendar event (`sendUpdates: 'none'`), and records 20 structured fields (including conversation summary, industry, CRM, timezone, and calendar event ID) to Supabase and Google Sheets.

---

## Actual Testing Status

- **Production Status:** Deployed, tested, and working on `https://www.trellano.com` across both **Live Voice Mode** (`/api/concierge/voice/ws` Deepgram Voice Agent + Gemini 2.5 Flash) and **Text Chat Mode** (`/api/concierge/chat`), including knowledge-base Q&A, live Google Calendar slot lookup/booking, and Supabase + Google Sheets logging.
- **Live Endpoint Verification (`2026-12-17` against `https://www.trellano.com`):**
  - `GET /api/concierge/config` returned `HTTP 200` with `configured: true`, `textModel: "gemini-4-hydrogen"`, `voiceMode: "deepgram_voice_agent"`, `voiceConfigured: true`, `voiceLlmModel: "gemini-2.5-flash"`, `bookingMode: "production"`, and `availabilitySource: "google_calendar"` (saved in [samples/concierge-config-response.json](samples/concierge-config-response.json)).
  - `POST /api/concierge/chat` with `"What automation services does Trellano offer?"` returned `HTTP 200` and executed the `get_services` tool (`status: "completed"`, saved in [samples/concierge-chat-response.json](samples/concierge-chat-response.json)).
- **Evidence Note:** Live UI screenshot and captured production API responses are included; screen-recorded voice/booking test walkthroughs are not yet uploaded to this repository.

---

## Screenshots

### Live AI Voice & Chat Concierge Widget (`www.trellano.com`)
![Trellano AI Voice and Chat Concierge](screenshots/concierge-voice-chat-ui.jpg)

---

## Included Artifacts & Setup

- [apps-script/ConciergeBooking.gs](apps-script/ConciergeBooking.gs) — HMAC-SHA256-authenticated Google Apps Script adapter for Google Calendar `Freebusy`/events and 20-column Google Sheets logging.
- `knowledge/` — Grounded JSON knowledge base (`company.json`, `services.json`, `faq.json`, `qualification.json`).
- [samples/concierge-config-response.json](samples/concierge-config-response.json) & [samples/concierge-chat-response.json](samples/concierge-chat-response.json) — Live responses captured from `www.trellano.com`.
