import { jest } from '@jest/globals';
import { EventEmitter } from 'events';

/**
 * The shared voice engine, end to end, with fake providers.
 *
 * Runs controllers/mediaStreamController.js for real -- greeting, turn taking,
 * LLM streaming, TTS, transcripts, completion -- with Deepgram, the LLM, Cartesia
 * and the greeting cache replaced by fakes, so it needs no network and no keys.
 *
 * What it protects:
 *  - an endpoint session speaks the developer protocol (binary PCM16 + `type`
 *    JSON) and nothing of the sandbox protocol;
 *  - every provider is called with the endpoint owner's key, never null (which
 *    would mean the platform's key);
 *  - the endpoint's instructions are the prompt, not the collections script;
 *  - the sandbox path still behaves exactly as before.
 */

const deepgrams = [];
class FakeDeepgram extends EventEmitter {
  constructor(apiKey) {
    super();
    this.apiKey = apiKey;
    this.audio = [];
    deepgrams.push(this);
  }
  createLiveConnection(config) { this.config = config; return Promise.resolve(); }
  sendAudio(frame) { this.audio.push(frame); }
  close() { this.closed = true; }
}

const f32 = (samples) => {
  const b = Buffer.alloc(samples * 4);
  for (let i = 0; i < samples; i++) b.writeFloatLE(Math.sin(i / 10) * 0.5, i * 4);
  return b;
};

const ttsCalls = [];
class FakeTTS extends EventEmitter {
  constructor() { super(); this.text = ''; }
  processTextChunk(t) { this.text += t; }
  flush() {
    if (!this.text) return;
    this.text = '';
    this.emit('audio', { payload: f32(1200).toString('base64'), encoding: 'pcm_f32le', sampleRate: 24000 });
  }
  speakAside() {}
  clear() {}
  close() {}
}

const llmCalls = [];
jest.unstable_mockModule('../../src/services/deepgramService.js', () => ({ default: FakeDeepgram }));
jest.unstable_mockModule('../../src/services/ttsFactory.js', () => ({
  createTTS: async (opts) => { ttsCalls.push(opts); return { tts: new FakeTTS(), transport: 'websocket' }; },
  default: {},
}));
jest.unstable_mockModule('../../src/config/gemini.js', () => ({
  generateConversationalResponseStream: async (systemPrompt, history, onChunk, apiKey) => {
    llmCalls.push({ systemPrompt, history, apiKey });
    onChunk('Sure, ');
    onChunk('happy to help.');
    return 'Sure, happy to help.';
  },
  performDeepAnalysis: async () => ({ outcome: 'no_commitment', summary: 'test' }),
  assertModelsAvailable: async () => {},
  default: {},
}));
const greetingRequests = [];
jest.unstable_mockModule('../../src/services/greetingCache.js', () => ({
  greetingTextFor: (module) => (typeof module?.getGreeting === 'function' ? module.getGreeting() : 'Hello from the demo.'),
  getGreetingAudio: async (opts) => {
    greetingRequests.push(opts);
    return { buffer: f32(2400), encoding: 'pcm_f32le', sampleRate: 24000 };
  },
  sliceGreeting: (entry) => [{ payload: entry.buffer.toString('base64'), encoding: entry.encoding, sampleRate: entry.sampleRate }],
  prewarmGreetings: async () => {},
  _resetGreetingCache: () => {},
  DISK_CACHE_DIR: '/tmp',
}));

const { handleSessionConnection } = await import('../../src/controllers/mediaStreamController.js');
const { default: User } = await import('../../src/models/User.js');
const { default: Endpoint } = await import('../../src/models/Endpoint.js');
const { default: Call } = await import('../../src/models/Call.js');

class FakeSocket extends EventEmitter {
  constructor() { super(); this.OPEN = 1; this.readyState = 1; this.sent = []; }
  send(data, opts) { this.sent.push({ data, binary: Boolean(opts?.binary) }); }
  close(code, reason) {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    this.closed = { code, reason };
    this.emit('close', code, reason);
  }
  json() { return this.sent.filter(m => !m.binary).map(m => JSON.parse(m.data)); }
  binary() { return this.sent.filter(m => m.binary).map(m => m.data); }
}

