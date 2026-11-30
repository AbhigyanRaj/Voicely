import React, { useState } from 'react';
import type { Endpoint, EndpointInput, EndpointOptions } from '../../lib/endpoints';
import { CARTESIA_VOICES } from '../../lib/ttsConfig';

/** Name, instructions, opener, language and voice: everything an endpoint is. */
export const EndpointForm: React.FC<{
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
  const id = initial ? `ep-${initial.id}` : 'ep-new';

  return (
    <form
      style={{ display: 'grid', gap: 22 }}
      onSubmit={e => { e.preventDefault(); onSubmit({ name: name.trim(), instructions, greeting: greeting.trim(), language, voiceId }); }}
    >
      <div>
        <label htmlFor={`${id}-name`} className="k-label">Name</label>
        <input id={`${id}-name`} className="k-input" style={{ maxWidth: 420 }} value={name} maxLength={80}
          onChange={e => setName(e.target.value)} placeholder="Order support, Clinic front desk…" />
      </div>
      <div>
        <label htmlFor={`${id}-instructions`} className="k-label">Instructions</label>
        <textarea id={`${id}-instructions`} className="k-textarea" rows={7} value={instructions} maxLength={6000}
          onChange={e => setInstructions(e.target.value)}
          placeholder="Who the agent is, what it should do, and what it must never say. Brief it the way you would brief a person." />
        <p className="k-hint">Voicely adds what every voice agent needs: short spoken turns, one question at a time, and the language you pick.</p>
      </div>
      <div>
        <label htmlFor={`${id}-greeting`} className="k-label">First line <span className="k-meta" style={{ fontWeight: 425 }}>optional</span></label>
        <input id={`${id}-greeting`} className="k-input" value={greeting} maxLength={300} onChange={e => setGreeting(e.target.value)}
          placeholder="Leave it empty and the agent waits for the caller to speak" />
      </div>
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', maxWidth: 640 }}>
        <div>
          <label htmlFor={`${id}-language`} className="k-label">Language</label>
          <select id={`${id}-language`} className="k-select" value={language} onChange={e => { setLanguage(e.target.value); setVoiceId(''); }}>
            {options.languages.map(l => <option key={l.code} value={l.code}>{l.label}{l.native !== l.label ? ` · ${l.native}` : ''}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-voice`} className="k-label">Voice</label>
          <select id={`${id}-voice`} className="k-select" value={voiceId} onChange={e => setVoiceId(e.target.value)}>
            <option value="">Default for this language</option>
            {voices.map(v => <option key={v.id} value={v.id}>{v.label} · {v.desc}</option>)}
          </select>
        </div>
      </div>
      {error && <p className="k-error">{error}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="k-btn k-btn--ink" disabled={busy || !name.trim()}>{busy ? 'Saving…' : submitLabel}</button>
        {onCancel && <button type="button" className="k-btn k-btn--soft" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
};

export default EndpointForm;
