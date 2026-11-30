# Voicely

**Real-time voice agents in Indian languages, and a speech-to-speech API to build your own.**

Talk to an agent in the browser in seconds, or create an endpoint, get a key, and stream a caller's voice in and the agent's voice back over one WebSocket.

[withvoicely.in](https://withvoicely.in) · [API docs](./API.md)

---

## Two ways to use it

| | Sandbox | Endpoints (API) |
| :--- | :--- | :--- |
| **What** | Talk to a demo agent or your own script in the browser | Your own voice agent, reachable from any app over `wss://…/api/v1/s2s` |
| **Who pays the providers** | Voicely (time-limited sessions) | You: sessions run on **your own** Deepgram, Groq and Cartesia keys |
| **Setup** | None | Add three provider keys in Settings, create an endpoint, copy its key |

Endpoint sessions never fall back to Voicely's keys: if one of the three is missing, the session is refused with a message saying which.

## Endpoints in three steps

1. **Settings → Provider keys.** Paste your Deepgram, Groq and Cartesia keys. Each is checked with its provider, stored encrypted, and never shown again (only its last four characters).
2. **Endpoints → New endpoint.** Give it a name, instructions, an optional first line, a language and a voice. Copy the `vk_live_…` key; only its hash is stored.
3. **Connect.**

```js
import WebSocket from 'ws';

const ws = new WebSocket('wss://<your-api-host>/api/v1/s2s?sample_rate=16000', {
  headers: { Authorization: `Bearer ${process.env.VOICELY_KEY}` },
});

ws.on('message', (data, isBinary) => {
  if (isBinary) return speaker.play(data);          // agent voice: PCM16, 24 kHz, mono
  const msg = JSON.parse(data);
  if (msg.type === 'ready') mic.on('frame', (pcm16) => ws.send(pcm16)); // 16 kHz PCM16 frames
  if (msg.type === 'transcript') console.log(msg.role, msg.text);
  if (msg.type === 'interrupt') speaker.stop();      // the caller talked over the agent
});
```

The full protocol (events, close codes, limits, Node, browser and Python examples) is in [API.md](./API.md). A runnable client that talks to an endpoint from a WAV file is in [`examples/s2s-node.mjs`](./examples/s2s-node.mjs).

You can also test any endpoint from the dashboard (**Test → Talk to it**). It uses the same protocol, on your keys, with a 10-minute token instead of the endpoint key.

## What makes the conversation feel live

Every session, sandbox or endpoint, runs on the same engine:

- **Streaming everywhere:** Deepgram streams the transcript, Groq streams the reply, and Cartesia speaks each clause as soon as it is written.
- **Speculative replies:** the reply starts generating from the interim transcript while Deepgram is still deciding the caller has finished.
- **Barge-in:** the caller can interrupt at any time. Interruptions are gated on speech energy, word count and confidence, so a cough does not cut the agent off.
- **Backchannel:** a short "mm" or "हाँ" fills the gap while the reply is on its way.
- **Six languages:** English, Hindi, Tamil, Telugu, Marathi and Bengali, each with its own speech model and voices. The agent is told to speak only the chosen language.

Turn latency (caller stops speaking → first audio of the reply) is measured on every turn and published at `GET /api/v1/metrics` as `turn.mouth_to_ear`.

## Architecture

```mermaid
graph LR
    B[Browser sandbox] -- "/api/streams/browser" --> E
    C[Your app] -- "/api/v1/s2s + vk_live key" --> S[S2S gateway<br/>key check, owner's provider keys,<br/>limits]
    S --> E[Session engine<br/>turn taking, barge-in,<br/>speculation, backchannel]
    E <--> D[Deepgram<br/>speech to text]
    E <--> G[Groq<br/>language model]
    E <--> T[Cartesia<br/>text to speech]
    E --> M[(MongoDB<br/>endpoints, sessions,<br/>encrypted keys)]
    W[Dashboard<br/>React] -- REST --> A[API<br/>Express] --> M
```

- **Sandbox** sessions use Voicely's keys and the original sandbox protocol.
- **Endpoint** sessions go through the S2S gateway (`backend/src/websocket/s2sServer.js`). It authenticates the key, loads and decrypts the owner's three provider keys, enforces limits, records the session and hands it to the same engine (`backend/src/controllers/mediaStreamController.js`) with a binary + JSON protocol (`backend/src/websocket/sessionOutput.js`).

## Tech stack

| Layer | Technology |
| :--- | :--- |
| Backend | Node.js 20, Express, `ws`, Mongoose, Zod, pino |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, TanStack Query, React Router |
| Voice | Deepgram (nova-2 / nova-3), Groq, Cartesia (WebSocket streaming) |
| Data | MongoDB; provider keys encrypted with AES-256 |
| Tests | Jest + mongodb-memory-server (backend), Vitest + Testing Library (frontend) |
| Hosting | Render (backend, Docker), Vercel (frontend) |

## Run it yourself

Requires Node 20 and MongoDB.

```bash
git clone https://github.com/AbhigyanRaj/Voicely.git && cd Voicely

cd backend
cp .env.example .env        # MONGODB_URI, JWT_SECRET, ENCRYPTION_KEY, and the platform's
npm install                 # DEEPGRAM_API_KEY, GROQ_API_KEY, CARTESIA_API_KEY (used by the sandbox)
npm run dev                 # http://localhost:5001

cd ../frontend
cp .env.example .env        # VITE_API_URL=http://localhost:5001/api/v1, VITE_WS_URL=ws://localhost:5001
npm install
npm run dev                 # http://localhost:5173
```

Optional backend settings for endpoints:

| Variable | Default | |
| :--- | :--- | :--- |
| `S2S_MAX_SESSIONS_PER_ENDPOINT` | 5 | Live sessions per endpoint |
| `S2S_MAX_SESSIONS_PER_USER` | 10 | Live sessions per account |
| `S2S_MAX_SESSION_MINUTES` | 30 | Longest session |
| `MAX_ENDPOINTS_PER_USER` | 20 | Endpoints per account |

## Tests

```bash
cd backend && npm test      # 432 tests, including the session engine end to end with fake providers
cd frontend && npm test     # component tests
```

CI (`.github/workflows/ci.yml`) runs both suites, the frontend typecheck and the production build on every push to `main`.

## Project structure

```
backend/src
  controllers/mediaStreamController.js   the session engine (sandbox and endpoints)
  websocket/s2sServer.js                 /api/v1/s2s: auth, provider keys, limits
  websocket/sessionOutput.js             the two wire protocols
  routes/endpoints.js                    endpoint CRUD, key rotation, test tokens, sessions
  routes/settings.js                     provider keys (checked, encrypted, masked)
  services/                              Deepgram, Cartesia, turn handling, barge-in, backchannel
  config/languages.js                    languages, speech models and default voices
frontend/src
  components/EndpointsPage.tsx           create, test, edit, rotate, sessions
  components/ProviderKeysSection.tsx     Settings > Provider keys
  components/ApiDocsPage.tsx             /developer/docs
  components/VoiceSandbox.tsx            the in-browser sandbox
examples/s2s-node.mjs                    a WAV file in, the agent's reply out
```

## Deployment

- **Backend:** Render web service from `backend/Dockerfile` (Node 20). Set the variables in `backend/.env.example`. WebSockets are served on the same port.
- **Frontend:** Vercel, building `frontend` with `VITE_API_URL` and `VITE_WS_URL` pointing at the backend.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md).
