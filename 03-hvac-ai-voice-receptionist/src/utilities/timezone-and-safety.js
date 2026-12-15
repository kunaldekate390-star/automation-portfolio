/**
 * Trellano AI Solutions — HVAC Receptionist Utilities
 * Pure zero-dependency helpers for:
 * 1) Emergency safety detection & immediate evacuation scripts (EN/ES)
 * 2) America/Chicago DST-aware date/time formatting
 * 3) Phone normalization & language detection
 */

export const SAFETY_SCRIPTS = {
  en: {
    gas_or_co:
      'STOP IMMEDIATELY: Leave the building right now, do not operate any electrical switches, lights, or HVAC equipment, and call 911 and your gas utility from a safe location outside. I am also alerting our on-call emergency supervisor right away.',
    smoke_or_fire:
      'STOP IMMEDIATELY: Evacuate the building right away and call 911 from a safe location outside. Do not touch electrical panels or HVAC units. I am alerting our emergency dispatch team.',
  },
  es: {
    gas_or_co:
      'DETENGASE DE INMEDIATO: Salga del edificio ahora mismo, no encienda ni apague interruptores electricos ni equipos, y llame al 911 y a su compania de gas desde un lugar seguro afuera. Tambien estoy alertando a nuestro supervisor de emergencia.',
    smoke_or_fire:
      'DETENGASE DE INMEDIATO: Evacue el edificio de inmediato y llame al 911 desde un lugar seguro afuera. No toque paneles electricos ni equipos de aire o calefaccion.',
  },
};

const EMERGENCY_PATTERNS = [
  { type: 'gas_leak', regex: /\b(gas\s*leak|smell(?:ing)?\s*(?:of\s*)?gas|rotten\s*egg|fuga\s*de\s*gas|olor\s*a\s*gas)\b/i },
  { type: 'carbon_monoxide', regex: /\b(carbon\s*monoxide|co\s*alarm|monoxido\s*de\s*carbono)\b/i },
  { type: 'smoke_fire', regex: /\b(smoke|fire|flames?|burning\s*smell|sparks?|arcing|humo|fuego|olor\s*a\s*quemado|chispas)\b/i },
];

/**
 * Runs instantaneously in the voice agent BEFORE n8n webhook roundtrip
 * so life-safety evacuation instructions are never delayed by webhook latency.
 */
export function detectEmergencySafetyRule(utterance = '', language = 'en') {
  const text = String(utterance || '').trim();
  const matched = [];
  let primaryType = null;

  for (const rule of EMERGENCY_PATTERNS) {
    if (rule.regex.test(text)) {
      matched.push(rule.type);
      if (!primaryType) primaryType = rule.type;
    }
  }

  if (!primaryType) {
    return { isEmergency: false, emergencyType: null, matchedRules: [], immediateInstruction: null };
  }

  const lang = String(language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
  const scriptKey = primaryType === 'smoke_fire' ? 'smoke_or_fire' : 'gas_or_co';

  return {
    isEmergency: true,
    emergencyType: primaryType,
    matchedRules: matched,
    immediateInstruction: SAFETY_SCRIPTS[lang][scriptKey],
  };
}

/**
 * Normalizes US/E.164 phone numbers safely.
 */
export function normalizePhone(phone) {
  const cleaned = String(phone || '').trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.length === 10) return `+1${cleaned}`;
  if (cleaned.length === 11 && cleaned.startsWith('1')) return `+${cleaned}`;
  return `+${cleaned}`;
}

/**
 * Detects English vs Spanish from caller utterance.
 */
export function detectLanguage(text = '') {
  return /(\bhola\b|aire acondicionado|calefacci|fuga de gas|emergencia|necesito|cita|gracias|buenos d)/i.test(
    String(text || ''),
  )
    ? 'es'
    : 'en';
}

/**
 * Formats a Date or ISO timestamp into an IANA timezone (default America/Chicago).
 */
export function formatInBusinessTimezone(isoString, timeZone = 'America/Chicago') {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return String(isoString || '');
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}
