import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, ArrowRight } from 'lucide-react';
import { getEndpointOptions, listEndpoints, type Endpoint, type EndpointOptions } from '../../lib/endpoints';
import { Card, Empty, LoadError, PageHeader, Skeleton, StatusPill } from './ui';
import { minutes, when } from './format';

/**
 * Endpoints: the home of the app. Each endpoint is a voice agent with its own
 * key; a session on it runs on the owner's Deepgram, Groq and Cartesia keys.
 */

/** The three steps to a first session, with where you are on them. */
const Steps: React.FC<{ options: EndpointOptions; endpoints: Endpoint[] }> = ({ options, endpoints }) => {
  const keysDone = options.providerKeys.every(p => p.configured);
  const missing = options.providerKeys.filter(p => !p.configured).map(p => p.label);
  const steps = [
    { done: keysDone, title: 'Add your provider keys', body: keysDone ? 'Deepgram, Groq and Cartesia are set.' : `Still needed: ${missing.join(', ')}.`, to: '/keys', cta: 'Add keys' },
    { done: endpoints.length > 0, title: 'Create an endpoint', body: 'Instructions, a language and a voice. You get its key once.', to: '/endpoints/new', cta: 'New endpoint' },
    { done: endpoints.some(e => e.usage.sessions > 0), title: 'Connect', body: 'Stream audio to /api/v1/s2s and get the agent’s voice back.', to: '/docs', cta: 'Read the docs' },
  ];
  return (
    <div className="k-rise" style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', marginBottom: 40 }}>
      {steps.map((s, i) => (
        <Card key={s.title} feature={!s.done && steps.slice(0, i).every(p => p.done)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className={`k-pill ${s.done ? 'k-pill--green' : 'k-pill--grey'}`}>{s.done ? <Check size={13} strokeWidth={2} /> : `Step ${i + 1}`}</span>
          </div>
          <h3 className="k-h3" style={{ marginTop: 14 }}>{s.title}</h3>
          <p className="k-body" style={{ color: 'var(--k-tx-3)', marginTop: 4, minHeight: 48 }}>{s.body}</p>
          {!s.done && <Link to={s.to} className="k-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 15 }}>{s.cta} <ArrowRight size={15} strokeWidth={1.5} /></Link>}
        </Card>
      ))}
    </div>
  );
};

const EndpointTile: React.FC<{ endpoint: Endpoint; language: string }> = ({ endpoint, language }) => (
  <Link to={`/endpoints/${endpoint.id}`} className="k-card k-card--hover" style={{ display: 'block', minWidth: 0 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <h3 className="k-h3" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{endpoint.name}</h3>
      <StatusPill status={endpoint.status} />
    </div>
    <p className="k-meta" style={{ marginTop: 6 }}>{language} · <span className="k-mono">{endpoint.keyPrefix}</span></p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 28px', marginTop: 20 }}>
      <div><div className="k-stat-value" style={{ fontSize: 22 }}>{endpoint.usage.sessions}</div><div className="k-meta">sessions</div></div>
      <div><div className="k-stat-value" style={{ fontSize: 22 }}>{minutes(endpoint.usage.seconds)}</div><div className="k-meta">talked</div></div>
      <div><div className="k-body" style={{ fontSize: 15, color: 'var(--k-tx)', marginTop: 4 }}>{when(endpoint.lastUsedAt)}</div><div className="k-meta">last used</div></div>
    </div>
  </Link>
);

export const EndpointsPage: React.FC = () => {
  const navigate = useNavigate();
  const options = useQuery({ queryKey: ['endpointOptions'], queryFn: getEndpointOptions });
  const endpoints = useQuery({ queryKey: ['endpoints'], queryFn: listEndpoints });

  const header = (
    <PageHeader
      title="Endpoints"
      sub="A voice agent with its own key. Stream a caller’s audio to it and get the agent’s voice back, in six Indian languages."
      actions={<button className="k-btn k-btn--ink" onClick={() => navigate('/endpoints/new')}>New endpoint</button>}
    />
  );

  if (options.isError || endpoints.isError) {
    return <>{header}<LoadError what="your endpoints" error={options.error || endpoints.error} retry={() => { options.refetch(); endpoints.refetch(); }} /></>;
  }
  if (options.isLoading || endpoints.isLoading) {
    return <>{header}<div style={{ display: 'grid', gap: 12 }}><Skeleton h={120} /><Skeleton h={120} /></div></>;
  }

  const opts = options.data!;
  const list = endpoints.data!;
  const languageOf = (code: string) => opts.languages.find(l => l.code === code)?.label ?? code;
  const onboarding = list.length === 0 || !opts.providerKeys.every(p => p.configured) || !list.some(e => e.usage.sessions > 0);

  return (
    <>
      {header}
      {onboarding && <Steps options={opts} endpoints={list} />}
      {list.length === 0 ? (
        <Empty
          title="No endpoints yet"
          body="Make one and you will get its key straight away. You can test it here before writing any code."
          action={<button className="k-btn k-btn--ink" onClick={() => navigate('/endpoints/new')}>New endpoint</button>}
        />
      ) : (
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))' }}>
          {list.map(e => <EndpointTile key={e.id} endpoint={e} language={languageOf(e.language)} />)}
        </div>
      )}
    </>
  );
};

export default EndpointsPage;
