# Kunal Dekate — Automation & AI Workflow Engineering Portfolio

**Automation Developer | AI Workflow Engineer**

I design and build production-oriented business process automations, AI agent pipelines, webhook backends, and voice AI systems using **n8n**, **Make.com**, **Vapi AI**, **LLMs (OpenAI, Gemini, Ollama)**, **REST APIs**, and **CRM/database integrations**.

This repository contains sanitized workflow exports, system architecture diagrams, SQL schemas, test suites, screenshots, and walkthrough recordings for projects ready for technical review.

---

## Professional Positioning

My work focuses on turning manual, error-prone operational processes into deterministic, observable automations:

- **Security & Reliability First:** SSRF URL validation, webhook header authentication (`HTTP 403` enforcement), idempotency keys against duplicate bookings/alerts, graceful degradation (`pending_confirmation` fallbacks), and centralized error-handling workflows.
- **Practical AI Integration:** Pairing LLMs (local **Ollama** models, **OpenAI**, and **Google Gemini**) with structured output parsers, vector retrieval (**Pinecone**), deterministic business rules, and strict anti-hallucination guardrails.
- **End-to-End System Wiring:** Connecting voice agents, intake forms, and webhooks to operational data stores (**Supabase PostgreSQL**, **Google Sheets**), scheduling (**Google Calendar**), CRMs (**HubSpot**), and notifications (**Slack**, **Gmail**, **Twilio**).

---

## Core Skills

- **Automation Platforms:** n8n, Make.com, Workflow Automation, Business Process Automation
- **AI & Voice Systems:** AI Agents, Vapi AI, Ollama, OpenAI, Google Gemini, Deepgram, Pinecone, Firecrawl
- **APIs, Data & CRM:** APIs and Webhooks, CRM Automation (HubSpot), Supabase / PostgreSQL, Google Sheets, Google Calendar
- **Messaging & Notifications:** Slack (Block Kit & Interactive Webhooks), Gmail, Twilio SMS
- **Engineering & Testing:** JavaScript (Node.js / n8n Code nodes), SQL migrations, PowerShell API verification suites

---

## Featured Projects

### 1. [Lead Qualifying and Routing Workflow](01-lead-qualifying-and-routing/)
**Status:** Built & Tested | **Stack:** n8n, Ollama, LangChain AI Agent, Google Sheets, Slack, Gmail, JavaScript

Dual-intake real estate lead pipeline (n8n Form + external `POST` webhook) that scores inquiries (`1–100`) using a local Ollama model with a Structured Output Parser and routes leads into tier-specific operational flows: first-to-claim Slack interactive alerts for **HOT** leads, availability-checked agent assignment for **WARM** leads, and automated Gmail nurture for **COLD** leads, backed by a centralized error trigger.

### 2. [HVAC AI Voice Receptionist & Field Service Automation](03-hvac-ai-voice-receptionist/)
**Status:** Built & Backend/Webhook-Verified (Live Voice Auth Re-Test Pending) | **Stack:** Vapi AI, Gemini 3.1 Flash Lite, Deepgram Nova-3, n8n (`16` workflows), Supabase, Google Calendar, HubSpot CRM, Twilio, Gmail

Full-stack AI voice receptionist (**Elliot**) integrated with `16` modular n8n workflows, a `10`-table Supabase PostgreSQL schema, `America/Chicago` Google Calendar conflict checking, asynchronous HubSpot Contact/Deal/Meeting sync, bilingual English/Spanish support, and life-safety gas/CO/fire emergency escalation.

### 3. [Competitor Intelligence Report Generator](02-competitor-intelligence-report-generator/)
**Status:** Built & Published in n8n (Target Environment PDF/Vector Credentials Required) | **Stack:** n8n, OpenAI Multi-Agent Pipeline, Firecrawl, Pinecone, HTML-to-PDF, Gmail, Google Sheets

Form-triggered `27`-node multi-agent research workflow (**scrape → analyze → strategize**) protected by SSRF URL validation and output quality gates (`>=1,500` chars, required headings, source separation of Evidence vs. Inference). Generates styled PDF reports delivered via Gmail and logged to Google Sheets.

### 4. [Trellano Lead Management & Multi-Form Pipeline](05-trellano-lead-management-system/)
**Status:** Deployed & Tested (`www.trellano.com`) | **Stack:** TypeScript, Cloudflare Workers, Supabase PostgreSQL, Google Sheets (Apps Script), Google Calendar, Gmail API

