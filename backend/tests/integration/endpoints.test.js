import { jest } from '@jest/globals';
import http from 'http';
import express from 'express';
import request from 'supertest';
import WebSocket from 'ws';

/**
 * Developer endpoints over HTTP and the /api/v1/s2s handshake.
 *
 * The session engine is replaced by a stub that records what it was handed, so
 * these tests are about who may connect, with which keys, and what the dashboard
 * can and cannot see -- endpointSession.test.js covers the engine itself.
 */

process.env.S2S_MAX_SESSIONS_PER_ENDPOINT = '1';

const sessions = [];
jest.unstable_mockModule('../../src/controllers/mediaStreamController.js', () => ({
  handleSessionConnection: (ws, req, opts) => {
    sessions.push(opts);
    ws.send(JSON.stringify({ type: 'ready' }));
  },
}));
// Provider key checks: "good" keys pass, anything else is rejected by the provider.
jest.unstable_mockModule('node-fetch', () => ({
  default: async (url, init) => {
    const value = JSON.stringify(init?.headers || {});
    return { ok: value.includes('good'), status: value.includes('good') ? 200 : 401 };
  },
}));

const { default: endpointRoutes } = await import('../../src/routes/endpoints.js');
const { default: settingsRoutes } = await import('../../src/routes/settings.js');
const { setupS2SWebSocket, authenticate } = await import('../../src/websocket/s2sServer.js');
const { resolveSessionKeys } = await import('../../src/services/providerKeys.js');
const { generateToken } = await import('../../src/middleware/auth.js');
const { default: User } = await import('../../src/models/User.js');
const { default: Endpoint } = await import('../../src/models/Endpoint.js');
const { default: Call } = await import('../../src/models/Call.js');

const app = express();
app.use(express.json());
app.use('/api/v1/endpoints', endpointRoutes);
app.use('/api/v1/settings', settingsRoutes);

const server = http.createServer(app);
const s2s = setupS2SWebSocket();
server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url, 'http://x').pathname === '/api/v1/s2s') {
    s2s.handleUpgrade(req, socket, head, (ws) => s2s.emit('connection', ws, req));
  } else socket.destroy();
});
let port;
beforeAll(async () => { await new Promise(r => server.listen(0, r)); port = server.address().port; });
afterAll(async () => { s2s.close(); await new Promise(r => server.close(r)); });
beforeEach(() => { sessions.length = 0; });

const newUser = async () => {
  const user = await User.create({ email: `u${Date.now()}${Math.random()}@example.com`, name: 'Dev' });
  return { user, auth: { Authorization: `Bearer ${generateToken(user._id)}` } };
};
const createEndpoint = (auth, body = { name: 'Support' }) =>
  request(app).post('/api/v1/endpoints').set(auth).send(body);
const addAllKeys = async (auth) => {
  for (const p of ['deepgram', 'groq', 'cartesia']) {
    await request(app).put(`/api/v1/settings/provider-keys/${p}`).set(auth).send({ key: `good-${p}-key-0123456789abcd` }).expect(200);
  }
};

