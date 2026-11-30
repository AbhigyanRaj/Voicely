import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createEndpoint, deleteEndpoint, getEndpointOptions, listEndpoints, listEndpointSessions,
  rotateEndpointKey, s2sUrl, updateEndpoint,
  type Endpoint, type EndpointInput, type EndpointOptions,
} from '../lib/endpoints';
import { CARTESIA_VOICES } from '../lib/ttsConfig';
import { useEndpointTest } from '../hooks/useEndpointTest';

/**
 * Endpoints: make a voice agent, get a key, talk to it over one WebSocket.
 *
 * Every session on an endpoint runs on the owner's own Deepgram, Groq and
 * Cartesia keys (Settings > Provider keys). The page says so up front and
 * blocks nothing else on it: you can create and configure endpoints first and
 * add keys after, but no session will start until all three are there.
 */

const field = 'w-full border border-rule rounded-ui px-3.5 text-[15px] bg-white focus:outline-none focus:border-ink transition-colors';
const quiet = 'border border-rule text-[14px] px-4 h-9 rounded-ui hover:border-rule-strong transition-colors disabled:opacity-40';
const primary = 'bg-signal text-paper text-[14px] font-semibold px-5 h-10 rounded-ui hover:opacity-90 disabled:opacity-40 transition-opacity';

const minutes = (seconds: number) => (seconds < 60 ? `${seconds}s` : `${Math.round(seconds / 60)} min`);
const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';

const snippet = (key: string) => `// npm install ws
import WebSocket from 'ws';

const ws = new WebSocket('${s2sUrl()}?sample_rate=16000', {
  headers: { Authorization: 'Bearer ${key}' },
});

ws.on('message', (data, isBinary) => {
  if (isBinary) return playPcm16(data);       // agent voice: PCM16, 24 kHz, mono
  const msg = JSON.parse(data);
  if (msg.type === 'ready') startMicrophone(); // then send PCM16 16 kHz frames:
  if (msg.type === 'transcript') console.log(msg.role, msg.text);
  if (msg.type === 'interrupt') stopPlayback(); // caller talked over the agent
});

function onMicFrame(pcm16) { ws.send(pcm16); }  // binary frame, ~20 ms each`;

/** The one-time reveal of a key, with code that uses it. */
const NewKey: React.FC<{ value: string; onDone: () => void }> = ({ value, onDone }) => {
  const [copied, setCopied] = useState<'key' | 'code' | null>(null);
  const copy = async (text: string, what: 'key' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch { /* clipboard blocked */ }
  };
  return (
    <div className="border border-ink rounded-panel p-5 mb-7 bg-paper-2">
      <div className="font-display text-[17px] font-semibold mb-1">Copy your key now</div>
      <p className="text-[13px] text-ink-2 mb-3.5 leading-relaxed">
        Only a hash of it is stored, so it can’t be shown again. Lost it? Make a new one from the endpoint.
      </p>
      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <code className="flex-1 min-w-[260px] text-[13px] bg-white border border-rule rounded-ui px-3 py-2.5 break-all">{value}</code>
        <button onClick={() => copy(value, 'key')} className="bg-ink text-paper text-[14px] font-medium px-4 h-10 rounded-ui hover:opacity-90 shrink-0">
          {copied === 'key' ? 'Copied' : 'Copy key'}
        </button>
        <button onClick={onDone} className={quiet + ' h-10'}>Done</button>
      </div>
      <div className="flex items-center justify-between mb-1.5">
        <div className="text-[13px] text-ink-3">Connect from Node</div>
        <button onClick={() => copy(snippet(value), 'code')} className="text-[13px] text-signal hover:underline">
          {copied === 'code' ? 'Copied' : 'Copy code'}
        </button>
      </div>
      <pre className="text-[12px] leading-relaxed bg-white border border-rule rounded-ui p-3 overflow-x-auto">{snippet(value)}</pre>
    </div>
  );
};

