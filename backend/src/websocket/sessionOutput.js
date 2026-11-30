/**
 * How a voice session talks back to its client.
 *
 * The session engine (controllers/mediaStreamController.js) is shared by two
 * clients with different wire protocols:
 *
 *  - the in-browser sandbox, which has always received JSON `event` messages
 *    with base64 audio, and transcripts over the separate /live-call socket;
 *  - developer endpoints (/api/v1/s2s), which get a smaller protocol: agent
 *    audio as binary PCM16 frames, everything else as JSON `type` messages on the
 *    same socket.
 *
 * The engine calls these methods and never formats a message itself, so the two
 * protocols cannot drift into each other.
 */

/** Output format of an endpoint session: what `ready` announces and media is converted to. */
export const API_OUTPUT = { encoding: 'linear16', sample_rate: 24000 };

const MULAW_BIAS = 0x84;

function mulawToInt16(byte) {
  const u = ~byte & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + MULAW_BIAS) << exponent;
  sample -= MULAW_BIAS;
  return sign ? -sample : sample;
}

/**
 * Convert one engine audio frame to little-endian PCM16.
 *
 * @param {string} payload  base64 audio, as the TTS and greeting paths produce it
 * @param {string} encoding 'pcm_f32le' (wideband), 'mulaw' or 'linear16'
 * @returns {Buffer}
 */
export function toPcm16(payload, encoding) {
  const input = Buffer.isBuffer(payload) ? payload : Buffer.from(payload, 'base64');

  if (encoding === 'pcm_f32le') {
    const samples = Math.floor(input.length / 4);
    const out = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i++) {
      const f = Math.max(-1, Math.min(1, input.readFloatLE(i * 4)));
      out.writeInt16LE(f < 0 ? Math.round(f * 0x8000) : Math.round(f * 0x7fff), i * 2);
    }
    return out;
  }

  if (encoding === 'mulaw' || encoding === 'pcm_mulaw') {
    const out = Buffer.alloc(input.length * 2);
    for (let i = 0; i < input.length; i++) out.writeInt16LE(mulawToInt16(input[i]), i * 2);
    return out;
  }

  return input; // already linear16
}

/**
 * @param {import('ws').WebSocket} ws
 * @param {{mode?: 'sandbox'|'api'}} [options]
 */
export function createSessionOutput(ws, { mode = 'sandbox' } = {}) {
  const open = () => ws.readyState === ws.OPEN;
  const json = (message) => {
    if (open()) ws.send(JSON.stringify(message));
  };

  if (mode !== 'api') {
    return {
      mode,
      media: (streamSid, payload, encoding, sampleRate) =>
        json({ event: 'media', streamSid, media: { payload, encoding, sampleRate } }),
      clear: (streamSid) => json({ event: 'clear', streamSid }),
      latency: (turnLatency) => json(turnLatency),
      voiceError: (message) => json({ event: 'voice_error', message }),
      ready: () => json({ event: 'ready' }),
      end: () => json({ event: 'end' }),
      error: (message) => json({ event: 'error', message }),
      promptUpdated: (result) => json({ event: 'prompt_updated', ...result }),
      // The sandbox reads transcripts from the /live-call socket instead.
      transcript: () => {},
    };
  }

  return {
    mode,
    media: (_streamSid, payload, encoding) => {
      if (!open()) return;
      const pcm = toPcm16(payload, encoding);
      if (pcm.length > 0) ws.send(pcm, { binary: true });
    },
    // The caller started talking over the agent: drop any agent audio still queued.
    clear: () => json({ type: 'interrupt' }),
    latency: (turnLatency) => json({
      type: 'latency',
      turn: turnLatency.turnId,
      ms: turnLatency.ms,
      ...(turnLatency.stages ? { stages: turnLatency.stages } : {}),
    }),
    voiceError: (message) => json({ type: 'error', code: 'tts_failed', message }),
    ready: (info = {}) => json({ type: 'ready', ...info }),
    end: (reason = 'agent_ended') => json({ type: 'end', reason }),
    error: (message, code = 'session_failed') => json({ type: 'error', code, message }),
    promptUpdated: () => {},
    transcript: ({ source, text, isFinal }) => {
      // An empty partial means "the agent's half-spoken sentence was abandoned".
      json({ type: 'transcript', role: source === 'ai' ? 'agent' : 'user', text: text || '', final: Boolean(isFinal) });
    },
  };
}
