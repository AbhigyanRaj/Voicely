import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { LANGUAGES, resolveLanguage, languageKey } from '../config/languages.js';

/**
 * Everything specific to developer endpoints that is not transport: keys,
 * short-lived test tokens, the agent's prompt and its voice.
 */

export const KEY_PREFIX = 'vk_live_';
const VOICE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A new endpoint key: the raw value (shown once), its hash and its display prefix. */
export function newEndpointKey() {
  const raw = `${KEY_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  return { raw, hash: hashEndpointKey(raw), prefix: `${raw.slice(0, KEY_PREFIX.length + 6)}…` };
}

export const hashEndpointKey = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

export const looksLikeEndpointKey = (value) =>
  typeof value === 'string' && value.startsWith(KEY_PREFIX) && value.length === KEY_PREFIX.length + 64;

/**
 * A short-lived token that lets the dashboard test an endpoint in the browser
 * without ever holding its key (the key is shown once and not stored).
 */
const TEST_TOKEN_TTL = '10m';

export function signTestToken(endpoint) {
  return jwt.sign(
    { typ: 's2s_test', endpointId: String(endpoint._id), userId: String(endpoint.userId) },
    process.env.JWT_SECRET,
    { expiresIn: TEST_TOKEN_TTL }
  );
}

/** @returns {{endpointId: string, userId: string}|null} */
export function verifyTestToken(token) {
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload?.typ !== 's2s_test' || !payload.endpointId) return null;
    return { endpointId: payload.endpointId, userId: payload.userId };
  } catch {
    return null;
  }
}

/** The voice a session uses: the endpoint's own, else the language default. */
export function voiceFor(endpoint) {
  const spec = resolveLanguage(endpoint.language);
  const voice = (endpoint.voiceId || '').trim();
  return VOICE_ID_PATTERN.test(voice) ? voice : spec.voiceId;
}

export const isValidVoiceId = (voice) => !voice || VOICE_ID_PATTERN.test(String(voice).trim());

export const normalizeLanguage = (code) => languageKey(code || 'en-US');

export const supportedLanguages = () =>
  Object.entries(LANGUAGES).map(([code, spec]) => ({
    code,
    label: spec.label,
    native: spec.native,
    defaultVoiceId: spec.voiceId,
  }));

/**
 * The system prompt for an endpoint session.
 *
 * The developer's instructions, plus the few rules that make any agent work as a
 * voice: short spoken turns, one question at a time, plain speech, and the
 * language named explicitly. Nothing domain-specific -- the sandbox's
 * collections rules are not applied to someone else's agent.
 */
export function buildEndpointPrompt(endpoint, language = endpoint.language) {
  const spec = resolveLanguage(language);
  const persona = (endpoint.instructions || '').trim()
    || `You are a friendly, helpful voice assistant called ${endpoint.name}.`;

  const languageRule = spec.label === 'English'
    ? 'Speak natural English.'
    : `Speak ONLY in ${spec.label} (${spec.native}), even if the caller uses English words or these instructions are in English. Common English terms people use every day are fine.`;

  return `${persona}

You are talking to someone in a live voice conversation. Everything you write is spoken aloud.

HOW TO SPEAK:
1. ${languageRule}
2. Keep each reply short, the way people talk: usually one sentence, at most two or three.
3. Ask one question at a time, and do not ask again what has already been answered.
4. Plain speech only: no markdown, lists, emoji, URLs or special characters.
5. When it fits, start with a brief natural acknowledgement, and vary it.
6. If you do not know something, say so. Never invent facts.
7. If asked, say plainly that you are an AI assistant.
`;
}

/**
 * The endpoint in the shape the session engine reads an agent in: a name,
 * instructions, no scripted questions, and the opener (empty means the agent
 * waits for the caller to speak first).
 */
export function endpointModule(endpoint) {
  const greeting = (endpoint.greeting || '').trim();
  return {
    name: endpoint.name,
    type: 'custom',
    systemPrompt: endpoint.instructions || '',
    questions: [],
    selectedLanguage: endpoint.language,
    getGreeting: () => greeting,
  };
}