Custom-coded (`zero` no-code tools) backend handling Website Enquiries, Pilot Applications, and Discovery Call Bookings with forced Supabase RLS, partial-unique booking idempotency, Google Sheets mirroring, and dual-leg Gmail notifications.

### 5. [Trellano AI Voice & Chat Receptionist](06-trellano-ai-voice-chat-assistant/)
**Status:** Deployed & Tested (`www.trellano.com`) | **Stack:** TypeScript, Cloudflare Workers WebSockets, Deepgram Voice Agent, Google Gemini, Google Calendar, Supabase, Google Sheets

Custom-coded real-time AI Voice + Chat receptionist sharing a grounded JSON knowledge base, server-side tool execution, live Google Calendar slot lookup/booking, and HMAC-SHA256-signed Google Apps Script persistence.

---

## Project Index

| # | Project | Core Technologies | Status | Folder |
|---|---|---|---|---|
| 01 | **Lead Qualifying and Routing Workflow** | n8n, Ollama, Google Sheets, Slack, Gmail | Built & Tested | [01-lead-qualifying-and-routing/](01-lead-qualifying-and-routing/) |
| 02 | **Competitor Intelligence Report Generator** | n8n, OpenAI, Firecrawl, Pinecone, PDF, Gmail, Sheets | Built & Published in n8n | [02-competitor-intelligence-report-generator/](02-competitor-intelligence-report-generator/) |
| 03 | **HVAC AI Voice Receptionist & Field Service Automation** | Vapi AI, n8n (`16` workflows), Supabase, Google Calendar, HubSpot, Twilio, Gmail | Backend Verified; Live Call Re-Test Pending | [03-hvac-ai-voice-receptionist/](03-hvac-ai-voice-receptionist/) |
| 04 | **Multi-Agent Business Model Canvas Generator** | n8n (`10` AI Agents), OpenRouter, JavaScript, HTML Export | Built & Tested (`ID#495`) | [04-multi-agent-bmc-generator/](04-multi-agent-bmc-generator/) |
| 05 | **Trellano Lead Management & Multi-Form Pipeline** | TypeScript, Cloudflare Workers, Supabase, Google Sheets, Gmail API | Deployed & Tested (`www.trellano.com`) | [05-trellano-lead-management-system/](05-trellano-lead-management-system/) |
| 06 | **Trellano AI Voice & Chat Receptionist** | TypeScript, Cloudflare Workers, Deepgram Voice Agent, Gemini, Google Calendar | Deployed & Tested (`www.trellano.com`) | [06-trellano-ai-voice-chat-assistant/](06-trellano-ai-voice-chat-assistant/) |

*Additional projects (including Make.com Content Intake & Approval and Client Onboarding Automation) are queued to be added in upcoming updates once their source exports and evidence are packaged.*

---

## Tools and Technologies

| Category | Tools |
|---|---|
| **Orchestration & Runtime** | n8n, Make.com, Cloudflare Workers, TypeScript, React, Google Apps Script |
| **Voice & LLMs** | Vapi AI, Deepgram Voice Agent (`nova-3-general`, `flux-cole-en`), Ollama, OpenRouter, OpenAI (`gpt-5.1`, `gpt-4.1`, `gpt-4o`, `text-embedding-3-large`), Google Gemini (`gemini-4-hydrogen`, `gemini-3.1-flash-lite`, `gemini-2.5-flash`) |
| **Data & Vector Stores** | Supabase (PostgreSQL), Google Sheets, Pinecone |
| **CRM, Calendar & Scraping** | HubSpot CRM v3, Google Calendar, Firecrawl, HTML-to-CSS-to-PDF |
| **Comms & Alerts** | Slack, Gmail, Twilio SMS |
| **Scripting & Verification** | JavaScript (n8n Code nodes & Node.js adapters), SQL, PowerShell |

---

## Security & Sanitization Note

All workflow JSON files, scripts, and configuration exports in this repository have been sanitized before publication. OAuth tokens, API keys, webhook secrets, n8n `credentials` blocks, `meta.instanceId` values, personal alert addresses, and private instance URLs have been stripped or replaced with placeholders.

---

## Contact

- **Name:** Kunal Dekate
- **Role:** Automation Developer | AI Workflow Engineer
- **Email:** kunaldekate390@gmail.com
