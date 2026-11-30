import { WebSocketServer } from 'ws';
import crypto from 'crypto';
import mongoose from 'mongoose';
import Endpoint from '../models/Endpoint.js';
import Call from '../models/Call.js';
import {
  hashEndpointKey, looksLikeEndpointKey, verifyTestToken, voiceFor, normalizeLanguage,
} from '../services/endpointAgent.js';
import { resolveSessionKeys, labelFor } from '../services/providerKeys.js';
import { handleSessionConnection } from '../controllers/mediaStreamController.js';
import logger from '../utils/logger.js';

/**
 * /api/v1/s2s -- speech-to-speech for developer endpoints.
 *
 * A client connects with an endpoint key, streams microphone audio in as binary
 * frames, and gets the agent's voice back as binary PCM16 plus JSON events (see
 * websocket/sessionOutput.js and API.md). The session itself runs on the same
 * engine as the in-browser sandbox, with one difference that matters: it runs
 * on the endpoint owner's own Deepgram, Groq and Cartesia keys. If any of them
 * is missing the session is refused -- it never falls back to the platform's.
 */

export const LIMITS = {
  perEndpoint: Number(process.env.S2S_MAX_SESSIONS_PER_ENDPOINT || 5),
  perUser: Number(process.env.S2S_MAX_SESSIONS_PER_USER || 10),
  sessionMinutes: Number(process.env.S2S_MAX_SESSION_MINUTES || 30),
};

const INPUT_RATES = new Set([8000, 16000, 22050, 24000, 32000, 44100, 48000]);

/** Close codes, also listed in API.md. */
export const CLOSE = {
  unauthorized: 4001,
  paused: 4003,
  missingKeys: 4009,
  badRequest: 4400,
  busy: 4029,
  failed: 1011,
};

const live = { byEndpoint: new Map(), byUser: new Map() };
const bump = (map, id, delta) => {
  const next = (map.get(id) || 0) + delta;
  if (next <= 0) map.delete(id);
  else map.set(id, next);
};

/** Test seam. */
export const _liveSessions = () => ({ endpoints: live.byEndpoint.size, users: live.byUser.size });

/**
 * Who is connecting. Accepts the endpoint key as a bearer token (servers) or as
 * `?key=` (browsers cannot set headers on a WebSocket), and the dashboard's
 * short-lived `?token=` for in-browser testing.
 *
 * @returns {Promise<{endpoint: object}|{error: {close: number, code: string, message: string}}>}
 */
export async function authenticate(req, url) {
  const header = req.headers.authorization || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  const key = bearer || url.searchParams.get('key');
  const testToken = url.searchParams.get('token');

  let endpoint = null;
  if (key) {
    if (!looksLikeEndpointKey(key)) {
      return { error: { close: CLOSE.unauthorized, code: 'invalid_key', message: 'That is not a Voicely endpoint key.' } };
    }
    endpoint = await Endpoint.findOne({ keyHash: hashEndpointKey(key) });
  } else if (testToken) {
    const claims = verifyTestToken(testToken);
    if (claims && mongoose.isValidObjectId(claims.endpointId)) {
      endpoint = await Endpoint.findOne({ _id: claims.endpointId, userId: claims.userId });
    }
  } else {
    return { error: { close: CLOSE.unauthorized, code: 'missing_key', message: 'Send your endpoint key as a Bearer token or as ?key=.' } };
  }

  if (!endpoint) {
    return { error: { close: CLOSE.unauthorized, code: 'invalid_key', message: 'This key is not valid, or the endpoint was deleted or its key rotated.' } };
  }
  if (endpoint.status !== 'active') {
    return { error: { close: CLOSE.paused, code: 'endpoint_paused', message: 'This endpoint is paused. Resume it in the dashboard.' } };
  }
  return { endpoint };
}

