import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Mic, Square } from 'lucide-react';
import {
  deleteEndpoint, getEndpoint, getEndpointOptions, listEndpointSessions, rotateEndpointKey, s2sUrl, updateEndpoint,
  type Endpoint, type EndpointInput, type EndpointOptions,
} from '../../lib/endpoints';
import { CARTESIA_VOICES } from '../../lib/ttsConfig';
import { useEndpointTest } from '../../hooks/useEndpointTest';
import { Card, Code, Empty, LoadError, PageHeader, Skeleton, StatusPill } from './ui';
import { minutes, when } from './format';
import EndpointForm from './EndpointForm';

const snippet = (key: string) => `// npm install ws
import WebSocket from 'ws';

const ws = new WebSocket('${s2sUrl()}?sample_rate=16000', {
  headers: { Authorization: 'Bearer ${key}' },
});

ws.on('message', (data, isBinary) => {
  if (isBinary) return speaker.write(data);       // agent voice: PCM16, 24 kHz, mono
  const msg = JSON.parse(data);
  if (msg.type === 'ready') mic.on('data', (pcm16) => ws.send(pcm16)); // 16 kHz PCM16
  if (msg.type === 'transcript' && msg.final) console.log(msg.role, msg.text);
  if (msg.type === 'interrupt') speaker.flush();   // the caller talked over the agent
});`;

/** Shown once, right after the key is made. */
const NewKey: React.FC<{ value: string; onDone: () => void }> = ({ value, onDone }) => {
  const [copied, setCopied] = useState(false);
  return (
    <Card feature className="k-rise" style={{ marginBottom: 24 }}>
      <h2 className="k-h3">Copy your key now</h2>
      <p className="k-body" style={{ color: 'var(--k-tx-3)', marginTop: 4 }}>
        Only a hash of it is stored, so it can’t be shown again. If you lose it, make a new one below.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16, alignItems: 'center' }}>
        <code className="k-mono" style={{ flex: 1, minWidth: 260, background: '#fff', border: '1px solid var(--k-st)', borderRadius: 12, padding: '10px 14px', wordBreak: 'break-all' }}>{value}</code>
        <button className="k-btn k-btn--ink" onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {})}>
          {copied ? 'Copied' : 'Copy key'}
        </button>
        <button className="k-btn k-btn--soft" onClick={onDone}>Done</button>
      </div>
    </Card>
  );
};

const Overview: React.FC<{ endpoint: Endpoint; options: EndpointOptions }> = ({ endpoint, options }) => {
  const language = options.languages.find(l => l.code === endpoint.language);
  const voice = (CARTESIA_VOICES[endpoint.language] ?? []).find(v => v.id === endpoint.voiceId);
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))' }}>
        <Card><div className="k-stat-value">{endpoint.usage.sessions}</div><div className="k-meta">sessions</div></Card>
        <Card><div className="k-stat-value">{minutes(endpoint.usage.seconds)}</div><div className="k-meta">talked</div></Card>
        <Card><div className="k-stat-value" style={{ fontSize: 18, paddingTop: 8 }}>{when(endpoint.lastUsedAt)}</div><div className="k-meta">last used</div></Card>
      </div>
      <Card>
        <h2 className="k-h3">Connect</h2>
        <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
          <div className="k-body"><span className="k-meta" style={{ display: 'inline-block', width: 80 }}>URL</span><span className="k-mono">{s2sUrl()}</span></div>
          <div className="k-body"><span className="k-meta" style={{ display: 'inline-block', width: 80 }}>Key</span><span className="k-mono">{endpoint.keyPrefix}</span> <span className="k-meta">as a Bearer token, or ?key= in browsers</span></div>
          <div className="k-body"><span className="k-meta" style={{ display: 'inline-block', width: 80 }}>Audio</span>PCM16 in at your sample rate · PCM16 out at 24 kHz</div>
        </div>
        <div style={{ marginTop: 16 }}><Code label="node" code={snippet(endpoint.keyPrefix.replace('…', '...'))} /></div>
        <p className="k-meta" style={{ marginTop: 10 }}>Events, close codes and browser and Python examples are in the <Link to="/docs" className="k-link">docs</Link>.</p>
      </Card>
      <Card>
        <h2 className="k-h3">Agent</h2>
        <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
          <div className="k-body"><span className="k-meta" style={{ display: 'inline-block', width: 110 }}>Language</span>{language?.label ?? endpoint.language}</div>
          <div className="k-body"><span className="k-meta" style={{ display: 'inline-block', width: 110 }}>Voice</span>{voice ? `${voice.label} · ${voice.desc}` : 'Default for the language'}</div>
          <div className="k-body"><span className="k-meta" style={{ display: 'inline-block', width: 110 }}>First line</span>{endpoint.greeting || 'None. The agent waits for the caller.'}</div>
          <div className="k-body"><span className="k-meta" style={{ display: 'inline-block', width: 110 }}>Runs on</span>Your Deepgram, Groq and Cartesia keys</div>
        </div>
        {endpoint.instructions && <p className="k-body" style={{ marginTop: 14, whiteSpace: 'pre-wrap', borderTop: '1px solid var(--k-st-2)', paddingTop: 14 }}>{endpoint.instructions}</p>}
      </Card>
    </div>
  );
};