// Generous: the full suite runs files in parallel and a turn crosses several
// timers and database writes.
jest.setTimeout(30000);
const waitFor = async (check, ms = 10000) => {
  const until = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > until) throw new Error('timed out waiting');
    await new Promise(r => setTimeout(r, 10));
  }
};

const KEYS = { stt: 'dg-user-key', llm: 'gsk_user_key', tts: 'cartesia-user-key' };

async function endpointSession({ keys = KEYS, greeting = 'Hi, this is Acme support.' } = {}) {
  const user = await User.create({ email: `dev${Date.now()}${Math.random()}@example.com`, name: 'Dev' });
  const endpoint = await Endpoint.create({
    userId: user._id,
    name: 'Acme support',
    instructions: 'You help customers of Acme track their orders.',
    greeting,
    language: 'en-US',
    keyHash: `hash-${Math.random()}`,
    keyPrefix: 'vk_live_abc123…',
  });
  const callSid = `s2s_test_${Math.random().toString(36).slice(2)}`;
  await Call.create({
    twilioCallSid: callSid, userId: user._id, endpointId: endpoint._id, customerName: 'Caller',
    phoneNumber: 'api', selectedLanguage: 'en-US', source: 'api', status: 'in-progress',
  });
  const ws = new FakeSocket();
  handleSessionConnection(ws, { url: '/api/v1/s2s', headers: { host: 'test' }, socket: { remoteAddress: '127.0.0.1' } }, {
    mode: 'api', callSid, keys, inputEncoding: 'linear16', sampleRate: 16000,
    maxSessionMs: 60000, endpoint: { id: String(endpoint._id), name: endpoint.name },
  });
  return { ws, endpoint, callSid };
}

// The engine persists transcript lines asynchronously; let them land before the
// database is torn down.
afterEach(() => new Promise(r => setTimeout(r, 150)));

beforeEach(() => {
  deepgrams.length = 0;
  ttsCalls.length = 0;
  llmCalls.length = 0;
  greetingRequests.length = 0;
});

describe('endpoint session (developer protocol)', () => {
  it('runs a full turn on the owner keys and speaks only the developer protocol', async () => {
    const { ws, endpoint, callSid } = await endpointSession();

    const ready = await waitFor(() => ws.json().find(m => m.type === 'ready'));
    expect(ready.input).toEqual({ encoding: 'linear16', sample_rate: 16000 });
    expect(ready.output).toEqual({ encoding: 'linear16', sample_rate: 24000 });
    expect(ready.endpoint.name).toBe('Acme support');

    // Every provider got the owner's key.
    expect(deepgrams[0].apiKey).toBe('dg-user-key');
    expect(deepgrams[0].config).toMatchObject({ encoding: 'linear16', sample_rate: 16000 });
    expect(ttsCalls[0].apiKey).toBe('cartesia-user-key');

    // The greeting is spoken as binary PCM16 (2400 float samples -> 4800 bytes)
    // and shown as an agent transcript.
    await waitFor(() => ws.json().find(m => m.type === 'transcript' && m.role === 'agent' && m.final));
    expect(greetingRequests[0].apiKey).toBe('cartesia-user-key');
    expect(ws.binary()[0].length).toBe(4800);

    // Caller audio reaches STT.
    ws.emit('message', Buffer.alloc(640), true);
    expect(deepgrams[0].audio.length).toBe(1);

    // A turn.
    deepgrams[0].emit('finalTranscript', { text: 'Where is my order', confidence: 0.95, speechFinal: true });
    await waitFor(() => ws.json().find(m => m.type === 'transcript' && m.role === 'agent' && m.final && m.text === 'Sure, happy to help.'));
    expect(ws.json().some(m => m.type === 'transcript' && m.role === 'user' && m.final && m.text === 'Where is my order')).toBe(true);
    expect(ws.binary().length).toBeGreaterThanOrEqual(2);
    expect(ws.json().some(m => m.type === 'latency')).toBe(true);

    // The LLM ran on the owner's key with the endpoint's own instructions.
    expect(llmCalls[0].apiKey).toBe('gsk_user_key');
    expect(llmCalls[0].systemPrompt).toContain('Acme track their orders');
    expect(llmCalls[0].systemPrompt).not.toContain('IDENTITY FIRST');

    // Nothing of the sandbox protocol leaked out.
    expect(ws.json().every(m => m.type && !m.event)).toBe(true);

    // Stop: the session is saved without the collections analysis.
    ws.emit('message', Buffer.from(JSON.stringify({ type: 'stop' })), false);
    const saved = await waitFor(async () => {
      const call = await Call.findOne({ twilioCallSid: callSid });
      return call?.status === 'completed' ? call : null;
    });
    expect(saved.transcription).toContain('Where is my order');
    expect(saved.collections?.outcome ?? null).toBeNull();
    expect(await Endpoint.findById(endpoint._id)).toBeTruthy();
  });

  it('waits for the caller when the endpoint has no greeting', async () => {
    const { ws } = await endpointSession({ greeting: '' });
    await waitFor(() => ws.json().find(m => m.type === 'ready'));
    await new Promise(r => setTimeout(r, 50));
    expect(greetingRequests.length).toBe(0);
    expect(ws.binary().length).toBe(0);
  });

  it('refuses to start without the owner keys rather than use the platform keys', async () => {
    const { ws } = await endpointSession({ keys: { stt: 'dg', llm: null, tts: 'ct' } });
    const error = await waitFor(() => ws.json().find(m => m.type === 'error'));
    expect(error.code).toBe('pipeline_failed');
    expect(ws.closed?.code).toBe(1011);
    expect(deepgrams.length).toBe(0);
  });
});