/** Name, instructions, opener, language and voice: the whole agent. */
const EndpointForm: React.FC<{
  options: EndpointOptions;
  initial?: Endpoint;
  submitLabel: string;
  busy: boolean;
  error?: string | null;
  onSubmit: (input: EndpointInput) => void;
  onCancel?: () => void;
}> = ({ options, initial, submitLabel, busy, error, onSubmit, onCancel }) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [instructions, setInstructions] = useState(initial?.instructions ?? '');
  const [greeting, setGreeting] = useState(initial?.greeting ?? '');
  const [language, setLanguage] = useState(initial?.language ?? 'en-US');
  const [voiceId, setVoiceId] = useState(initial?.voiceId ?? '');
  const voices = CARTESIA_VOICES[language] ?? [];
  const idPrefix = initial ? `ep-${initial.id}` : 'ep-new';

  return (
    <form
      className="space-y-5"
      onSubmit={e => { e.preventDefault(); onSubmit({ name: name.trim(), instructions, greeting: greeting.trim(), language, voiceId }); }}
    >
      <div>
        <label htmlFor={`${idPrefix}-name`} className="text-[13px] text-ink-3 mb-1.5 block">Name</label>
        <input id={`${idPrefix}-name`} value={name} onChange={e => setName(e.target.value)} maxLength={80}
          placeholder="Order support, Clinic receptionist…" className={field + ' h-10 max-w-[44ch]'} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-instructions`} className="text-[13px] text-ink-3 mb-1.5 block">Instructions</label>
        <textarea id={`${idPrefix}-instructions`} value={instructions} onChange={e => setInstructions(e.target.value)} maxLength={6000} rows={6}
          placeholder="Who the agent is, what it should do, what it must never say. Write it the way you would brief a person."
          className={field + ' py-2.5 leading-relaxed'} />
        <p className="text-[12px] text-ink-3 mt-1">Voicely adds the rules every voice agent needs: short spoken turns, one question at a time, the right language.</p>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-greeting`} className="text-[13px] text-ink-3 mb-1.5 block">First line (optional)</label>
        <input id={`${idPrefix}-greeting`} value={greeting} onChange={e => setGreeting(e.target.value)} maxLength={300}
          placeholder="Leave empty and the agent waits for the caller to speak first" className={field + ' h-10'} />
      </div>
      <div className="flex flex-wrap gap-5">
        <div>
          <label htmlFor={`${idPrefix}-language`} className="text-[13px] text-ink-3 mb-1.5 block">Language</label>
          <select id={`${idPrefix}-language`} value={language} onChange={e => { setLanguage(e.target.value); setVoiceId(''); }}
            className={field + ' h-10 min-w-[180px]'}>
            {options.languages.map(l => <option key={l.code} value={l.code}>{l.label}{l.native !== l.label ? ` · ${l.native}` : ''}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-voice`} className="text-[13px] text-ink-3 mb-1.5 block">Voice</label>
          <select id={`${idPrefix}-voice`} value={voiceId} onChange={e => setVoiceId(e.target.value)} className={field + ' h-10 min-w-[220px]'}>
            <option value="">Default for this language</option>
            {voices.map(v => <option key={v.id} value={v.id}>{v.label} · {v.desc}</option>)}
          </select>
        </div>
      </div>
      {error && <p className="text-[13px] text-signal">{error}</p>}
      <div className="flex gap-2.5">
        <button type="submit" disabled={busy || !name.trim()} className={primary}>{busy ? 'Saving…' : submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel} className={quiet + ' h-10'}>Cancel</button>}
      </div>
    </form>
  );
};

/** Talk to the endpoint right here, on the owner's keys. */
const TestPanel: React.FC<{ endpoint: Endpoint; keysReady: boolean }> = ({ endpoint, keysReady }) => {
  const test = useEndpointTest();
  const live = test.state === 'connecting' || test.state === 'live';
  return (
    <div className="border border-rule rounded-panel p-4 bg-white">
      <div className="flex flex-wrap items-center gap-3 mb-3">
        {live ? (
          <button onClick={test.stop} className="bg-ink text-paper text-[14px] font-medium px-4 h-9 rounded-ui">End test</button>
        ) : (
          <button onClick={() => test.start(endpoint.id)} disabled={!keysReady || endpoint.status !== 'active'} className={primary + ' h-9'}>
            Talk to it
          </button>
        )}
        <span className="text-[13px] text-ink-3">
          {test.state === 'connecting' && 'Connecting…'}
          {test.state === 'live' && 'Live. Speak, and interrupt it any time.'}
          {test.state === 'ended' && 'Ended.'}
          {test.state === 'idle' && (keysReady ? 'Uses your microphone and your provider keys.' : 'Add your provider keys in Settings first.')}
        </span>
        {test.latencyMs !== null && <span className="text-[13px] text-ink-3 ml-auto">Last reply in {test.latencyMs} ms</span>}
      </div>
      {test.error && <p className="text-[13px] text-signal mb-2">{test.error}</p>}
      {test.lines.length > 0 && (
        <div className="space-y-1.5 max-h-64 overflow-y-auto">
          {test.lines.map((l, i) => (
            <p key={i} className={'text-[14px] leading-relaxed ' + (l.final ? 'text-ink' : 'text-ink-3')}>
              <span className="text-[12px] text-ink-3 mr-2">{l.role === 'agent' ? 'Agent' : 'You'}</span>{l.text}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};

const Sessions: React.FC<{ endpointId: string }> = ({ endpointId }) => {
  const sessions = useQuery({ queryKey: ['endpointSessions', endpointId], queryFn: () => listEndpointSessions(endpointId) });
  if (sessions.isLoading) return <p className="text-[13px] text-ink-3">Loading…</p>;
  if (!sessions.data?.length) return <p className="text-[13px] text-ink-3">No sessions yet.</p>;
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {sessions.data.map(s => (
        <li key={s.id} className="py-2.5">
          <details>
            <summary className="text-[14px] cursor-pointer">
              {new Date(s.startedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              <span className="text-ink-3"> · {minutes(s.seconds)} · {s.status}</span>
            </summary>
            <pre className="text-[12px] whitespace-pre-wrap text-ink-2 mt-2 leading-relaxed">{s.transcript.trim() || 'No transcript.'}</pre>
          </details>
        </li>
      ))}
    </ul>
  );
};

const EndpointCard: React.FC<{
  endpoint: Endpoint;
  options: EndpointOptions;
  keysReady: boolean;
  onNewKey: (key: string) => void;
}> = ({ endpoint, options, keysReady, onNewKey }) => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<'test' | 'edit' | 'sessions' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['endpoints'] });

  const save = useMutation({ mutationFn: (input: EndpointInput) => updateEndpoint(endpoint.id, input), onSuccess: () => { refresh(); setOpen(null); } });
  const toggle = useMutation({ mutationFn: () => updateEndpoint(endpoint.id, { status: endpoint.status === 'active' ? 'paused' : 'active' }), onSuccess: refresh });
  const rotate = useMutation({ mutationFn: () => rotateEndpointKey(endpoint.id), onSuccess: ({ key }) => { onNewKey(key); refresh(); } });
  const remove = useMutation({ mutationFn: () => deleteEndpoint(endpoint.id), onSuccess: refresh });
  const language = options.languages.find(l => l.code === endpoint.language)?.label ?? endpoint.language;

  return (
    <li className="py-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-1">
        <h3 className="font-display text-[18px] font-semibold">{endpoint.name}</h3>
        <span className={'text-[12px] px-2 py-0.5 rounded-full border ' + (endpoint.status === 'active' ? 'border-settled text-settled' : 'border-rule text-ink-3')}>
          {endpoint.status === 'active' ? 'Active' : 'Paused'}
        </span>
      </div>
      <p className="text-[13px] text-ink-3 mb-3">
        {language} · <code>{endpoint.keyPrefix}</code> · {endpoint.usage.sessions} sessions · {minutes(endpoint.usage.seconds)} · last used {shortDate(endpoint.lastUsedAt)}
      </p>
      <div className="flex flex-wrap gap-2 mb-3">
        <button onClick={() => setOpen(open === 'test' ? null : 'test')} className={quiet}>Test</button>
        <button onClick={() => setOpen(open === 'edit' ? null : 'edit')} className={quiet}>Edit</button>
        <button onClick={() => setOpen(open === 'sessions' ? null : 'sessions')} className={quiet}>Sessions</button>
        <button onClick={() => toggle.mutate()} disabled={toggle.isPending} className={quiet}>{endpoint.status === 'active' ? 'Pause' : 'Resume'}</button>
        <button onClick={() => rotate.mutate()} disabled={rotate.isPending} className={quiet} title="Makes a new key; the old one stops working at once">New key</button>
        {confirmDelete ? (
          <>
            <button onClick={() => remove.mutate()} disabled={remove.isPending} className="text-[14px] px-4 h-9 rounded-ui bg-signal text-paper">Delete for good</button>
            <button onClick={() => setConfirmDelete(false)} className={quiet}>Keep it</button>
          </>
        ) : (
          <button onClick={() => setConfirmDelete(true)} className={quiet}>Delete</button>
        )}
      </div>
      {open === 'test' && <TestPanel endpoint={endpoint} keysReady={keysReady} />}
      {open === 'edit' && (
        <div className="border border-rule rounded-panel p-4 bg-white">
          <EndpointForm options={options} initial={endpoint} submitLabel="Save changes" busy={save.isPending}
            error={(save.error as Error)?.message} onSubmit={input => save.mutate(input)} onCancel={() => setOpen(null)} />
          <p className="text-[12px] text-ink-3 mt-3">Changes apply to sessions started after you save.</p>
        </div>
      )}
      {open === 'sessions' && <Sessions endpointId={endpoint.id} />}
    </li>
  );
};

export const EndpointsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const options = useQuery({ queryKey: ['endpointOptions'], queryFn: getEndpointOptions });
  const endpoints = useQuery({ queryKey: ['endpoints'], queryFn: listEndpoints });
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const create = useMutation({
    mutationFn: (input: EndpointInput) => createEndpoint(input),
    onSuccess: ({ key }) => {
      setFreshKey(key);
      setCreating(false);
      queryClient.invalidateQueries({ queryKey: ['endpoints'] });
    },
  });

  const missing = options.data?.providerKeys.filter(p => !p.configured) ?? [];
  const keysReady = Boolean(options.data) && missing.length === 0;
  const failed = options.isError || endpoints.isError;

  return (
    <div className="min-h-full bg-paper">
      <header className="flex items-baseline gap-4 px-6 lg:px-9 pt-7 pb-4 border-b border-rule flex-wrap">
        <h1 className="font-display text-[27px] font-semibold tracking-tight">Endpoints</h1>
        <Link to="/developer/docs" className="text-[13px] text-ink-3 hover:text-signal transition-colors ml-auto">API documentation →</Link>
      </header>

      <div className="px-6 lg:px-9 py-7 max-w-[80ch]">
        <p className="text-[15px] text-ink-2 leading-relaxed mb-6 max-w-[64ch]">
          An endpoint is a voice agent with its own key. Stream a caller’s audio to <code className="text-[13px]">/api/v1/s2s</code> and
          get the agent’s voice back, with interruptions, live transcripts and sub-second turns.
        </p>

        {failed ? (
          <div>
            <p className="font-display text-[20px] font-semibold mb-2">Couldn’t load your endpoints</p>
            <p className="text-[14px] text-ink-2 mb-4">{(options.error as Error)?.message || (endpoints.error as Error)?.message}</p>
            <button onClick={() => { options.refetch(); endpoints.refetch(); }} className={quiet}>Try again</button>
          </div>
        ) : options.isLoading || endpoints.isLoading ? (
          <div className="space-y-2.5">
            <div className="h-7 w-48 bg-paper-2 rounded-ui animate-pulse" />
            <div className="h-7 w-72 bg-paper-2 rounded-ui animate-pulse" />
          </div>
        ) : (
          <>
            {missing.length > 0 && (
              <div className="border border-rule rounded-panel p-4 mb-7 bg-paper-2" role="status">
                <p className="text-[15px] font-semibold mb-1">Endpoints run on your own provider keys</p>
                <p className="text-[14px] text-ink-2 leading-relaxed">
                  Add your {missing.map(p => p.label).join(', ')} key{missing.length > 1 ? 's' : ''} in{' '}
                  <Link to="/settings#provider-keys" className="text-signal hover:underline">Settings</Link>. Until then, sessions are refused.
                  The <Link to="/scripts" className="text-signal hover:underline">sandbox</Link> stays free to try.
                </p>
              </div>
            )}

            {freshKey && <NewKey value={freshKey} onDone={() => setFreshKey(null)} />}

            <section className="mb-8">
              {creating ? (
                <div className="border border-rule rounded-panel p-5 bg-white">
                  <h2 className="font-display text-[18px] font-semibold mb-4">New endpoint</h2>
                  <EndpointForm options={options.data!} submitLabel="Create endpoint" busy={create.isPending}
                    error={(create.error as Error)?.message} onSubmit={input => create.mutate(input)} onCancel={() => setCreating(false)} />
                </div>
              ) : (
                <button onClick={() => setCreating(true)} className={primary}>New endpoint</button>
              )}
            </section>

            {endpoints.data!.length === 0 ? (
              !creating && <p className="text-[14px] text-ink-3">No endpoints yet. Make one, and you’ll get its key straight away.</p>
            ) : (
              <ul className="divide-y divide-rule border-t border-rule">
                {endpoints.data!.map(e => (
                  <EndpointCard key={e.id} endpoint={e} options={options.data!} keysReady={keysReady} onNewKey={setFreshKey} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default EndpointsPage;