const TestTab: React.FC<{ endpoint: Endpoint; keysReady: boolean }> = ({ endpoint, keysReady }) => {
  const test = useEndpointTest();
  const live = test.state === 'connecting' || test.state === 'live';
  return (
    <Card>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        {live ? (
          <button className="k-btn k-btn--ink" onClick={test.stop}><Square size={14} strokeWidth={2} /> End test</button>
        ) : (
          <button className="k-btn k-btn--ink" onClick={() => test.start(endpoint.id)} disabled={!keysReady || endpoint.status !== 'active'}>
            <Mic size={15} strokeWidth={1.75} /> Talk to it
          </button>
        )}
        <span className="k-meta" style={{ fontSize: 14 }}>
          {test.state === 'connecting' && 'Connecting…'}
          {test.state === 'live' && 'Live. Speak, and interrupt it any time.'}
          {test.state === 'ended' && 'Ended. The transcript is in Sessions.'}
          {(test.state === 'idle' || test.state === 'error') && (!keysReady
            ? <>Add your provider keys in <Link to="/keys" className="k-link">Provider keys</Link> first.</>
            : endpoint.status !== 'active' ? 'Resume the endpoint to test it.' : 'Uses your microphone and your provider keys.')}
        </span>
        {test.latencyMs !== null && <span className="k-pill k-pill--indigo" style={{ marginLeft: 'auto' }}>Last reply in {test.latencyMs} ms</span>}
      </div>
      {test.error && <p className="k-error" style={{ marginTop: 12 }}>{test.error}</p>}
      {test.lines.length > 0 && (
        <div style={{ marginTop: 18, display: 'grid', gap: 10, maxHeight: 360, overflowY: 'auto' }}>
          {test.lines.map((l, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: l.role === 'user' ? 'flex-end' : 'flex-start' }}>
              <div style={{
                maxWidth: '78%', padding: '10px 14px', borderRadius: 16, fontSize: 15, lineHeight: 1.55,
                background: l.role === 'user' ? 'var(--k-soft)' : 'var(--k-indigo-50)',
                border: l.role === 'user' ? '1px solid var(--k-st-2)' : '1px solid var(--k-indigo-200)',
                color: l.final ? 'var(--k-tx)' : 'var(--k-tx-3)',
              }}>{l.text}</div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};

const SessionsTab: React.FC<{ endpointId: string }> = ({ endpointId }) => {
  const sessions = useQuery({ queryKey: ['endpointSessions', endpointId], queryFn: () => listEndpointSessions(endpointId) });
  if (sessions.isLoading) return <Skeleton h={160} />;
  if (sessions.isError) return <LoadError what="sessions" error={sessions.error} retry={() => sessions.refetch()} />;
  if (!sessions.data!.length) return <Empty title="No sessions yet" body="Talk to it from the Test tab, or connect from your app." />;
  return (
    <Card style={{ padding: '16px 8px' }}>
      <table className="k-table">
        <thead><tr><th>Started</th><th>Length</th><th>Status</th><th>Transcript</th></tr></thead>
        <tbody>
          {sessions.data!.map(s => (
            <tr key={s.id}>
              <td style={{ whiteSpace: 'nowrap' }}>{when(s.startedAt)}</td>
              <td>{minutes(s.seconds)}</td>
              <td><StatusPill status={s.status} /></td>
              <td>
                {s.transcript.trim()
                  ? <details><summary className="k-link" style={{ cursor: 'pointer' }}>Read</summary><pre className="k-body" style={{ whiteSpace: 'pre-wrap', marginTop: 8, fontFamily: 'inherit' }}>{s.transcript.trim()}</pre></details>
                  : <span className="k-meta">None</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
};

type Tab = 'overview' | 'test' | 'configure' | 'sessions';

export const EndpointDetailPage: React.FC = () => {
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('overview');
  const [freshKey, setFreshKey] = useState<string | null>((location.state as { newKey?: string } | null)?.newKey ?? null);
  const [confirm, setConfirm] = useState<'rotate' | 'delete' | null>(null);

  const endpoint = useQuery({ queryKey: ['endpoint', id], queryFn: () => getEndpoint(id) });
  const options = useQuery({ queryKey: ['endpointOptions'], queryFn: getEndpointOptions });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['endpoint', id] });
    queryClient.invalidateQueries({ queryKey: ['endpoints'] });
  };

  const save = useMutation({ mutationFn: (input: EndpointInput) => updateEndpoint(id, input), onSuccess: () => { refresh(); setTab('overview'); } });
  const toggle = useMutation({ mutationFn: (status: Endpoint['status']) => updateEndpoint(id, { status }), onSuccess: refresh });
  const rotate = useMutation({ mutationFn: () => rotateEndpointKey(id), onSuccess: ({ key }) => { setFreshKey(key); setConfirm(null); refresh(); } });
  const remove = useMutation({ mutationFn: () => deleteEndpoint(id), onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['endpoints'] }); navigate('/endpoints'); } });

  // Drop the key from history state, so going back and forward never shows it again.
  React.useEffect(() => {
    if ((location.state as { newKey?: string } | null)?.newKey) navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);

  const back = <Link to="/endpoints" className="k-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ArrowLeft size={14} strokeWidth={1.5} /> Endpoints</Link>;

  if (endpoint.isError || options.isError) {
    return <><PageHeader title="Endpoint" back={back} /><LoadError what="this endpoint" error={endpoint.error || options.error} retry={() => { endpoint.refetch(); options.refetch(); }} /></>;
  }
  if (endpoint.isLoading || options.isLoading) return <><PageHeader title="Endpoint" back={back} /><Skeleton h={240} /></>;

  const ep = endpoint.data!;
  const keysReady = options.data!.providerKeys.every(p => p.configured);

  return (
    <>
      <PageHeader
        title={ep.name}
        back={back}
        sub={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}><StatusPill status={ep.status} /><span className="k-mono">{ep.keyPrefix}</span></span>}
        actions={confirm ? (
          <>
            <span className="k-meta" style={{ alignSelf: 'center' }}>{confirm === 'rotate' ? 'The current key stops working at once.' : 'This deletes the endpoint and its key.'}</span>
            <button className={`k-btn ${confirm === 'delete' ? 'k-btn--danger' : 'k-btn--ink'}`} disabled={rotate.isPending || remove.isPending}
              onClick={() => (confirm === 'rotate' ? rotate.mutate() : remove.mutate())}>
              {confirm === 'rotate' ? 'Make a new key' : 'Delete for good'}
            </button>
            <button className="k-btn k-btn--soft" onClick={() => setConfirm(null)}>Cancel</button>
          </>
        ) : (
          <>
            <button className="k-btn k-btn--soft" disabled={toggle.isPending} onClick={() => toggle.mutate(ep.status === 'active' ? 'paused' : 'active')}>
              {ep.status === 'active' ? 'Pause' : 'Resume'}
            </button>
            <button className="k-btn k-btn--soft" onClick={() => setConfirm('rotate')}>New key</button>
            <button className="k-btn k-btn--outline" onClick={() => setConfirm('delete')}>Delete</button>
          </>
        )}
      />

      {freshKey && <NewKey value={freshKey} onDone={() => setFreshKey(null)} />}
      {!keysReady && (
        <div className="k-callout k-callout--warn" style={{ marginBottom: 20 }}>
          <span className="k-body">Sessions are refused until your Deepgram, Groq and Cartesia keys are set. <Link to="/keys" className="k-link">Add them</Link>.</span>
        </div>
      )}

      <div className="k-tabs" role="tablist" style={{ marginBottom: 20 }}>
        {(['overview', 'test', 'configure', 'sessions'] as Tab[]).map(t => (
          <button key={t} role="tab" aria-selected={tab === t} className={`k-tab${tab === t ? ' is-active' : ''}`} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'overview' && <Overview endpoint={ep} options={options.data!} />}
      {tab === 'test' && <TestTab endpoint={ep} keysReady={keysReady} />}
      {tab === 'configure' && (
        <Card style={{ maxWidth: 760 }}>
          <EndpointForm key={ep.updatedAt} options={options.data!} initial={ep} submitLabel="Save changes" busy={save.isPending}
            error={(save.error as Error)?.message} onSubmit={input => save.mutate(input)} />
          <p className="k-meta" style={{ marginTop: 14 }}>Changes apply to sessions that start after you save.</p>
        </Card>
      )}
      {tab === 'sessions' && <SessionsTab endpointId={ep.id} />}
    </>
  );
};

export default EndpointDetailPage;
