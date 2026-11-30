import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ear, Brain, AudioLines, Check } from 'lucide-react';
import { getProviderKeys, removeProviderKey, saveProviderKey, type ProviderKey } from '../../lib/endpoints';
import { Card, LoadError, PageHeader, Skeleton } from './ui';

/**
 * The keys every endpoint session runs on. Each is checked with its provider
 * before it is saved, stored encrypted, and never shown again: only whether it
 * is set and its last four characters.
 */

const ICON: Record<ProviderKey['id'], React.ElementType> = { deepgram: Ear, groq: Brain, cartesia: AudioLines };

const KeyCard: React.FC<{ provider: ProviderKey; onChanged: (rows: ProviderKey[]) => void }> = ({ provider, onChanged }) => {
  const [value, setValue] = useState('');
  const [editing, setEditing] = useState(!provider.configured);
  const save = useMutation({
    mutationFn: () => saveProviderKey(provider.id, value.trim()),
    onSuccess: rows => { setValue(''); setEditing(false); onChanged(rows); },
  });
  const remove = useMutation({
    mutationFn: () => removeProviderKey(provider.id),
    onSuccess: rows => { setEditing(true); onChanged(rows); },
  });
  const Icon = ICON[provider.id];
  const inputId = `provider-key-${provider.id}`;

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
        <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--k-indigo-50)', border: '1px solid var(--k-indigo-200)', display: 'grid', placeItems: 'center', color: 'var(--k-indigo-800)', flexShrink: 0 }}>
          <Icon size={19} strokeWidth={1.5} aria-hidden="true" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <label htmlFor={inputId} className="k-h3">{provider.label}</label>
            <span className="k-meta">{provider.role}</span>
            {provider.configured && !editing && (
              <span className="k-pill k-pill--green" style={{ marginLeft: 'auto' }}><Check size={13} strokeWidth={2} /> Saved · ends in {provider.last4}</span>
            )}
          </div>

          {editing ? (
            <form style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }} onSubmit={e => { e.preventDefault(); if (value.trim()) save.mutate(); }}>
              <input id={inputId} type="password" autoComplete="off" className="k-input" style={{ flex: 1, minWidth: 220 }}
                value={value} onChange={e => setValue(e.target.value)} placeholder={`Paste your ${provider.label} API key`} />
              <button type="submit" className="k-btn k-btn--ink" disabled={!value.trim() || save.isPending}>
                {save.isPending ? 'Checking…' : 'Check and save'}
              </button>
              {provider.configured && (
                <button type="button" className="k-btn k-btn--soft" onClick={() => { setEditing(false); setValue(''); save.reset(); }}>Cancel</button>
              )}
            </form>
          ) : (
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button className="k-btn k-btn--soft k-btn--sm" onClick={() => setEditing(true)}>Replace</button>
              <button className="k-btn k-btn--outline k-btn--sm" disabled={remove.isPending} onClick={() => remove.mutate()}>Remove</button>
            </div>
          )}
          {save.error && <p className="k-error" style={{ marginTop: 10 }}>{(save.error as Error).message}</p>}
          {editing && !save.error && (
            <p className="k-hint">Get one at <a href={provider.consoleUrl} target="_blank" rel="noreferrer" className="k-link">{new URL(provider.consoleUrl).host}</a>.</p>
          )}
        </div>
      </div>
    </Card>
  );
};

export const KeysPage: React.FC = () => {
  const queryClient = useQueryClient();
  const keys = useQuery({ queryKey: ['providerKeys'], queryFn: getProviderKeys });
  const onChanged = (rows: ProviderKey[]) => {
    queryClient.setQueryData(['providerKeys'], rows);
    queryClient.invalidateQueries({ queryKey: ['endpointOptions'] });
  };
  const done = keys.data?.every(k => k.configured);

  return (
    <>
      <PageHeader
        title="Provider keys"
        sub="Your endpoints run on your own accounts: Deepgram hears, Groq thinks, Cartesia speaks. Usage is billed to you by each provider. The sandbox on the home page doesn’t need these."
      />
      {done && <div className="k-callout k-callout--ok" style={{ marginBottom: 16 }}><span className="k-body">All three are set. Your endpoints are ready to take sessions.</span></div>}
      {keys.isError ? <LoadError what="your keys" error={keys.error} retry={() => keys.refetch()} />
        : keys.isLoading ? <div style={{ display: 'grid', gap: 8 }}><Skeleton h={110} /><Skeleton h={110} /><Skeleton h={110} /></div>
          : <div style={{ display: 'grid', gap: 8, maxWidth: 820 }}>{keys.data!.map(p => <KeyCard key={p.id} provider={p} onChanged={onChanged} />)}</div>}
    </>
  );
};

export default KeysPage;
