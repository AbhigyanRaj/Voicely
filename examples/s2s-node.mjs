#!/usr/bin/env node
/**
 * Talk to a Voicely endpoint from a WAV file.
 *
 *   npm install ws
 *   VOICELY_KEY=vk_live_... node s2s-node.mjs question.wav [wss://host/api/v1/s2s]
 *
 * The WAV must be 16-bit mono PCM at 8, 16, 22.05, 24, 32, 44.1 or 48 kHz. It is
 * streamed in real time, followed by silence so the agent knows the turn is over.
 * The agent's voice is saved to reply.wav (24 kHz mono) and the conversation is
 * printed as it happens.
 */
import WebSocket from 'ws';
import { readFileSync, writeFileSync } from 'fs';

const [file, url = 'wss://voicely-api-qj5r.onrender.com/api/v1/s2s'] = process.argv.slice(2);
const key = process.env.VOICELY_KEY;
if (!file || !key) {
  console.error('Usage: VOICELY_KEY=vk_live_... node s2s-node.mjs question.wav [url]');
  process.exit(1);
}

/** The format and PCM samples of a WAV file. */
function readWav(path) {
  const buf = readFileSync(path);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Not a WAV file');
  let offset = 12, format = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      format = { channels: buf.readUInt16LE(offset + 10), sampleRate: buf.readUInt32LE(offset + 12), bits: buf.readUInt16LE(offset + 22) };
    } else if (id === 'data') {
      if (!format || format.channels !== 1 || format.bits !== 16) throw new Error('The WAV must be 16-bit mono PCM');
      return { ...format, pcm: buf.subarray(offset + 8, offset + 8 + size) };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error('No audio data in the WAV');
}

function writeWav(path, pcm, sampleRate) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  writeFileSync(path, Buffer.concat([header, pcm]));
}

const wav = readWav(file);
const frameBytes = Math.round(wav.sampleRate * 0.02) * 2; // 20 ms
const silenceFrames = 150;                                // 3 s, so the agent can answer
const ws = new WebSocket(`${url}?sample_rate=${wav.sampleRate}`, { headers: { Authorization: `Bearer ${key}` } });

const reply = [];
let outputRate = 24000;
let timer = null;

ws.on('message', (data, isBinary) => {
  if (isBinary) { reply.push(data); return; }
  const msg = JSON.parse(data.toString());
  if (msg.type === 'ready') {
    outputRate = msg.output?.sample_rate || outputRate;
    console.log(`connected: ${msg.endpoint?.name} (${msg.language})`);
    let at = 0, silence = 0;
    timer = setInterval(() => {
      if (at < wav.pcm.length) {
        ws.send(wav.pcm.subarray(at, at + frameBytes));
        at += frameBytes;
      } else if (silence++ < silenceFrames) {
        ws.send(Buffer.alloc(frameBytes));
      } else {
        clearInterval(timer);
        setTimeout(() => ws.send(JSON.stringify({ type: 'stop' })), 4000);
      }
    }, 20);
  } else if (msg.type === 'transcript' && msg.final) {
    console.log(`${msg.role === 'agent' ? 'Agent' : 'You  '}: ${msg.text}`);
  } else if (msg.type === 'latency') {
    console.log(`       (reply started ${msg.ms} ms after you stopped)`);
  } else if (msg.type === 'error') {
    console.error(`error ${msg.code}: ${msg.message}`);
  }
});

ws.on('close', (code, reason) => {
  if (timer) clearInterval(timer);
  const audio = Buffer.concat(reply);
  if (audio.length) writeWav('reply.wav', audio, outputRate);
  console.log(`closed ${code} ${reason}`.trim() + (audio.length ? ' -> reply.wav' : ''));
});
ws.on('error', (err) => console.error('connection failed:', err.message));
