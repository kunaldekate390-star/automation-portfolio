# 02 — Competitor Intelligence Report Generator

**Status:** Built, Tested & Verified (End-to-End Execution `#32` — PDF Report Generated, Emailed via Gmail & Logged to Google Sheets)  
**Primary Stack:** n8n · OpenAI Multi-Agent Pipeline · Firecrawl · Pinecone · HTML-to-PDF · Gmail · Google Sheets

---

## Business Problem

Manual competitive research takes hours of browsing pricing pages, product features, and positioning copy before synthesizing findings into an executive-ready brief. Teams need a repeatable way to submit a competitor domain and receive a consistent, citation-backed report without manual copy-pasting or unverified AI claims.

## Project Overview

A `27`-node, form-triggered multi-agent workflow in **n8n** that validates and sanitizes a submitted competitor URL against SSRF risks, orchestrates three specialized AI sub-agents (**scrape → analyze → strategize**), enforces strict output quality gates, converts the Markdown report into a styled PDF, emails the PDF to the requester, and logs run outcomes to Google Sheets.

---

## Workflow Architecture

```mermaid
flowchart LR
    A["On form submission"] --> B["Validate URL (SSRF & Host Sanitization)"]
    B --> C{"Is URL Safe?"}
    C -- "false" --> D["Reject Unsafe URL (Stop and Error)"]
    C -- "true" --> E["Orchestrator Agent (OpenAI)"]

    E -. "tool" .-> S1["Data Scraper Agent1 (Firecrawl scrape_website)"]
    E -. "tool" .-> S2["Competitive Analyst Agent (Pinecone Strategy DB + Calculator)"]
    E -. "tool" .-> S3["Strategy Generator Agent (5-Pillar Playbook)"]

    E --> F{"Report Complete? (>=1500 chars, 4 required headings, no SCRAPE_FAILED)"}
    F -- "false" --> F1["Log Failed Run (Google Sheets)"] --> F2["Stop Thin Report"]
    F -- "true" --> G["Convert to HTML (Markdown)"] --> H["Convert HTML to PDF1"] --> I["HTTP Request (Download PDF)"] --> J["Send via Gmail (PDF Attachment)"] --> K["Log Run (Google Sheets)"]

    ERR["On Workflow Error"] --> E1["Email Failure Alert (Gmail)"]
```

---

## Technologies Used

| Component | Role in Workflow |
|---|---|
| **n8n (`27` nodes)** | Form intake, validation logic, agent orchestration, conditional gating, delivery, and logging |
| **OpenAI Chat & Embeddings Models** | Powers `Orchestrator Agent` (`gpt-5.1`), `Data Scraper Agent1` (`gpt-4.1`), `Competitive Analyst Agent` (`gpt-4o`), `Strategy Generator Agent` (`gpt-4o`), and `text-embedding-3-large` (`2560` dimensions) |
| **Firecrawl (`scrape_website`)** | Scrapes homepage + up to 4 internal pages using `stealth` proxy with retry/backoff |
| **Pinecone Vector Store (`Strategy Database`)** | Semantic retrieval (`topK: 5`) against the `strategy-database` benchmark index |
| **Calculator Tool** | Arithmetic helper for pricing and market comparisons |
| **Markdown + HTML-to-CSS-to-PDF** | Renders the Markdown report with custom CSS into a downloadable `pdf_url` |
| **Gmail & Google Sheets** | Attaches and emails the final PDF report, sends failure alerts, and logs `sent`/`failed` audit rows |

---

## Important Integrations & Security Design

- **SSRF & Input Sanitization (`Validate URL` Code node):**
  - Restricts inputs to `http`/`https` public domain names (prepends `https://` when omitted).
  - Blocks embedded `@` authority credentials, IPv6 literals, `localhost` / `.local` / `.internal`, and private/loopback/link-local/CGNAT/reserved IPv4 ranges (`0.0.0.0/8`, `10/8`, `127/8`, `169.254/16`, `172.16/12`, `192.168/16`, `100.64/10`, `>=224.0.0.0`).
- **Prompt-Injection & Grounding Guardrails:**
  - `Data Scraper Agent1` treats scraped content as untrusted data and stays within the submitted domain.
  - Reports enforce `## Sources` separating verified **Evidence** (scraped URLs + run timestamp) from **Inference**.
- **Quality Gate (`Report Complete?`):**
  - Rejects outputs under `1,500` characters, containing `SCRAPE_FAILED`, or missing core headings—logging a `failed` row and firing the error handler instead of emailing a weak report.

