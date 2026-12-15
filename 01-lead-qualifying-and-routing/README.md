# 01 — Lead Qualifying and Routing Workflow

**Status:** Built & Tested (Workflow JSON, Editor Screenshot, and Demo Recording Verified)  
**Primary Stack:** n8n · Ollama · LangChain AI Agent · Google Sheets · Slack · Gmail · JavaScript

---

## Business Problem

Real estate teams receive inbound property inquiries from multiple channels (web forms and external lead platforms). When triage is manual:

- High-intent buyers wait too long for an initial response.
- Sales agents spend equal effort on exploratory inquiries and ready-to-buy prospects.
- Leads get routed to agents who are already busy or offline.
- Follow-up and lead ownership tracking become inconsistent across spreadsheets and chat.

## Project Overview

An AI-powered lead qualification and routing automation built in **n8n** (`34` nodes). The workflow normalizes leads from both an n8n Form and an external `POST` webhook, analyzes each inquiry with an **Ollama**-backed LangChain AI Agent and Structured Output Parser, scores the lead from `1–100`, classifies it as `HOT`, `WARM`, or `COLD`, and executes a tailored routing and notification strategy for each tier.

---

## Workflow Architecture

```mermaid
flowchart LR
    A["n8n Form - Lead Capture"] --> B["Normalize Form Data"]
    C["Webhook POST /real-estate-lead"] --> D["Normalize Webhook Data"]
    B --> E["Merge All Leads"]
    D --> E
    E --> F["AI Lead Qualifier (Ollama + Structured Output Parser)"]
    F --> G{"Route by Lead Classification"}

    G -- "HOT (80-100)" --> H1["Append to Hot Leads Sheet"]
    H1 --> H2["Read Latest Row (Sort & Limit)"]
    H2 --> H3["Slack Lead Assignment (Claim / Pass Buttons)"]

    G -- "WARM (50-79)" --> W1["Read Agent List Sheet (Filter Active)"]
    W1 --> W2["Update Agent Assignment & Append Warm Leads"]
    W2 --> W3["Send Lead Acknowledgement & Agent Email (Gmail)"]

    G -- "COLD (<50)" --> C1["Append to Cold Leads Sheet"]
    C1 --> C2["Send Nurture Email (Gmail)"]

    S["Webhook POST /lead_claimed"] --> S1["Code in JavaScript (Parse Slack Payload)"]
    S1 --> S2["Update Lead & Lookup Sheet Row"]
    S2 --> S3["Send Hot Lead Confirmation Email (Gmail)"]

    ERR["On Error Trigger"] --> E1["Set Error Message"]
    E1 --> E2["Slack & Gmail Error Alerts"]
```

---

## Technologies Used

| Component | Role in Workflow |
|---|---|
| **n8n** | Core orchestration (`34` nodes across intake, qualification, routing, callbacks, and error handling) |
| **Ollama Chat Model** | Local LLM backing the `AI Lead Qualifier` LangChain Agent |
| **Structured Output Parser** | Enforces deterministic JSON fields (`lead_intent`, `property_type`, `budget_extracted`, `preferred_location`, `timeline`, `lead_score`, `classification`) |
| **Google Sheets** | Persistent storage for `Hot Leads`, `Warm Leads`, `Cold Leads`, `all_leads_sheet`, and `Agent_List` availability tracking |
| **Slack (Incoming Webhook + Interactive Payload + Bot)** | Posts Block Kit HOT buyer alerts with `Claim Lead` / `Pass` actions and error notifications |
| **Gmail** | Sends HTML acknowledgements/nurture emails to leads, assignment alerts to agents, and failure alerts |
| **JavaScript (`Code` node)** | Parses stringified Slack interactive payloads (`item.json.body.payload`) to extract row number and claiming agent |

---

## Important Integrations

