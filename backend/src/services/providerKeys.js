import fetch from 'node-fetch';
import ProviderCredential from '../models/ProviderCredential.js';
import { encrypt, decrypt } from '../utils/crypto.js';
import logger from '../utils/logger.js';

/**
 * The provider keys an endpoint session runs on.
 *
 * The pipeline is fixed: Deepgram hears, Groq thinks, Cartesia speaks. An
 * endpoint needs all three, and they must be the owner's own. There is
 * deliberately no fallback to the platform's keys here: the platform pays only
 * for the in-browser sandbox.
 */
export const PIPELINE_PROVIDERS = [
  {
    id: 'deepgram',
    label: 'Deepgram',
    role: 'Speech to text',
    consoleUrl: 'https://console.deepgram.com',
  },
  {
    id: 'groq',
    label: 'Groq',
    role: 'Language model',
    consoleUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'cartesia',
    label: 'Cartesia',
    role: 'Text to speech',
    consoleUrl: 'https://play.cartesia.ai/keys',
  },
];

export const PIPELINE_PROVIDER_IDS = PIPELINE_PROVIDERS.map(p => p.id);

const MIN_KEY_LENGTH = 16;
const MAX_KEY_LENGTH = 512;

/**
 * Ask the provider whether a key works, with the cheapest authenticated call it
 * offers. Returns { ok, reason }. A network failure is reported as such rather
 * than as a bad key, so a flaky connection never tells someone their key is wrong.
 *
 * @param {string} provider
 * @param {string} key
 * @param {typeof fetch} [fetchImpl] test seam
 */
export async function verifyProviderKey(provider, key, fetchImpl = fetch) {
  const value = String(key || '').trim();
  if (value.length < MIN_KEY_LENGTH || value.length > MAX_KEY_LENGTH || /\s/.test(value)) {
    return { ok: false, reason: 'That does not look like an API key.' };
  }

  const requests = {
    deepgram: ['https://api.deepgram.com/v1/projects', { headers: { Authorization: `Token ${value}` } }],
    groq: ['https://api.groq.com/openai/v1/models', { headers: { Authorization: `Bearer ${value}` } }],
    cartesia: ['https://api.cartesia.ai/voices?limit=1', { headers: { 'X-API-Key': value, 'Cartesia-Version': '2024-11-13' } }],
  };
  const request = requests[provider];
  if (!request) return { ok: false, reason: 'Unknown provider.' };

  try {
    const res = await fetchImpl(request[0], { ...request[1], timeout: 10000 });
    if (res.ok) return { ok: true };
    if (res.status === 401 || res.status === 403) {
      return { ok: false, reason: `${labelFor(provider)} rejected this key.` };
    }
    return { ok: false, reason: `${labelFor(provider)} answered ${res.status}. Try again in a moment.` };
  } catch (err) {
    logger.warn(`Provider key check for ${provider} failed: ${err.message}`);
    return { ok: false, reason: `Could not reach ${labelFor(provider)}. Try again in a moment.` };
  }
}

export const labelFor = (provider) =>
  PIPELINE_PROVIDERS.find(p => p.id === provider)?.label || provider;

/** Last four characters, for recognising a key without revealing it. */
const lastFour = (encrypted) => {
  try {
    const raw = decrypt(encrypted);
    return raw ? raw.slice(-4) : null;
  } catch {
    return null;
  }
};

/**
 * What the dashboard shows: which pipeline providers are set, and how to
 * recognise each key. Never the key itself.
 */
export async function describeProviderKeys(userId) {
  const rows = await ProviderCredential.find({ userId, providerName: { $in: PIPELINE_PROVIDER_IDS } });
  return PIPELINE_PROVIDERS.map((p) => {
    const row = rows.find(r => r.providerName === p.id);
    return {
      ...p,
      configured: Boolean(row?.credentials?.authToken),
      last4: row ? lastFour(row.credentials.authToken) : null,
      updatedAt: row?.updatedAt || null,
    };
  });
}

/** Store (or replace) one provider key, encrypted. */
export async function saveProviderKey(userId, provider, key) {
  const encrypted = encrypt(String(key).trim());
  await ProviderCredential.findOneAndUpdate(
    { userId, providerName: provider, isDefault: true },
    { $set: { 'credentials.authToken': encrypted }, $setOnInsert: { userId, providerName: provider, isDefault: true } },
    { upsert: true, new: true, runValidators: true }
  );
}

export async function removeProviderKey(userId, provider) {
  await ProviderCredential.deleteMany({ userId, providerName: provider });
}

/**
 * The decrypted keys a session needs, keyed by pipeline slot, plus which
 * providers are missing. Server-side only: these values never leave the process.
 *
 * @returns {Promise<{keys: {stt: string|null, llm: string|null, tts: string|null}, missing: string[]}>}
 */
export async function resolveSessionKeys(userId) {
  const rows = await ProviderCredential.find({ userId, providerName: { $in: PIPELINE_PROVIDER_IDS } });
  const get = (provider) => {
    const row = rows.find(r => r.providerName === provider);
    if (!row?.credentials?.authToken) return null;
    try {
      return decrypt(row.credentials.authToken) || null;
    } catch {
      return null;
    }
  };
  const keys = { stt: get('deepgram'), llm: get('groq'), tts: get('cartesia') };
  const missing = [
    !keys.stt && 'deepgram',
    !keys.llm && 'groq',
    !keys.tts && 'cartesia',
  ].filter(Boolean);
  return { keys, missing };
}
