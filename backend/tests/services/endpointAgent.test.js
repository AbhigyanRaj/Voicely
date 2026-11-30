import { toPcm16, createSessionOutput } from '../../src/websocket/sessionOutput.js';
import {
  newEndpointKey, hashEndpointKey, looksLikeEndpointKey, buildEndpointPrompt, endpointModule, voiceFor,
} from '../../src/services/endpointAgent.js';

describe('audio sent to endpoint clients', () => {
  it('converts wideband float PCM to PCM16, clamped', () => {
    const f = Buffer.alloc(16);
    [0, 1, -1, 2].forEach((v, i) => f.writeFloatLE(v, i * 4));
    const out = toPcm16(f.toString('base64'), 'pcm_f32le');
    expect([0, 1, 2, 3].map(i => out.readInt16LE(i * 2))).toEqual([0, 32767, -32768, 32767]);
  });

  it('decodes mu-law silence to zero and passes linear16 through', () => {
    const silence = toPcm16(Buffer.from([0xff, 0x7f]).toString('base64'), 'mulaw');
    expect([silence.readInt16LE(0), silence.readInt16LE(2)]).toEqual([0, 0]);
    const raw = Buffer.from([1, 2, 3, 4]);
    expect(toPcm16(raw, 'linear16')).toBe(raw);
  });

  it('speaks a different protocol per mode', () => {
    const sent = [];
    const ws = { OPEN: 1, readyState: 1, send: (d, o) => sent.push({ d, binary: Boolean(o?.binary) }) };
    const api = createSessionOutput(ws, { mode: 'api' });
    api.clear('s');
    api.transcript({ source: 'ai', text: 'Hi', isFinal: true });
    api.media('s', Buffer.alloc(8).toString('base64'), 'pcm_f32le', 24000);
    expect(JSON.parse(sent[0].d)).toEqual({ type: 'interrupt' });
    expect(JSON.parse(sent[1].d)).toEqual({ type: 'transcript', role: 'agent', text: 'Hi', final: true });
    expect(sent[2].binary).toBe(true);

    sent.length = 0;
    const sandbox = createSessionOutput(ws);
    sandbox.clear('s');
    sandbox.transcript({ source: 'ai', text: 'Hi', isFinal: true });
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0].d)).toEqual({ event: 'clear', streamSid: 's' });
  });
});

describe('endpoint keys and prompts', () => {
  it('makes keys that only match their own hash', () => {
    const a = newEndpointKey();
    const b = newEndpointKey();
    expect(looksLikeEndpointKey(a.raw)).toBe(true);
    expect(a.hash).toBe(hashEndpointKey(a.raw));
    expect(a.hash).not.toBe(b.hash);
    expect(looksLikeEndpointKey('vk_dev_123')).toBe(false);
  });

  it('builds a voice prompt from the developer’s instructions, in the chosen language', () => {
    const prompt = buildEndpointPrompt({ name: 'Bot', instructions: 'You book dental appointments.', language: 'hi' });
    expect(prompt).toContain('You book dental appointments.');
    expect(prompt).toContain('Hindi');
    expect(prompt).not.toContain('IDENTITY FIRST');
    expect(buildEndpointPrompt({ name: 'Bot', instructions: '', language: 'en-US' })).toContain('called Bot');
  });

  it('opens with the greeting, or waits when there is none', () => {
    expect(endpointModule({ name: 'x', greeting: ' Hello! ' }).getGreeting()).toBe('Hello!');
    expect(endpointModule({ name: 'x', greeting: '' }).getGreeting()).toBe('');
  });

  it('uses the endpoint voice when valid, else the language default', () => {
    expect(voiceFor({ language: 'en-US', voiceId: '11111111-2222-3333-4444-555555555555' })).toBe('11111111-2222-3333-4444-555555555555');
    expect(voiceFor({ language: 'en-US', voiceId: 'nope' })).toMatch(/^[0-9a-f-]{36}$/);
  });
});
