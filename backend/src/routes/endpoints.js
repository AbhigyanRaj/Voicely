import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { protect } from '../middleware/auth.js';
import Endpoint from '../models/Endpoint.js';
import Call from '../models/Call.js';
import {
  newEndpointKey, signTestToken, isValidVoiceId, normalizeLanguage, supportedLanguages,
} from '../services/endpointAgent.js';
import { PIPELINE_PROVIDERS, describeProviderKeys } from '../services/providerKeys.js';
import { LIMITS } from '../websocket/s2sServer.js';
import logger from '../utils/logger.js';

/**
 * Developer endpoints: create a voice agent, get a key, connect to /api/v1/s2s.
 * Dashboard-only (JWT). The endpoint key itself only authenticates the stream.
 */
const router = express.Router();
router.use(protect);

const MAX_ENDPOINTS_PER_USER = Number(process.env.MAX_ENDPOINTS_PER_USER || 20);

const voiceId = z.string().trim().max(64).refine(isValidVoiceId, 'voiceId must be a Cartesia voice id').optional();
const fields = {
  name: z.string().trim().min(1, 'Give the endpoint a name').max(80),
  instructions: z.string().max(6000).optional(),
  greeting: z.string().trim().max(300).optional(),
  language: z.string().trim().max(16).optional(),
  voiceId,
};
const CreateSchema = z.object(fields).strict();
const UpdateSchema = z.object({
  ...fields,
  name: fields.name.optional(),
  status: z.enum(['active', 'paused']).optional(),
}).strict();

const badRequest = (res, error) =>
  res.status(400).json({ success: false, error: error.issues?.[0]?.message || 'Invalid request' });

/** The caller's own endpoint, or null (also for a malformed id). */
const ownEndpoint = (req, select = '') => {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  return Endpoint.findOne({ _id: req.params.id, userId: req.user._id }).select(select);
};

router.get('/options', async (req, res, next) => {
  try {
    res.json({
      success: true,
      options: {
        languages: supportedLanguages(),
        pipeline: PIPELINE_PROVIDERS,
        providerKeys: await describeProviderKeys(req.user._id),
        limits: { ...LIMITS, endpoints: MAX_ENDPOINTS_PER_USER },
        audio: {
          input: { encodings: ['linear16', 'mulaw'], defaultSampleRate: 16000 },
          output: { encoding: 'linear16', sampleRate: 24000 },
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const endpoints = await Endpoint.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json({ success: true, endpoints: endpoints.map(e => e.toPublic()) });
  } catch (err) {
    next(err);
  }
});

/** Every session across the caller's endpoints, newest first. */
router.get('/sessions', async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const calls = await Call.find({ userId: req.user._id, source: 'api' })
      .sort({ createdAt: -1 })
      .limit(limit)
      .select('endpointId moduleName status duration transcription createdAt');
    res.json({
      success: true,
      sessions: calls.map(c => ({
        id: String(c._id),
        endpointId: c.endpointId ? String(c.endpointId) : null,
        endpointName: c.moduleName,
        status: c.status,
        seconds: c.duration || 0,
        transcript: c.transcription || '',
        startedAt: c.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = CreateSchema.safeParse(req.body || {});
    if (!parsed.success) return badRequest(res, parsed.error);

    const count = await Endpoint.countDocuments({ userId: req.user._id });
    if (count >= MAX_ENDPOINTS_PER_USER) {
      return res.status(409).json({ success: false, error: `You can have up to ${MAX_ENDPOINTS_PER_USER} endpoints. Delete one to make another.` });
    }

    const key = newEndpointKey();
    const endpoint = await Endpoint.create({
      ...parsed.data,
      language: normalizeLanguage(parsed.data.language),
      voiceId: parsed.data.voiceId || '',
      userId: req.user._id,
      keyHash: key.hash,
      keyPrefix: key.prefix,
    });

    logger.info(`Endpoint ${endpoint._id} created by ${req.user._id}`);
    // The raw key is returned exactly once. Only its hash is stored.
    res.status(201).json({ success: true, endpoint: endpoint.toPublic(), key: key.raw });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const endpoint = await ownEndpoint(req);
    if (!endpoint) return res.status(404).json({ success: false, error: 'Endpoint not found' });
    res.json({ success: true, endpoint: endpoint.toPublic() });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const parsed = UpdateSchema.safeParse(req.body || {});
    if (!parsed.success) return badRequest(res, parsed.error);

    const endpoint = await ownEndpoint(req);
    if (!endpoint) return res.status(404).json({ success: false, error: 'Endpoint not found' });

    const update = { ...parsed.data };
    if (update.language !== undefined) update.language = normalizeLanguage(update.language);
    Object.assign(endpoint, update);
    await endpoint.save();
    // Applies to sessions started from now on; live sessions keep their prompt.
    res.json({ success: true, endpoint: endpoint.toPublic() });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/rotate-key', async (req, res, next) => {
  try {
    const endpoint = await ownEndpoint(req);
    if (!endpoint) return res.status(404).json({ success: false, error: 'Endpoint not found' });

    const key = newEndpointKey();
    endpoint.keyHash = key.hash;
    endpoint.keyPrefix = key.prefix;
    await endpoint.save();
    logger.info(`Endpoint ${endpoint._id} key rotated`);
    res.json({ success: true, endpoint: endpoint.toPublic(), key: key.raw });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const endpoint = await ownEndpoint(req);
    if (!endpoint) return res.status(404).json({ success: false, error: 'Endpoint not found' });
    await endpoint.deleteOne();
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/** A 10-minute token for testing the endpoint from the dashboard, without its key. */
router.post('/:id/test-token', async (req, res, next) => {
  try {
    const endpoint = await ownEndpoint(req);
    if (!endpoint) return res.status(404).json({ success: false, error: 'Endpoint not found' });
    res.json({ success: true, token: signTestToken(endpoint), expiresIn: 600 });
  } catch (err) {
    next(err);
  }
});

/** The endpoint's most recent sessions, with transcripts. */
router.get('/:id/sessions', async (req, res, next) => {
  try {
    const endpoint = await ownEndpoint(req);
    if (!endpoint) return res.status(404).json({ success: false, error: 'Endpoint not found' });
    const calls = await Call.find({ endpointId: endpoint._id, userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .select('status duration transcription createdAt');
    res.json({
      success: true,
      sessions: calls.map(c => ({
        id: String(c._id),
        status: c.status,
        seconds: c.duration || 0,
        transcript: c.transcription || '',
        startedAt: c.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