---

## Main Functionality

1. **Form Intake:** Accepts `Company URL`, `Recipient Email Address`, `Report Type` (`Quick Scan` or `Deep Analysis`), and optional `Competitor Name`.
2. **Three-Stage Agent Pipeline:**
   - *Scraper Agent* extracts structured company, product, and pricing facts.
   - *Analyst Agent* compares scraped findings against Pinecone benchmarks and computes positioning gaps.
   - *Strategist Agent* generates a 5-pillar playbook and 3-horizon action roadmap (`0–6`, `6–18`, `18–36+` months).
3. **PDF Rendering & Delivery:** Converts Markdown to styled HTML/PDF, fetches the binary PDF, emails `Competitor_Report_yyyy-MM-dd.pdf`, and logs `date`, `company`, `report_type`, `status`, `pdf_link`, `execution_id`, and `error` to Google Sheets.

---

## Actual Testing Status

- **Status:** Fully tested and verified end-to-end (`Execution ID #32`, `2026-12-13`).
- **Verified Production Run (`https://www.avoca.ai/` — `Deep Analysis`):**
  - Generated the full Competitor Intelligence Report, converted Markdown → HTML → styled PDF (`36fae65f-c214-4f...pdf`), attached and delivered it via Gmail (`Competitor Intelligence Report: Avoca ai - December 13, 2026`), and logged the run (`status: sent`, `execution_id: 32`, `pdf_link`) to Google Sheets (`Competitor Intelligence Report Generator (log details)`).
- **Evidence Included:**
  - Sample generated PDF output (`Avoca AI — Deep Analysis`): [samples/avoca-ai-competitor-report.pdf](samples/avoca-ai-competitor-report.pdf)
  - Workflow canvas screenshot: [screenshots/workflow-canvas.png](screenshots/workflow-canvas.png)
  - Gmail PDF delivery screenshot: [screenshots/gmail-delivery-evidence.png](screenshots/gmail-delivery-evidence.png)
  - Google Sheets execution log screenshot: [screenshots/google-sheets-log-evidence.png](screenshots/google-sheets-log-evidence.png)
  - Screen-recorded execution walkthrough: [demo/competitor-intelligence-demo.mp4](demo/competitor-intelligence-demo.mp4)
  - Sanitized workflow export: [workflow/competitor-intelligence-report-generator.sanitized.json](workflow/competitor-intelligence-report-generator.sanitized.json) (`27` nodes, valid JSON)

---

## Screenshots

### Workflow Canvas
![Competitor Intelligence Report Generator Canvas](screenshots/workflow-canvas.png)

### Gmail PDF Delivery Evidence (`Execution #32`)
![Gmail PDF Report Delivery](screenshots/gmail-delivery-evidence.png)

### Google Sheets Run Log Evidence (`Execution #32`)
![Google Sheets Execution Log](screenshots/google-sheets-log-evidence.png)

*Demo walkthrough video (compressed for GitHub):* [demo/competitor-intelligence-demo.mp4](demo/competitor-intelligence-demo.mp4)

---

## Workflow Export & Setup Instructions

The exported workflow in [workflow/competitor-intelligence-report-generator.sanitized.json](workflow/competitor-intelligence-report-generator.sanitized.json) removes credentials, `meta.instanceId`, the Google Sheet document ID (`<YOUR_GOOGLE_SHEET_ID>`), and personal alert email addresses (`alerts@example.com`).

### Setup Steps in n8n

1. Import `workflow/competitor-intelligence-report-generator.sanitized.json` into n8n.
2. Connect credentials for **OpenAI**, **Firecrawl**, **Pinecone**, **HTML to CSS to PDF**, **Gmail**, and **Google Sheets**.
3. Verify your Pinecone index `strategy-database` uses `2560` dimensions (matching `text-embedding-3-large`) and connect `Embeddings OpenAI` to `Strategy Database` if n8n prompts for the embedding link.
4. Set your Google Sheet ID in `Log Run` and `Log Failed Run` with columns: `date`, `company`, `report_type`, `status`, `pdf_link`, `token_cost`, `execution_id`, `error`.
5. Update the recipient address in `Email Failure Alert` and the email signature in `Send via Gmail`, then test with `Quick Scan` and `Deep Analysis` (see [samples/form-submission.json](samples/form-submission.json) and [samples/report-structure.md](samples/report-structure.md)).
