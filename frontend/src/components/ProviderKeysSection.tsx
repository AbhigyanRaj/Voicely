import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getProviderKeys, removeProviderKey, saveProviderKey, type ProviderKey } from '../lib/endpoints';

/**
 * The keys endpoint sessions run on.
 *
 * Each key is checked with its provider before it is saved, so a typo is caught
 * here rather than as a silent session failure later. Saved keys are never shown
 * again: only whether one is set and its last four characters.
 */

const KeyRow: React.FC<{ provider: ProviderKey; onChanged: (rows: ProviderKey[]) => void }> = ({ provider, onChanged }) => {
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
  const inputId = `provider-key-${provider.id}`;

  return (
    <div className="py-4 border-b border-rule">
      <div className="flex flex-wrap items-baseline gap-x-2 mb-1.5">
        <label htmlFor={inputId} className="text-[15px] font-medium">{provider.label}</label>
        <span className="text-[13px] text-ink-3">{provider.role}</span>
        {provider.configured && !editing && (
          <span className="text-[13px] text-settled ml-auto">Saved · ends in {provider.last4}</span>
        )}
      </div>
      {editing ? (
        <form className="flex flex-wrap items-center gap-2.5" onSubmit={e => { e.preventDefault(); if (value.trim()) save.mutate(); }}>
          <input
            id={inputId}
            type="password"
            autoComplete="off"
            value={value}
            onChange={e => setValue(e.target.value)}
            placeholder={`Paste your ${provider.label} API key`}
            className="flex-1 min-w-[220px] border border-rule rounded-ui px-3.5 h-10 text-[15px] bg-white focus:outline-none focus:border-ink transition-colors"
          />
          <button type="submit" disabled={!value.trim() || save.isPending}
            className="bg-signal text-paper text-[14px] font-semibold px-5 h-10 rounded-ui hover:opacity-90 disabled:opacity-30 transition-opacity shrink-0">
            {save.isPending ? 'Checking…' : 'Check and save'}
          </button>
          {provider.configured && (
            <button type="button" onClick={() => { setEditing(false); setValue(''); save.reset(); }}
              className="border border-rule text-[14px] px-4 h-10 rounded-ui hover:border-rule-strong transition-colors">Cancel</button>
          )}
        </form>
      ) : (
        <div className="flex gap-2">
          <button onClick={() => setEditing(true)} className="border border-rule text-[14px] px-4 h-9 rounded-ui hover:border-rule-strong transition-colors">Replace</button>
          <button onClick={() => remove.mutate()} disabled={remove.isPending} className="border border-rule text-[14px] px-4 h-9 rounded-ui hover:border-rule-strong transition-colors">Remove</button>
        </div>
      )}
      {save.error && <p className="text-[13px] text-signal mt-2">{(save.error as Error).message}</p>}
      {editing && !save.error && (
        <p className="text-[13px] text-ink-3 mt-2">
          Get one at <a href={provider.consoleUrl} target="_blank" rel="noreferrer" className="text-signal hover:underline">{new URL(provider.consoleUrl).host}</a>.
        </p>
      )}
    </div>
  );
};

export const ProviderKeysSection: React.FC = () => {
  const queryClient = useQueryClient();
  const keys = useQuery({ queryKey: ['providerKeys'], queryFn: getProviderKeys });
  const onChanged = (rows: ProviderKey[]) => {
    queryClient.setQueryData(['providerKeys'], rows);
    queryClient.invalidateQueries({ queryKey: ['endpointOptions'] });
  };

  return (
    <section id="provider-keys" className="mb-9 scroll-mt-6">
      <h2 className="font-display text-[18px] font-semibold mb-1">Provider keys</h2>
      <p className="text-[14px] text-ink-2 leading-relaxed mb-2">
        Your endpoints run on your own accounts: Deepgram hears, Groq thinks, Cartesia speaks. Each key is
        checked with its provider, stored encrypted and never shown again. The sandbox doesn’t need them.
      </p>
      {keys.isLoading && <div className="h-10 w-64 bg-paper-2 rounded-ui animate-pulse" />}
      {keys.isError && <p className="text-[14px] text-signal">{(keys.error as Error).message}</p>}
      {keys.data?.map(p => <KeyRow key={p.id} provider={p} onChanged={onChanged} />)}
    </section>
  );
};

export default ProviderKeysSection;
