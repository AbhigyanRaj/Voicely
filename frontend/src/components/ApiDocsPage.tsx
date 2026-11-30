import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { s2sUrl } from '../lib/endpoints';

/**
 * Public docs for developer endpoints: one WebSocket, speech in, speech out.
 * Mirrors API.md at the repository root; keep the two in step.
 */

const Code: React.FC<{ code: string; label?: string }> = ({ code, label }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="border border-rule rounded-panel bg-white mb-5 overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-rule bg-paper-2">
        <span className="text-[12px] text-ink-3">{label}</span>
        <button
          onClick={() => { navigator.clipboard.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {}); }}
          className="text-[12px] text-signal hover:underline"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="text-[12.5px] leading-relaxed p-3.5 overflow-x-auto"><code>{code}</code></pre>
    </div>
  );
};

const H2: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
  <h2 id={id} className="font-display text-[21px] font-semibold mt-11 mb-3 scroll-mt-6">{children}</h2>
);
const P: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-[15px] text-ink-2 leading-relaxed mb-4">{children}</p>
);
const C: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <code className="text-[13px] bg-paper-2 px-1 py-0.5 rounded">{children}</code>
);

const Table: React.FC<{ head: string[]; rows: React.ReactNode[][] }> = ({ head, rows }) => (
  <div className="overflow-x-auto mb-5">
    <table className="w-full text-[14px] border-collapse">
      <thead>
        <tr>{head.map(h => <th key={h} className="text-left font-medium text-ink-3 border-b border-rule py-2 pr-4">{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => <td key={j} className="align-top border-b border-rule py-2 pr-4 text-ink-2">{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  </div>
);

const ApiDocsPage: React.FC = () => {
  const url = s2sUrl();

  const node = `// Talk to an endpoint from a WAV file: node talk.mjs question.wav
// The WAV must be 16 kHz, mono, 16-bit. The reply is saved as reply.pcm (PCM16, 24 kHz, mono).
import WebSocket from 'ws';
import { readFileSync, writeFileSync } from 'fs';

const pcm = readFileSync(process.argv[2]).subarray(44); // skip the 44-byte WAV header
const ws = new WebSocket('${url}?sample_rate=16000', {
  headers: { Authorization: \`Bearer \${process.env.VOICELY_KEY}\` },
});

const reply = [];
ws.on('message', (data, isBinary) => {
  if (isBinary) return reply.push(data);
  const msg = JSON.parse(data);
  if (msg.type === 'transcript' && msg.final) console.log(\`\${msg.role}: \${msg.text}\`);
  if (msg.type === 'error') console.error(msg.code, msg.message);
  if (msg.type !== 'ready') return;

  // Send 20 ms frames in real time (640 bytes at 16 kHz), then silence so the turn ends.
  let at = 0;
  const timer = setInterval(() => {
    ws.send(at < pcm.length ? pcm.subarray(at, at + 640) : Buffer.alloc(640));
    at += 640;
    if (at > pcm.length + 640 * 400) { clearInterval(timer); ws.send(JSON.stringify({ type: 'stop' })); }
  }, 20);
});
ws.on('close', (code, reason) => {
  writeFileSync('reply.pcm', Buffer.concat(reply));
  console.log('closed', code, reason.toString());
});`;

  const browser = `// In the browser. Browsers cannot set WebSocket headers, so the key goes in the URL:
// keep it on your server and hand the page a URL only when a session starts.
const ctx = new AudioContext();
const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
const ws = new WebSocket(\`${url}?key=\${KEY}&sample_rate=\${ctx.sampleRate}\`);
ws.binaryType = 'arraybuffer';

let playhead = 0, playing = [];
ws.onmessage = async (e) => {
  if (e.data instanceof ArrayBuffer) {                  // agent voice: PCM16, 24 kHz
    const pcm = new Int16Array(e.data);
    const buf = ctx.createBuffer(1, pcm.length, 24000);
    buf.getChannelData(0).set(Float32Array.from(pcm, s => s / 32768));
    const src = ctx.createBufferSource();
    src.buffer = buf; src.connect(ctx.destination);
    playhead = Math.max(playhead, ctx.currentTime); src.start(playhead); playhead += buf.duration;
    playing.push(src);
    return;
  }
  const msg = JSON.parse(e.data);
  if (msg.type === 'interrupt') { playing.forEach(s => s.stop()); playing = []; playhead = 0; }
  if (msg.type === 'ready') {
    // Any worklet that posts Int16 frames works; Voicely's is at /audio-processor.js.
    await ctx.audioWorklet.addModule('/audio-processor.js');
    const node = new AudioWorkletNode(ctx, 'audio-processor');
    node.port.onmessage = (m) => m.data.type === 'audio' && ws.send(m.data.buffer);
    ctx.createMediaStreamSource(mic).connect(node);
    node.connect(ctx.destination);
  }
};`;

  const python = `# pip install websockets
import asyncio, json, os, websockets

async def main():
    url = "${url}?sample_rate=16000"
    headers = {"Authorization": f"Bearer {os.environ['VOICELY_KEY']}"}
    async with websockets.connect(url, additional_headers=headers) as ws:
        async for message in ws:
            if isinstance(message, bytes):
                handle_agent_audio(message)      # PCM16, 24 kHz, mono
                continue
            event = json.loads(message)
            if event["type"] == "ready":
                asyncio.create_task(stream_microphone(ws))   # await ws.send(pcm16_bytes)
            elif event["type"] == "transcript" and event["final"]:
                print(event["role"], event["text"])

asyncio.run(main())`;

  return (
    <div className="min-h-screen bg-paper">
      <div className="max-w-[78ch] mx-auto px-6 pt-12 pb-24">
        <Link to="/endpoints" className="text-[13px] text-ink-3 hover:text-signal">← Endpoints</Link>
        <h1 className="font-display text-[34px] font-semibold tracking-tight mt-4 mb-3">Speech to speech API</h1>
        <P>
          One WebSocket. Stream a caller’s voice in and get your agent’s voice back, with live transcripts,
          interruptions handled for you and sub-second turns. Each endpoint is an agent you configure in the
          dashboard, with its own key.
        </P>

        <H2 id="start">Get started</H2>
        <ol className="list-decimal pl-5 space-y-2 text-[15px] text-ink-2 leading-relaxed mb-4">
          <li>
            In <Link to="/settings#provider-keys" className="text-signal hover:underline">Settings</Link>, add your own Deepgram,
            Groq and Cartesia keys. Endpoints run on your accounts: Deepgram hears, Groq thinks, Cartesia speaks.
          </li>
          <li>In <Link to="/endpoints" className="text-signal hover:underline">Endpoints</Link>, create an endpoint and copy its key. It is shown once.</li>
          <li>Connect to <C>{url}</C> and stream audio.</li>
        </ol>

        <H2 id="connect">Connect</H2>
        <Table
          head={['', 'Value']}
          rows={[
            ['URL', <C>{url}</C>],
            ['Key', <>Header <C>Authorization: Bearer vk_live_…</C>, or <C>?key=vk_live_…</C> where headers are not possible (browsers)</>],
            ['encoding', <><C>linear16</C> (default) or <C>mulaw</C> (8 kHz telephony)</>],
            ['sample_rate', <>For linear16: 8000, 16000 (default), 22050, 24000, 32000, 44100 or 48000</>],
          ]}
        />
        <P>
          Wait for <C>ready</C> before sending audio. Send the microphone as binary frames of little-endian 16-bit mono PCM
          at your sample rate, about 20 ms each. The agent’s voice comes back as binary frames of 16-bit mono PCM at 24 kHz.
        </P>

        <H2 id="events">Events</H2>
        <P>Everything that is not audio is a JSON text frame with a <C>type</C>.</P>
        <Table
          head={['type', 'When', 'Fields']}
          rows={[
            [<C>ready</C>, 'The session is live. Start sending audio.', <><C>session_id</C>, <C>input</C>, <C>output</C>, <C>endpoint</C></>],
            [<C>transcript</C>, 'Words, as they are heard and spoken. Partials are replaced by the next message of the same role.', <><C>role</C> user | agent, <C>text</C>, <C>final</C></>],
            [<C>interrupt</C>, 'The caller talked over the agent. Stop playing any agent audio you have queued.', '—'],
            [<C>latency</C>, 'Time from the caller finishing to the first audio of the reply.', <><C>turn</C>, <C>ms</C></>],
            [<C>error</C>, 'Something failed. The message says what to do.', <><C>code</C>, <C>message</C></>],
            [<C>end</C>, 'The session ended (time limit). The socket closes next.', <C>reason</C>],
          ]}
        />
        <P>To end a session, send <C>{'{"type":"stop"}'}</C> or close the socket. The transcript is kept under the endpoint’s sessions.</P>

        <H2 id="errors">Close codes</H2>
        <Table
          head={['Code', 'Meaning']}
          rows={[
            ['4001', 'Missing or invalid key (or the key was rotated)'],
            ['4003', 'The endpoint is paused'],
            ['4009', 'Your Deepgram, Groq or Cartesia key is missing. The error lists which'],
            ['4029', 'Too many live sessions on this endpoint or account'],
            ['4400', 'Unsupported encoding or sample_rate'],
            ['1011', 'The session could not start. Usually a provider rejected your key'],
          ]}
        />

        <H2 id="limits">Limits</H2>
        <P>
          5 live sessions per endpoint, 10 per account, 30 minutes per session and 20 endpoints per account.
          Provider usage is billed to you by Deepgram, Groq and Cartesia. Voicely does not charge for endpoints.
        </P>

        <H2 id="examples">Examples</H2>
        <Code label="Node: a WAV file in, the reply out" code={node} />
        <Code label="Browser: microphone and speakers" code={browser} />
        <Code label="Python" code={python} />
      </div>
    </div>
  );
};

export default ApiDocsPage;