/** Connect, collect JSON messages, resolve on close. */
const connect = (query = '', headers = {}) => new Promise((resolve) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/v1/s2s${query}`, { headers });
  const messages = [];
  ws.on('message', (data, isBinary) => { if (!isBinary) messages.push(JSON.parse(data.toString())); });
  ws.on('close', (code) => resolve({ code, messages, ws }));
  ws.on('error', () => {});
  ws.once('message', () => { if (messages[0]?.type === 'ready') resolve({ code: null, messages, ws }); });
});

describe('endpoints API', () => {
  it('creates an endpoint and shows its key exactly once', async () => {
    const { auth } = await newUser();
    const res = await createEndpoint(auth, { name: 'Support', instructions: 'Help with orders.', greeting: 'Hi!', language: 'hi-IN' }).expect(201);
    expect(res.body.key).toMatch(/^vk_live_[0-9a-f]{64}$/);
    expect(res.body.endpoint.keyPrefix).toBe(`${res.body.key.slice(0, 14)}…`);
    expect(res.body.endpoint.language).toBe('hi');
    expect(res.body.endpoint).not.toHaveProperty('keyHash');

    const list = await request(app).get('/api/v1/endpoints').set(auth).expect(200);
    expect(list.body.endpoints).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain(res.body.key);
    expect(JSON.stringify(list.body)).not.toContain('keyHash');
  });

  it('validates what it is given', async () => {
    const { auth } = await newUser();
    await createEndpoint(auth, {}).expect(400);
    await createEndpoint(auth, { name: 'x', voiceId: 'not-a-voice' }).expect(400);
    await createEndpoint(auth, { name: 'x', admin: true }).expect(400);
  });

  it('never lets one account touch another account’s endpoint', async () => {
    const owner = await newUser();
    const other = await newUser();
    const { body } = await createEndpoint(owner.auth).expect(201);
    const id = body.endpoint.id;
    await request(app).get(`/api/v1/endpoints/${id}`).set(other.auth).expect(404);
    await request(app).patch(`/api/v1/endpoints/${id}`).set(other.auth).send({ name: 'mine' }).expect(404);
    await request(app).post(`/api/v1/endpoints/${id}/rotate-key`).set(other.auth).expect(404);
    await request(app).post(`/api/v1/endpoints/${id}/test-token`).set(other.auth).expect(404);
    await request(app).delete(`/api/v1/endpoints/${id}`).set(other.auth).expect(404);
    await request(app).get('/api/v1/endpoints/not-an-id').set(owner.auth).expect(404);
    await request(app).get('/api/v1/endpoints').expect(401);
  });

  it('updates, pauses and deletes', async () => {
    const { auth } = await newUser();
    const { body } = await createEndpoint(auth).expect(201);
    const id = body.endpoint.id;
    const updated = await request(app).patch(`/api/v1/endpoints/${id}`).set(auth)
      .send({ instructions: 'Be brief.', status: 'paused', language: 'ta' }).expect(200);
    expect(updated.body.endpoint).toMatchObject({ instructions: 'Be brief.', status: 'paused', language: 'ta' });
    await request(app).delete(`/api/v1/endpoints/${id}`).set(auth).expect(200);
    expect(await Endpoint.countDocuments()).toBe(0);
  });

  it('rotating a key retires the old one', async () => {
    const { auth } = await newUser();
    const { body } = await createEndpoint(auth).expect(201);
    const rotated = await request(app).post(`/api/v1/endpoints/${body.endpoint.id}/rotate-key`).set(auth).expect(200);
    expect(rotated.body.key).not.toBe(body.key);
    const asKey = (key) => authenticate({ headers: { authorization: `Bearer ${key}` } }, new URL('http://x/'));
    expect((await asKey(body.key)).error.code).toBe('invalid_key');
    expect((await asKey(rotated.body.key)).endpoint).toBeTruthy();
  });

  it('issues a short-lived test token that only opens its own endpoint', async () => {
    const { auth } = await newUser();
    const { body } = await createEndpoint(auth).expect(201);
    const { body: t } = await request(app).post(`/api/v1/endpoints/${body.endpoint.id}/test-token`).set(auth).expect(200);
    const viaToken = await authenticate({ headers: {} }, new URL(`http://x/?token=${t.token}`));
    expect(String(viaToken.endpoint._id)).toBe(body.endpoint.id);
    // A normal login token is not a test token.
    const login = auth.Authorization.slice(7);
    expect((await authenticate({ headers: {} }, new URL(`http://x/?token=${login}`))).error.code).toBe('invalid_key');
  });

  it('describes the pipeline and lists recent sessions', async () => {
    const { user, auth } = await newUser();
    const { body } = await createEndpoint(auth).expect(201);
    const options = await request(app).get('/api/v1/endpoints/options').set(auth).expect(200);
    expect(options.body.options.pipeline.map(p => p.id)).toEqual(['deepgram', 'groq', 'cartesia']);
    expect(options.body.options.providerKeys.every(p => p.configured === false)).toBe(true);
    expect(options.body.options.languages.length).toBeGreaterThan(1);

    await Call.create({ twilioCallSid: 's2s_x', userId: user._id, endpointId: body.endpoint.id, customerName: 'Caller', phoneNumber: 'api', source: 'api', status: 'completed', duration: 42, transcription: 'User: hi' });
    const sessionsRes = await request(app).get(`/api/v1/endpoints/${body.endpoint.id}/sessions`).set(auth).expect(200);
    expect(sessionsRes.body.sessions[0]).toMatchObject({ seconds: 42, transcript: 'User: hi', status: 'completed' });
    const all = await request(app).get('/api/v1/endpoints/sessions').set(auth).expect(200);
    expect(all.body.sessions[0]).toMatchObject({ endpointId: body.endpoint.id, seconds: 42 });
    const other = await newUser();
    expect((await request(app).get('/api/v1/endpoints/sessions').set(other.auth).expect(200)).body.sessions).toHaveLength(0);
  });
});

