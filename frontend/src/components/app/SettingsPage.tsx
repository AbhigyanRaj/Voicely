import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { updateProfileName, setStoredUser } from '../../lib/auth';
import { Card, PageHeader } from './ui';

/** The account: the one field the server changes, and the facts it does not. */
export const SettingsPage: React.FC = () => {
  const { user, setUser, signOut } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const dirty = name.trim() !== (user?.name || '').trim() && name.trim().length > 0;

  const save = async () => {
    if (!dirty) return;
    setState('saving');
    setError(null);
    try {
      const updated = await updateProfileName(name.trim());
      setUser(updated);
      setStoredUser(updated);
      setState('saved');
      setTimeout(() => setState('idle'), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your name');
      setState('idle');
    }
  };

  return (
    <>
      <PageHeader title="Settings" sub="Your account." />
      <div style={{ display: 'grid', gap: 8, maxWidth: 720 }}>
        <Card>
          <label htmlFor="display-name" className="k-label">Name</label>
          <form style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} onSubmit={e => { e.preventDefault(); save(); }}>
            <input id="display-name" className="k-input" style={{ flex: 1, minWidth: 220 }} value={name}
              onChange={e => { setName(e.target.value); setState('idle'); }} />
            <button type="submit" className="k-btn k-btn--ink" disabled={!dirty || state === 'saving'}>{state === 'saving' ? 'Saving…' : 'Save'}</button>
          </form>
          {error && <p className="k-error" style={{ marginTop: 8 }}>{error}</p>}
          {state === 'saved' && !error && <p className="k-hint" style={{ color: 'var(--k-green-700)' }}>Saved.</p>}
        </Card>
        <Card>
          <div className="k-label">Email</div>
          <p className="k-body">{user?.email || 'Not set'}</p>
          <p className="k-hint">Can’t be changed here yet.</p>
        </Card>
        <Card>
          <div className="k-label">Plan</div>
          <p className="k-body">Free</p>
          <p className="k-hint">Voicely doesn’t charge for endpoints. Deepgram, Groq and Cartesia bill you directly for what your sessions use.</p>
        </Card>
        <div><button className="k-btn k-btn--outline" onClick={() => { signOut().catch(() => {}); }}>Sign out</button></div>
      </div>
    </>
  );
};

export default SettingsPage;
