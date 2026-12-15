/**
 * Trellano AI Solutions — Provider-Agnostic Voice AI Tool Adapter
 *
 * Connects Gemini + Deepgram (plus Vapi or Retell later) exclusively to authenticated
 * n8n webhooks. Never holds or exposes Supabase, Google Calendar, or Twilio credentials.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectEmergencySafetyRule, normalizePhone } from '../utilities/timezone-and-safety.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOOL_SCHEMAS = JSON.parse(fs.readFileSync(path.join(__dirname, 'voice-tool-schemas.json'), 'utf8'));

export const TOOL_ENDPOINTS = Object.fromEntries(
  TOOL_SCHEMAS.tools.map((t) => [t.name, t.webhookPath]),
);

export const LIFECYCLE_ENDPOINTS = TOOL_SCHEMAS.lifecycleHooks;

/**
 * Generates Gemini Live / FunctionCalling tool declarations directly from schema.
 */
export function toGeminiFunctionDeclarations() {
  return TOOL_SCHEMAS.tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
}

/**
 * Generates Vapi / OpenAI-compatible tool definitions.
 */
export function toVapiTools() {
  return TOOL_SCHEMAS.tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

/**
 * Generates Retell-compatible custom function definitions.
 */
export function toRetellFunctions(webhookOrigin) {
  const origin = webhookOrigin.replace(/\/$/, '');
  return TOOL_SCHEMAS.tools.map((t) => ({
    type: 'custom',
    name: t.name,
    description: t.description,
    url: `${origin}${t.webhookPath}`,
    parameters: t.parameters,
  }));
}

export class HvacVoiceAdapter {
  /**
   * @param {Object} config
   * @param {string} config.n8nWebhookBaseUrl e.g. https://your-n8n-instance.example.com/webhook
   * @param {string} config.authHeaderName Exact Header Auth name configured in n8n
   * @param {string} config.authHeaderValue Secret token value configured in n8n Header Auth
   * @param {string} [config.defaultBusinessId] Default tenant UUID (Apex Heating & Cooling)
   * @param {number} [config.timeoutMs]
   */
  constructor(config = {}) {
    this.baseUrl = (config.n8nWebhookBaseUrl || process.env.N8N_WEBHOOK_BASE_URL || 'https://your-n8n-instance.example.com/webhook').replace(/\/$/, '');
    this.authHeaderName = config.authHeaderName || process.env.N8N_HEADER_AUTH_NAME || '';
    this.authHeaderValue = config.authHeaderValue || process.env.N8N_HEADER_AUTH_VALUE || '';
    this.defaultBusinessId = config.defaultBusinessId || process.env.HVAC_DEFAULT_BUSINESS_ID || '11111111-1111-4111-8111-111111111101';
    this.timeoutMs = config.timeoutMs || 15000;
  }

  async _post(endpointPath, payload) {
    if (!this.authHeaderName || !this.authHeaderValue) {
      throw new Error('Missing n8n Header Auth configuration (N8N_HEADER_AUTH_NAME / N8N_HEADER_AUTH_VALUE).');
    }

    const body = {
      business_id: this.defaultBusinessId,
      ...payload,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}${endpointPath}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [this.authHeaderName]: this.authHeaderValue,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const text = await res.text();
      let parsed;
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = { raw: text };
      }

      if (!res.ok) {
        return {
          ok: false,
          statusCode: res.status,
          error: parsed.error || parsed.message || `HTTP ${res.status}`,
          data: parsed,
        };
      }
      return { ok: true, statusCode: res.status, data: parsed };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Executes one of the 9 Voice AI tools with immediate safety-rule precheck for emergencies.
   */
  async executeTool(toolName, rawArgs = {}) {
    const endpoint = TOOL_ENDPOINTS[toolName];
    if (!endpoint) {
      return { ok: false, statusCode: 400, error: `Unknown voice tool: ${toolName}` };
    }

    const args = { ...rawArgs };
    if (args.caller_phone) args.caller_phone = normalizePhone(args.caller_phone);
    if (args.customer_phone) args.customer_phone = normalizePhone(args.customer_phone);

    // Life-safety guarantee: return immediate evacuation instruction synchronously alongside escalation
    if (toolName === 'flag_emergency') {
      const safety = detectEmergencySafetyRule(args.description || '', args.language || 'en');
      const result = await this._post(endpoint, {
        ...args,
        safety_instructions_given: args.safety_instructions_given ?? Boolean(safety.immediateInstruction),
      });
      return {
        ...result,
        immediate_safety_instruction: safety.immediateInstruction,
      };
    }

    return this._post(endpoint, args);
  }

  async logInboundCall(payload) {
    return this._post(LIFECYCLE_ENDPOINTS.inboundCall, payload);
  }

  async processAfterCall(payload) {
    return this._post(LIFECYCLE_ENDPOINTS.afterCall, payload);
  }

  /**
   * Handles Vapi server-url tool-calls webhook format -> { results: [...] }.
   */
  async fromVapiToolCall(vapiPayload) {
    const calls = vapiPayload?.message?.toolCallList || [];
    const results = [];
    for (const call of calls) {
      const name = call?.function?.name;
      const rawArgs = typeof call?.function?.arguments === 'string'
        ? JSON.parse(call.function.arguments || '{}')
        : (call?.function?.arguments || {});
      const out = await this.executeTool(name, rawArgs);
      results.push({ toolCallId: call.id, result: JSON.stringify(out) });
    }
    return { results };
  }

  /**
   * Handles Retell custom-tool webhook format.
   */
  async fromRetellToolCall(retellPayload) {
    const name = retellPayload?.name;
    const args = retellPayload?.args || {};
    return this.executeTool(name, args);
  }
}
