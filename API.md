# Voicely speech-to-speech API

One WebSocket per conversation: stream a caller's voice in, get your agent's voice back, with live transcripts, interruptions and sub-second turns.

Production host: `wss://voicely-api-qj5r.onrender.com` (REST under `https://voicely-api-qj5r.onrender.com/api/v1`).

## Before you connect

1. **Provider keys.** In the dashboard, Settings → Provider keys, add your own **Deepgram** (speech to text), **Groq** (language model) and **Cartesia** (text to speech) keys. Sessions run on your accounts and are billed to you by those providers. Voicely never substitutes its own keys: if one is missing, the session is refused (close code `4009`).
2. **An endpoint.** Endpoints → New endpoint: name, instructions, optional first line, language, voice. You get a key like `vk_live_…` once. Only its hash is stored; if you lose it, make a new one (the old one stops working at once).

## Connect

```
wss://voicely-api-qj5r.onrender.com/api/v1/s2s?sample_rate=16000
Authorization: Bearer vk_live_...
```

| Parameter | Values |
| :--- | :--- |
| Key | `Authorization: Bearer vk_live_…` header, or `?key=vk_live_…` where headers are impossible (browsers). Keep keys on your server. |
| `encoding` | `linear16` (default) or `mulaw` (8 kHz) |
| `sample_rate` | For `linear16`: `8000`, `16000` (default), `22050`, `24000`, `32000`, `44100`, `48000` |

## Audio

- **In:** binary frames of little-endian, signed 16-bit, mono PCM at your `sample_rate` (or 8 kHz mu-law), about 20 ms each. Start sending after `ready`; audio sent before it is dropped.
- **Out:** binary frames of little-endian, signed 16-bit, mono PCM at **24 kHz**. Play them back to back.

## Events (JSON text frames)

| `type` | Meaning | Fields |
| :--- | :--- | :--- |
| `ready` | The session is live | `session_id`, `endpoint {id, name}`, `language`, `input {encoding, sample_rate}`, `output {encoding, sample_rate}` |
| `transcript` | Words heard (`user`) or spoken (`agent`). A non-final message is replaced by the next one of the same role. An empty agent partial means the agent was interrupted and that sentence was abandoned. | `role`, `text`, `final` |
| `interrupt` | The caller talked over the agent. Drop any agent audio you have queued. | |
| `latency` | Time from the caller finishing to the first audio of the reply | `turn`, `ms`, `stages {think, speak}` |
| `error` | Something failed | `code`, `message` (and `missing` for `missing_provider_keys`) |
| `end` | The session ended, for example at the time limit. The socket closes next. | `reason` |

Example:

```json
{"type":"ready","session_id":"674a…","endpoint":{"id":"674a…","name":"Order support"},"language":"English","input":{"encoding":"linear16","sample_rate":16000},"output":{"encoding":"linear16","sample_rate":24000}}
{"type":"transcript","role":"agent","text":"Hi, this is Acme support.","final":true}
{"type":"transcript","role":"user","text":"Where is my order","final":true}
{"type":"latency","turn":1,"ms":712,"stages":{"think":388,"speak":324}}
```

**From the client:** binary audio, and `{"type":"stop"}` to end the session (or just close the socket). The transcript is saved under the endpoint's sessions in the dashboard.

## Close codes

| Code | Meaning |
| :--- | :--- |
| `4001` | Missing or invalid key, or the key was rotated |
| `4003` | The endpoint is paused |
| `4009` | A provider key (Deepgram, Groq or Cartesia) is missing; the error lists which |
| `4029` | Too many live sessions on this endpoint or account |
| `4400` | Unsupported `encoding` or `sample_rate` |
| `1011` | The session could not start, usually because a provider rejected your key |
| `1000` | Normal close |

## Limits

| | Default |
| :--- | :--- |
| Live sessions per endpoint | 5 |
| Live sessions per account | 10 |
| Session length | 30 minutes |
| Endpoints per account | 20 |

## Examples

- **Node:** [`examples/s2s-node.mjs`](./examples/s2s-node.mjs) streams a WAV file to an endpoint and saves the reply as `reply.wav`.
  ```bash
  npm install ws
  VOICELY_KEY=vk_live_... node examples/s2s-node.mjs question.wav
  ```
- **Browser and Python:** see the docs page in the app (`/developer/docs`).

## Dashboard REST API

Used by the dashboard, authenticated with the signed-in user's session token (`Authorization: Bearer <JWT>`). Endpoint keys only open `/api/v1/s2s`; they cannot call these.

| Method | Path | |
| :--- | :--- | :--- |
| `GET` | `/api/v1/endpoints/options` | Languages, pipeline, your provider-key status, limits |
| `GET` | `/api/v1/endpoints` | Your endpoints |
| `POST` | `/api/v1/endpoints` | Create: `{ name, instructions?, greeting?, language?, voiceId? }` → `{ endpoint, key }` (key shown once) |
| `GET` | `/api/v1/endpoints/:id` | One endpoint |
| `PATCH` | `/api/v1/endpoints/:id` | Update any of the fields above, or `status: "active" \| "paused"` |
| `POST` | `/api/v1/endpoints/:id/rotate-key` | New key; the old one stops working → `{ endpoint, key }` |
| `DELETE` | `/api/v1/endpoints/:id` | Delete |
| `POST` | `/api/v1/endpoints/:id/test-token` | A 10-minute token for `?token=` on `/api/v1/s2s` (dashboard testing) |
| `GET` | `/api/v1/endpoints/:id/sessions` | The last 20 sessions with transcripts |
| `GET` | `/api/v1/settings/provider-keys` | Which provider keys are set, and their last four characters |
| `PUT` | `/api/v1/settings/provider-keys/:provider` | `deepgram`, `groq` or `cartesia`; body `{ key }`. Checked with the provider first (`422` if rejected). |
| `DELETE` | `/api/v1/settings/provider-keys/:provider` | Remove a key |

Other routes: `GET /api/v1/health` (liveness), `GET /api/v1/metrics` (latency percentiles per pipeline stage, public).
