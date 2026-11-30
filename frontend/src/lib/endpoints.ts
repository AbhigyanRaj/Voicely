import { getApiBaseUrl, getWsBaseUrl } from './api';
import { getStoredToken } from './auth';

/**
 * Developer endpoints: a voice agent with its own key, reachable over
 * /api/v1/s2s. Sessions run on the owner's own Deepgram, Groq and Cartesia keys
 * (see ProviderKey below) -- never on Voicely's.
 */

export interface Endpoint {
  id: string;
  name: string;
  instructions: string;
  greeting: string;
  language: string;
  voiceId: string;
  status: 'active' | 'paused';
  keyPrefix: string;
  usage: { sessions: number; seconds: number };
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderKey {
  id: 'deepgram' | 'groq' | 'cartesia';
  label: string;
  role: string;
  consoleUrl: string;
  configured: boolean;
  last4: string | null;
  updatedAt: string | null;
}

export interface EndpointOptions {
  languages: { code: string; label: string; native: string; defaultVoiceId: string }[];
  pipeline: Omit<ProviderKey, 'configured' | 'last4' | 'updatedAt'>[];
  providerKeys: ProviderKey[];
  limits: { perEndpoint: number; perUser: number; sessionMinutes: number; endpoints: number };
  audio: {
    input: { encodings: string[]; defaultSampleRate: number };
    output: { encoding: string; sampleRate: number };
  };
}

export interface EndpointSession {
  id: string;
  status: string;
  seconds: number;
  transcript: string;
  startedAt: string;
}

export type EndpointInput = Partial<Pick<Endpoint, 'name' | 'instructions' | 'greeting' | 'language' | 'voiceId' | 'status'>>;

const authHeaders = (json = false): Record<string, string> => {
  const token = getStoredToken();
  if (!token) throw new Error('Not authenticated');
  return { Authorization: `Bearer ${token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) };
};

async function call<T>(path: string, init: RequestInit = {}, fallback = 'Something went wrong'): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || fallback);
  return body as T;
}

export const getEndpointOptions = async (): Promise<EndpointOptions> =>
  (await call<{ options: EndpointOptions }>('/endpoints/options', { headers: authHeaders() }, 'Could not load the options')).options;

export const listEndpoints = async (): Promise<Endpoint[]> =>
  (await call<{ endpoints: Endpoint[] }>('/endpoints', { headers: authHeaders() }, 'Could not load your endpoints')).endpoints;

/** The raw key comes back exactly once; only its hash is stored. */
export const createEndpoint = (input: EndpointInput) =>
  call<{ endpoint: Endpoint; key: string }>('/endpoints', {
    method: 'POST', headers: authHeaders(true), body: JSON.stringify(input),
  }, 'Could not create the endpoint');

export const updateEndpoint = async (id: string, input: EndpointInput): Promise<Endpoint> =>
  (await call<{ endpoint: Endpoint }>(`/endpoints/${id}`, {
    method: 'PATCH', headers: authHeaders(true), body: JSON.stringify(input),
  }, 'Could not save the endpoint')).endpoint;

export const rotateEndpointKey = (id: string) =>
  call<{ endpoint: Endpoint; key: string }>(`/endpoints/${id}/rotate-key`, {
    method: 'POST', headers: authHeaders(),
  }, 'Could not make a new key');

export const deleteEndpoint = (id: string) =>
  call<unknown>(`/endpoints/${id}`, { method: 'DELETE', headers: authHeaders() }, 'Could not delete the endpoint');

export const getTestToken = async (id: string): Promise<string> =>
  (await call<{ token: string }>(`/endpoints/${id}/test-token`, { method: 'POST', headers: authHeaders() }, 'Could not start a test')).token;

export interface AnySession extends EndpointSession {
  endpointId: string | null;
  endpointName: string;
}

export const getEndpoint = async (id: string): Promise<Endpoint> =>
  (await call<{ endpoint: Endpoint }>(`/endpoints/${id}`, { headers: authHeaders() }, 'Could not load the endpoint')).endpoint;

/** Every session across your endpoints, newest first. */
export const listAllSessions = async (): Promise<AnySession[]> =>
  (await call<{ sessions: AnySession[] }>('/endpoints/sessions', { headers: authHeaders() }, 'Could not load sessions')).sessions;

export const listEndpointSessions = async (id: string): Promise<EndpointSession[]> =>
  (await call<{ sessions: EndpointSession[] }>(`/endpoints/${id}/sessions`, { headers: authHeaders() }, 'Could not load sessions')).sessions;

export const getProviderKeys = async (): Promise<ProviderKey[]> =>
  (await call<{ providers: ProviderKey[] }>('/settings/provider-keys', { headers: authHeaders() }, 'Could not load your keys')).providers;

/** Checked with the provider before it is saved; a rejected key throws with the reason. */
export const saveProviderKey = async (provider: ProviderKey['id'], key: string): Promise<ProviderKey[]> =>
  (await call<{ providers: ProviderKey[] }>(`/settings/provider-keys/${provider}`, {
    method: 'PUT', headers: authHeaders(true), body: JSON.stringify({ key }),
  }, 'Could not save the key')).providers;

export const removeProviderKey = async (provider: ProviderKey['id']): Promise<ProviderKey[]> =>
  (await call<{ providers: ProviderKey[] }>(`/settings/provider-keys/${provider}`, {
    method: 'DELETE', headers: authHeaders(),
  }, 'Could not remove the key')).providers;

/** The public address a developer connects to. */
export const s2sUrl = () => `${getWsBaseUrl()}/api/v1/s2s`;