describe('sandbox session (unchanged)', () => {
  it('runs a general demo on the plain voice prompt, not the collections script', async () => {
    const callSid = `browser_sandbox_${Math.random().toString(36).slice(2)}`;
    await Call.create({
      twilioCallSid: callSid, demoAgentId: 'demo-agent-booking', customerName: 'Guest',
      phoneNumber: 'browser', selectedLanguage: 'en-US', status: 'in-progress',
    });
    const ws = new FakeSocket();
    handleSessionConnection(ws, { url: '/api/streams/browser?sampleRate=16000', headers: { host: 'test' }, socket: { remoteAddress: '127.0.0.1' } });
    ws.emit('message', Buffer.from(JSON.stringify({ event: 'start', start: { callSid, streamSid: 'stream-2' } })), false);
    await waitFor(() => ws.json().find(m => m.event === 'ready'));
    deepgrams[0].emit('finalTranscript', { text: 'Book me with Dr Mehta tomorrow', confidence: 0.95, speechFinal: true });
    await waitFor(() => llmCalls.length > 0);
    expect(llmCalls[0].systemPrompt).toContain('Sunrise Clinic');
    expect(llmCalls[0].systemPrompt).not.toContain('IDENTITY FIRST');
    ws.close(1000, 'done');
  });

  it('still speaks the original event protocol on the platform keys', async () => {
    const callSid = `browser_sandbox_${Math.random().toString(36).slice(2)}`;
    await Call.create({
      twilioCallSid: callSid, demoAgentId: 'demo-agent-emi-reminder', customerName: 'Asha',
      phoneNumber: 'browser', selectedLanguage: 'en-US', status: 'in-progress',
    });
    const ws = new FakeSocket();
    handleSessionConnection(ws, { url: '/api/streams/browser?sampleRate=16000', headers: { host: 'test' }, socket: { remoteAddress: '127.0.0.1' } });
    ws.emit('message', Buffer.from(JSON.stringify({ event: 'start', start: { callSid, streamSid: 'stream-1' } })), false);

    await waitFor(() => ws.json().find(m => m.event === 'ready'));
    // Platform keys: the engine passes null and the service falls back to env.
    expect(deepgrams[0].apiKey).toBeNull();
    expect(ttsCalls[0].apiKey).toBeNull();
    // Audio goes out as JSON media events, never binary.
    await waitFor(() => ws.json().find(m => m.event === 'media'));
    expect(ws.binary().length).toBe(0);
    expect(ws.json().every(m => m.event && !m.type)).toBe(true);
    ws.close(1000, 'done');
  });
});