/** The input audio format, from `?encoding=` and `?sample_rate=`. */
export function parseAudioParams(url) {
  const encoding = (url.searchParams.get('encoding') || 'linear16').toLowerCase();
  if (encoding !== 'linear16' && encoding !== 'mulaw') {
    return { error: { close: CLOSE.badRequest, code: 'bad_encoding', message: 'encoding must be linear16 or mulaw.' } };
  }
  if (encoding === 'mulaw') return { inputEncoding: 'mulaw', sampleRate: 8000 };

  const rate = Number(url.searchParams.get('sample_rate') || 16000);
  if (!INPUT_RATES.has(rate)) {
    return { error: { close: CLOSE.badRequest, code: 'bad_sample_rate', message: `sample_rate must be one of ${[...INPUT_RATES].join(', ')}.` } };
  }
  return { inputEncoding: 'linear16', sampleRate: rate };
}

function refuse(ws, { close, code, message, ...rest }) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify({ type: 'error', code, message, ...rest }));
    // Close reasons are capped at 123 bytes by the protocol.
    ws.close(close, message.slice(0, 120));
    // Behind a proxy (Render) the closing handshake can stall, leaving the
    // client holding an open socket after it was told why. The close frame is
    // already sent, so ending the connection keeps the client's close code.
    const hardStop = setTimeout(() => {
      if (ws.readyState !== ws.CLOSED) ws.terminate();
    }, 1500);
    hardStop.unref?.();
  }
}

export function setupS2SWebSocket() {
  // 1 MB frames are far beyond any sane audio chunk; anything bigger is abuse.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  wss.on('connection', async (ws, req) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    let released = false;
    let endpointId = null;
    let userId = null;
    const release = () => {
      if (released || !endpointId) return;
      released = true;
      bump(live.byEndpoint, endpointId, -1);
      bump(live.byUser, userId, -1);
    };

    try {
      const url = new URL(req.url, `http://${req.headers.host}`);

      const auth = await authenticate(req, url);
      if (auth.error) return refuse(ws, auth.error);
      const { endpoint } = auth;

      const audio = parseAudioParams(url);
      if (audio.error) return refuse(ws, audio.error);

      endpointId = String(endpoint._id);
      userId = String(endpoint.userId);
      if ((live.byEndpoint.get(endpointId) || 0) >= LIMITS.perEndpoint
          || (live.byUser.get(userId) || 0) >= LIMITS.perUser) {
        endpointId = null;
        return refuse(ws, { close: CLOSE.busy, code: 'too_many_sessions', message: `At most ${LIMITS.perEndpoint} live sessions per endpoint and ${LIMITS.perUser} per account.` });
      }

      const { keys, missing } = await resolveSessionKeys(endpoint.userId);
      if (missing.length > 0) {
        endpointId = null;
        return refuse(ws, {
          close: CLOSE.missingKeys,
          code: 'missing_provider_keys',
          message: `Add your ${missing.map(labelFor).join(', ')} key${missing.length > 1 ? 's' : ''} on the Provider keys page. Endpoints run on your own provider keys.`,
          missing,
        });
      }

      bump(live.byEndpoint, endpointId, 1);
      bump(live.byUser, userId, 1);
      ws.on('close', release);

      const callSid = `s2s_${crypto.randomUUID()}`;
      await Call.create({
        twilioCallSid: callSid,
        userId: endpoint.userId,
        endpointId: endpoint._id,
        moduleName: endpoint.name,
        customerName: 'Caller',
        phoneNumber: 'api',
        selectedLanguage: normalizeLanguage(endpoint.language),
        selectedVoice: voiceFor(endpoint),
        source: 'api',
        status: 'in-progress',
      });
      await Endpoint.updateOne(
        { _id: endpoint._id },
        { $inc: { 'usage.sessions': 1 }, $set: { lastUsedAt: new Date() } }
      );

      logger.info(`S2S session ${callSid} on endpoint ${endpointId}`);
      if (ws.readyState !== ws.OPEN) return release();

      handleSessionConnection(ws, req, {
        mode: 'api',
        callSid,
        keys,
        inputEncoding: audio.inputEncoding,
        sampleRate: audio.sampleRate,
        maxSessionMs: LIMITS.sessionMinutes * 60 * 1000,
        endpoint: { id: endpointId, name: endpoint.name },
      });
    } catch (err) {
      logger.error('S2S connection failed', err);
      release();
      refuse(ws, { close: CLOSE.failed, code: 'internal_error', message: 'The session could not be started.' });
    }
  });

  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);
  heartbeat.unref?.();
  wss.on('close', () => clearInterval(heartbeat));

  return wss;
}
