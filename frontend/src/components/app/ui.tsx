import React, { useState } from 'react';

/** Small building blocks of the signed-in app, all from styles/kit.css. */

export const PageHeader: React.FC<{ title: string; sub?: React.ReactNode; actions?: React.ReactNode; back?: React.ReactNode }> = ({ title, sub, actions, back }) => (
  <header className="k-rise" style={{ marginBottom: 32 }}>
    {back && <div style={{ marginBottom: 14 }}>{back}</div>}
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16, justifyContent: 'space-between' }}>
      <div style={{ minWidth: 0 }}>
        <h1 className="k-title">{title}</h1>
        {sub && <p className="k-sub" style={{ marginTop: 6, maxWidth: '64ch' }}>{sub}</p>}
      </div>
      {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{actions}</div>}
    </div>
  </header>
);

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement> & { feature?: boolean; hover?: boolean }> = ({ feature, hover, className = '', ...rest }) => (
  <div className={`k-card${feature ? ' k-card--feature' : ''}${hover ? ' k-card--hover' : ''} ${className}`} {...rest} />
);

export const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const tone: Record<string, string> = {
    active: 'green', completed: 'green', 'in-progress': 'indigo', paused: 'grey', failed: 'red',
  };
  const label: Record<string, string> = { active: 'Active', paused: 'Paused', completed: 'Completed', 'in-progress': 'Live', failed: 'Failed' };
  return (
    <span className={`k-pill k-pill--${tone[status] || 'grey'}`}>
      <span className="k-dot" aria-hidden="true" />{label[status] || status}
    </span>
  );
};

export const Code: React.FC<{ code: string; label?: string }> = ({ code, label }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="k-code">
      <div className="k-code__bar">
        <span>{label}</span>
        <button
          onClick={() => navigator.clipboard.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {})}
          style={{ color: 'var(--k-indigo-800)' }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
};

export const Empty: React.FC<{ title: string; body: React.ReactNode; action?: React.ReactNode }> = ({ title, body, action }) => (
  <div className="k-card" style={{ textAlign: 'center', padding: '56px 24px' }}>
    <div className="k-ornament" aria-hidden="true">✦</div>
    <h2 className="k-h3" style={{ marginTop: 14, fontSize: 20 }}>{title}</h2>
    <p className="k-sub" style={{ marginTop: 6, maxWidth: '46ch', marginInline: 'auto' }}>{body}</p>
    {action && <div style={{ marginTop: 20 }}>{action}</div>}
  </div>
);

export const Skeleton: React.FC<{ h?: number; w?: string }> = ({ h = 20, w = '100%' }) => (
  <div style={{ height: h, width: w, borderRadius: 12, background: 'var(--k-soft)' }} className="animate-pulse" />
);

export const LoadError: React.FC<{ error: unknown; retry: () => void; what: string }> = ({ error, retry, what }) => (
  <div className="k-card">
    <h2 className="k-h3">Couldn’t load {what}</h2>
    <p className="k-sub" style={{ marginTop: 4 }}>{error instanceof Error ? error.message : 'The server didn’t respond.'}</p>
    <button onClick={retry} className="k-btn k-btn--soft" style={{ marginTop: 16 }}>Try again</button>
  </div>
);