- **Dual Lead Intake:**
  - `n8n Form - Lead Capture`: Captures `fullName`, `email`, `phone`, and `inquiry`.
  - `Webhook - External Platforms`: Accepts `POST` requests at `/webhook/real-estate-lead` (see [samples/webhook-payload.json](samples/webhook-payload.json)).
- **Slack First-to-Claim Callback:**
  - Interactive Slack buttons call `POST /webhook/lead_claimed`.
  - `Code in JavaScript` parses `body.payload`, extracts `actions[0].value` (`row_number`) and `user.name` (`agent_name`), updates `all_leads_sheet`, and triggers the follow-up email.
- **Centralized Error Path:**
  - `On Error` formats the workflow name and execution URL via `Set message`, then notifies both Slack (`Send a message`) and Gmail (`Send a message1`).

---

## Main Functionality

1. **Input Normalization:** Unifies form and webhook payloads into a common schema tagged by source (`n8n Form` vs. `External Platform`).
2. **AI Qualification & Scoring:** Extracts intent (`buying`, `selling`, `renting`, `investing`), property type (`Plot`, `Flat/Apartment`, `Row House`, `Commercial Space`, `Villa`, or `Not Specified`), budget, location, and timeline, then assigns a `1–100` score.
3. **Score-Based Classification & Routing:**
   - **HOT (`80–100`):** Appends to Google Sheets, fetches the latest row, and fires a Slack Block Kit alert (`Claim Lead` / `Pass`) so the fastest responding agent claims ownership.
   - **WARM (`50–79`):** Reads `Agent_List`, skips agents marked `Busy` or `Offline`, assigns an `Active` agent, updates the sheet, emails the prospect, and notifies the assigned agent.
   - **COLD (`<50`):** Logs the inquiry in the Cold Leads sheet and sends an automated HTML nurture response via Gmail.

---

## Actual Testing Status

- **Status:** Built and tested in a local n8n instance.
- **Evidence included in this folder:**
  - Full workflow canvas screenshot: [screenshots/workflow-canvas.png](screenshots/workflow-canvas.png)
  - Screen-recorded execution walkthrough: [demo/lead-routing-demo.mp4](demo/lead-routing-demo.mp4) (`22.9 MB`)
  - Sanitized workflow export: [workflow/lead-routing-workflow.sanitized.json](workflow/lead-routing-workflow.sanitized.json) (`34` nodes, valid JSON)

---

## Screenshots

![Lead Routing Workflow Canvas](screenshots/workflow-canvas.png)

*Demo walkthrough video:* [demo/lead-routing-demo.mp4](demo/lead-routing-demo.mp4)

---

## Workflow Export & Setup Instructions

The exported workflow in [workflow/lead-routing-workflow.sanitized.json](workflow/lead-routing-workflow.sanitized.json) has been sanitized: credential bindings, `meta.instanceId`, Slack webhook secrets, Google Sheet IDs, personal alert emails (`alerts@example.com`), and personal Calendly URLs (`https://calendly.com/your-handle/30min`) have been stripped or replaced with placeholders.

### Setup Steps in n8n

1. Import `workflow/lead-routing-workflow.sanitized.json` via **Workflows → Import from File**.
2. Configure and attach credentials for:
   - **Ollama** (`Ollama Chat Model`)
   - **Google Sheets OAuth2** (all read/append/update sheet nodes)
   - **Gmail OAuth2** (lead response, agent assignment, and error alert nodes)
   - **Slack API** (error notification node)
3. Select your target Google Spreadsheet and tabs (`Hot Leads`, `Warm Leads`, `Cold Leads`, `Agent_List`, `all_leads_sheet`).
4. Paste your Slack Incoming Webhook URL into `Slack Lead Assignment` and configure Slack Interactivity to `POST` button actions to your n8n `/webhook/lead_claimed` URL.
5. Update the recipient email in `Send a message1` (error path) and Calendly links inside the Gmail HTML templates, then publish and test with a sample submission or `samples/webhook-payload.json`.