describe('provider keys', () => {
  it('checks a key with the provider, stores it encrypted and shows only the last four', async () => {
    const { auth } = await newUser();
    const key = 'good-deepgram-key-0123456789wxyz';
    const res = await request(app).put('/api/v1/settings/provider-keys/deepgram').set(auth).send({ key }).expect(200);
    const deepgram = res.body.providers.find(p => p.id === 'deepgram');
    expect(deepgram).toMatchObject({ configured: true, last4: 'wxyz' });
    expect(JSON.stringify(res.body)).not.toContain(key);

    const read = await request(app).get('/api/v1/settings/provider-keys').set(auth).expect(200);
    expect(JSON.stringify(read.body)).not.toContain(key);

    await request(app).delete('/api/v1/settings/provider-keys/deepgram').set(auth).expect(200);
    const after = await request(app).get('/api/v1/settings/provider-keys').set(auth).expect(200);
    expect(after.body.providers.find(p => p.id === 'deepgram').configured).toBe(false);
  });

  it('refuses keys the provider rejects, and unknown providers', async () => {
    const { auth } = await newUser();
    const bad = await request(app).put('/api/v1/settings/provider-keys/groq').set(auth).send({ key: 'rejected-key-0123456789' }).expect(422);
    expect(bad.body.error).toContain('Groq');
    await request(app).put('/api/v1/settings/provider-keys/groq').set(auth).send({ key: 'short' }).expect(422);
    await request(app).put('/api/v1/settings/provider-keys/openai').set(auth).send({ key: 'good-key-0123456789' }).expect(404);
  });

  it('never fills a missing key from the platform’s own', async () => {
    const { user } = await newUser();
    const saved = { ...process.env };
    Object.assign(process.env, { DEEPGRAM_API_KEY: 'platform', GROQ_API_KEY: 'platform', CARTESIA_API_KEY: 'platform' });
    try {
      const { keys, missing } = await resolveSessionKeys(user._id);
      expect(missing).toEqual(['deepgram', 'groq', 'cartesia']);
      expect(Object.values(keys).every(v => v === null)).toBe(true);
    } finally {
      process.env = saved;
    }
  });
});

describe('/api/v1/s2s handshake', () => {
  it('refuses a missing or unknown key', async () => {
    const none = await connect();
    expect(none.code).toBe(4001);
    expect(none.messages[0].code).toBe('missing_key');
    const wrong = await connect(`?key=vk_live_${'0'.repeat(64)}`);
    expect(wrong.code).toBe(4001);
    expect(wrong.messages[0].code).toBe('invalid_key');
  });

  it('refuses until the owner has added all three provider keys', async () => {
    const { auth } = await newUser();
    const { body } = await createEndpoint(auth).expect(201);
    await request(app).put('/api/v1/settings/provider-keys/groq').set(auth).send({ key: 'good-groq-key-0123456789' }).expect(200);
    const res = await connect('', { Authorization: `Bearer ${body.key}` });
    expect(res.code).toBe(4009);
    expect(res.messages[0]).toMatchObject({ code: 'missing_provider_keys', missing: ['deepgram', 'cartesia'] });
    expect(sessions).toHaveLength(0);
  });

  it('refuses a paused endpoint and a bad audio format', async () => {
    const { auth } = await newUser();
    await addAllKeys(auth);
    const { body } = await createEndpoint(auth).expect(201);
    expect((await connect(`?key=${body.key}&sample_rate=12345`)).code).toBe(4400);
    expect((await connect(`?key=${body.key}&encoding=opus`)).code).toBe(4400);
    await request(app).patch(`/api/v1/endpoints/${body.endpoint.id}`).set(auth).send({ status: 'paused' }).expect(200);
    expect((await connect(`?key=${body.key}`)).code).toBe(4003);
  });

  it('starts a session on the owner’s keys, and caps live sessions per endpoint', async () => {
    const { user, auth } = await newUser();
    await addAllKeys(auth);
    const { body } = await createEndpoint(auth, { name: 'Support', language: 'ta' }).expect(201);

    const first = await connect(`?key=${body.key}&sample_rate=24000`);
    expect(first.messages[0].type).toBe('ready');
    expect(sessions[0]).toMatchObject({
      mode: 'api',
      inputEncoding: 'linear16',
      sampleRate: 24000,
      keys: { stt: 'good-deepgram-key-0123456789abcd', llm: 'good-groq-key-0123456789abcd', tts: 'good-cartesia-key-0123456789abcd' },
      endpoint: { id: body.endpoint.id, name: 'Support' },
    });
    const call = await Call.findOne({ twilioCallSid: sessions[0].callSid });
    expect(call).toMatchObject({ source: 'api', selectedLanguage: 'ta' });
    expect(String(call.userId)).toBe(String(user._id));
    expect((await Endpoint.findById(body.endpoint.id)).usage.sessions).toBe(1);

    // The limit is 1 in this suite.
    const second = await connect(`?key=${body.key}`);
    expect(second.code).toBe(4029);

    first.ws.close();
    await new Promise(r => setTimeout(r, 100));
    const third = await connect(`?key=${body.key}`);
    expect(third.messages[0].type).toBe('ready');
    third.ws.close();
    await new Promise(r => setTimeout(r, 50));
  });
});
