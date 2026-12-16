# 04 — Multi-Agent Business Model Canvas Generator

**Status:** Built & Tested (Execution `#495` Verified: Succeeded in `9m 48.513s`)  
**Primary Stack:** n8n · LangChain AI Agents (`10` Parallel Agents) · OpenRouter · JavaScript (`Code` Nodes) · HTML/CSS Export

---

## Business Problem

Drafting a complete, cohesive Business Model Canvas (BMC) for a new startup idea or client engagement requires analyzing nine interconnected strategic pillars—from Key Partners and Value Propositions to Cost Structure and Revenue Streams—and formatting the result into a clean deliverable. Generating all nine sections sequentially in a single prompt often produces shallow, truncated, or inconsistently formatted output.

## Project Overview

A `25`-node **n8n** multi-agent workflow triggered via **Chat Trigger** (`When chat message received`). Given a business idea or prompt in chat, the workflow fans out across **10 specialized LangChain AI Agents** in parallel—one for the canvas title and one for each of the 9 Business Model Canvas building blocks—transforms each agent's output into structured HTML fragments via dedicated JavaScript `Code` nodes, merges all 10 streams, assembles a styled HTML Business Model Canvas (`Turn to HTML`), and exports it as `<Title> BMC.html` (`HTML code to HTML file`).

---

## Workflow Architecture

```mermaid
flowchart LR
    A["When chat message received (Chat Trigger)"] --> B1["Title Generator"]
    A --> B2["Key Partners Generator"]
    A --> B3["Key Activities Generator"]
    A --> B4["Value Proposition Generator"]
    A --> B5["Customer Relationship Generator"]
    A --> B6["Customer Segments Generator"]
    A --> B7["Key Resources Generator"]
    A --> B8["Channels Generator"]
    A --> B9["Cost Structure Generator"]
    A --> B10["Revenue Streams Generator"]

    LLM["OpenRouter Chat Model (openrouter/free)"] -. "ai_languageModel" .-> B1 & B2 & B3 & B4 & B5 & B6 & B7 & B8 & B9 & B10

    B1 --> C1["Code1 (Title Formatter)"]
    B2 --> C2["Key Partners HTML Transformer"]
    B3 --> C3["Key Activities HTML Transformer"]
    B4 --> C4["Values proposition HTML Transformer"]
    B5 --> C5["Customer Relationship HTML Transformer"]
    B6 --> C6["Customer Segments HTML Transformer"]
    B7 --> C7["Key Resources HTML Transformer"]
    B8 --> C8["Channels HTML Transformer"]
    B9 --> C9["Cost Structure HTML Transformer"]
    B10 --> C10["Revenue streams HTML Transformer"]

    C1 & C2 & C3 & C4 & C5 & C6 & C7 & C8 & C9 & C10 --> M["Merge All Data (10-Input Merge)"]
    M --> H["Turn to HTML"]
    H --> F["HTML code to HTML file (<Title> BMC.html)"]
```

---

## Technologies Used

| Component | Role in Workflow |
|---|---|
| **n8n (`25` nodes)** | Chat intake, parallel multi-agent fan-out, 10-way merge, HTML assembly, and file export |
| **LangChain AI Agents (`10` nodes)** | Specialized agents for Title + all 9 Business Model Canvas blocks |
| **OpenRouter Chat Model** | Shared LLM backend (`openrouter/free`) wired to all 10 agents |
| **JavaScript (`11` Code nodes)** | Per-section HTML transformers (`10` nodes) + final canvas layout builder (`Turn to HTML`) |
| **Convert to File (`toText`)** | Outputs the final `final_html` string as a downloadable `<Title> BMC.html` file |

---

## Main Functionality

1. **Chat-Driven Intake:** Accepts a business concept or product description through n8n's `Chat Trigger`.
2. **Parallel Multi-Agent Specialization:** Runs `10` independent AI Agents simultaneously (`Title`, `Key Partners`, `Key Activities`, `Value Proposition`, `Customer Relationship`, `Customer Segments`, `Key Resources`, `Channels`, `Cost Structure`, `Revenue Streams`), keeping each section focused and detailed.
3. **HTML Transformation & Assembly:** Each branch passes through a dedicated JavaScript transformer before a `10`-input `Merge` node (`Merge All Data`) combines all sections for `Turn to HTML` and exports a self-contained HTML file (`{{ $json.title }} BMC.html`).

---

## Actual Testing Status

- **Status:** Built and tested in a local n8n instance (`localhost:5678`).
- **Execution Evidence:**
  - Execution `ID#495` (`Dec 5, 19:09:04`) completed with status **Succeeded** in `9m 48.513s` across all `25` nodes (see [screenshots/execution-495.jpg](screenshots/execution-495.jpg)).
  - Full workflow canvas screenshot: [screenshots/workflow-canvas.jpg](screenshots/workflow-canvas.jpg).
  - Sanitized workflow export: [workflow/multi-agent-bmc-generator.sanitized.json](workflow/multi-agent-bmc-generator.sanitized.json) (`25` nodes, valid JSON).

---

## Screenshots

### Workflow Canvas
![Multi-Agent Business Model Canvas Generator Workflow](screenshots/workflow-canvas.jpg)

### Execution Evidence (`ID#495` — Succeeded)
![Multi-Agent Business Model Canvas Generator Execution #495](screenshots/execution-495.jpg)

---

## Workflow Export & Setup Instructions

The exported workflow in [workflow/multi-agent-bmc-generator.sanitized.json](workflow/multi-agent-bmc-generator.sanitized.json) has been sanitized: `credentials`, `meta.instanceId`, and `shared` workspace user metadata have been removed.

### Setup Steps in n8n

1. Import `workflow/multi-agent-bmc-generator.sanitized.json` via **Workflows → Import from File**.
2. Open **OpenRouter Chat Model** and attach your OpenRouter API credential (or swap in another chat model if desired).
3. Click **Open chat** on the `When chat message received` trigger, submit a business idea, and download the generated `<Title> BMC.html` output from the `HTML code to HTML file` node.
