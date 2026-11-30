import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mic, ArrowRight, Headphones, CalendarCheck, Wallet, Zap, Hand, MessageCircle, Languages, KeyRound, Radio } from 'lucide-react';
import { VoiceSandbox } from './VoiceSandbox';
import { AuthModal } from './AuthModal';
import { useAuth } from '../contexts/AuthContext';
import { getApiBaseUrl } from '../lib/api';
import { Code } from './app/ui';
import { s2sUrl } from '../lib/endpoints';

/**
 * The home page: what Voicely is (a speech-to-speech API for Indian languages),
 * a sandbox to hear it right now on our keys, and the three steps to an
 * endpoint of your own on yours. Every claim here is something the product does.
 */

const DEMOS = [
  { id: 'demo-agent-support', icon: Headphones, title: 'Customer support', body: 'An online store’s support line. Ask where your order is, or how returns work.' },
  { id: 'demo-agent-booking', icon: CalendarCheck, title: 'Appointment booking', body: 'A clinic front desk. Book a time with a doctor, or move one.' },
  { id: 'demo-agent-emi-reminder', icon: Wallet, title: 'Payment reminder', body: 'A loan EMI is due. Tell it when you can pay, or that you can’t.' },
];

const FEATURES = [
  { icon: Zap, title: 'Fast turns', body: 'Recognition, reply and speech all stream, and the reply starts before you finish talking. Turn latency is measured on every turn and published.' },
  { icon: Hand, title: 'Interrupt any time', body: 'Talk over the agent and it stops, the way a person would. Coughs and background noise don’t cut it off.' },
  { icon: MessageCircle, title: 'Sounds like a conversation', body: 'Short spoken replies, a quick “mm” while it thinks, one question at a time.' },
  { icon: Languages, title: 'Six languages', body: 'English, Hindi, Tamil, Telugu, Marathi and Bengali, each with its own speech model and voices.' },
  { icon: KeyRound, title: 'Your own keys', body: 'Endpoints run on your Deepgram, Groq and Cartesia accounts. Keys are checked, encrypted and never shown again.' },
  { icon: Radio, title: 'One WebSocket', body: 'PCM audio in, PCM audio out, with live transcripts and interrupt events on the same socket.' },
];

const FAQ = [
  { q: 'What does it cost?', a: 'Voicely is free. Sessions on your endpoints run on your own Deepgram, Groq and Cartesia accounts, and each provider bills you directly for what you use. The sandbox on this page runs on ours.' },
  { q: 'Which languages work?', a: 'English, Hindi, Tamil, Telugu, Marathi and Bengali. You pick one per endpoint, and the agent is told to speak only that language.' },
  { q: 'What audio do I send and get back?', a: '16-bit mono PCM at 8 to 48 kHz (or 8 kHz mu-law) in, and 16-bit mono PCM at 24 kHz out, as binary WebSocket frames.' },
  { q: 'Can it make phone calls?', a: 'Not by itself. It is a speech-to-speech API: connect it to your own telephony, app or browser client. It accepts 8 kHz mu-law, the format phone lines use.' },
  { q: 'Are there limits?', a: '5 live sessions per endpoint, 10 per account, 30 minutes per session and 20 endpoints per account.' },
];

const SNIPPET = (url: string) => `import WebSocket from 'ws';

const ws = new WebSocket('${url}?sample_rate=16000', {
  headers: { Authorization: 'Bearer vk_live_…' },
});

ws.on('message', (data, isBinary) => {
  if (isBinary) return speaker.write(data);   // the agent's voice
  const msg = JSON.parse(data);
  if (msg.type === 'ready') mic.on('data', (pcm) => ws.send(pcm));
  if (msg.type === 'interrupt') speaker.flush();
});`;

function useMeasuredLatency() {
  const [p50, setP50] = useState<number | null>(null);
  useEffect(() => {
    fetch(`${getApiBaseUrl()}/metrics`)
      .then(r => r.json())
      .then(d => {
        const m = d?.latency?.['turn.mouth_to_ear'];
        if (m && m.count > 20 && Number.isFinite(m.p50)) setP50(Math.round(m.p50));
      })
      .catch(() => {});
  }, []);
  return p50;
}

export const Landing: React.FC = () => {
  const { user } = useAuth();
  const [auth, setAuth] = useState<null | 'login' | 'signup'>(null);
  const [sandbox, setSandbox] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const p50 = useMeasuredLatency();
  const s2s = s2sUrl();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Anonymous visitor count, as before.
  useEffect(() => {
    try {
      let id = localStorage.getItem('voicely_visitor_id');
      if (!id) { id = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2); localStorage.setItem('voicely_visitor_id', id); }
      fetch(`${getApiBaseUrl()}/stats/visitors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: id }) }).catch(() => {});
    } catch { /* storage blocked */ }
  }, []);

  const getKey = user
    ? <Link to="/endpoints" className="k-btn k-btn--hero k-btn--hero-outline">Open your endpoints <ArrowRight size={16} strokeWidth={1.5} /></Link>
    : <button className="k-btn k-btn--hero k-btn--hero-outline" onClick={() => setAuth('signup')}>Get your API key <ArrowRight size={16} strokeWidth={1.5} /></button>;

  return (
    <div className="kit" style={{ minHeight: '100vh' }}>
      <header className={`k-header${scrolled ? ' is-scrolled' : ''}`}>
        <div className="k-container" style={{ height: 68, display: 'flex', alignItems: 'center', gap: 20 }}>
          <Link to="/" className="k-wordmark">voicely</Link>
          <nav style={{ display: 'flex', gap: 20, marginLeft: 12 }} className="k-meta">
            <a href="#demos" className="hidden sm:inline" style={{ fontSize: 15 }}>Demos</a>
            <a href="#how" className="hidden sm:inline" style={{ fontSize: 15 }}>How it works</a>
            <Link to="/developer/docs" style={{ fontSize: 15 }}>Docs</Link>
          </nav>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            {user ? (
              <Link to="/endpoints" className="k-btn k-btn--ink">Open app</Link>
            ) : (
              <>
                <button className="k-btn k-btn--soft hidden sm:inline-flex" onClick={() => setAuth('login')}>Sign in</button>
                <button className="k-btn k-btn--ink" onClick={() => setAuth('signup')}>Get started</button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="k-hero">
          <div className="k-hero__glow" aria-hidden="true" />
          <div className="k-container" style={{ position: 'relative' }}>
            <span className="k-badge">Speech-to-speech API · 6 Indian languages</span>
            <h1 style={{ marginTop: 24 }}>Voice agents that talk<br />the way people do</h1>
            <p className="k-lead">
              Stream a caller’s voice in and get your agent’s voice back over one WebSocket, in English, Hindi, Tamil,
              Telugu, Marathi and Bengali. Bring your own Deepgram, Groq and Cartesia keys.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginTop: 32 }}>
              <button className="k-btn k-btn--hero k-btn--hero-primary" onClick={() => setSandbox(DEMOS[0].id)}>
                <Mic size={17} strokeWidth={1.5} /> Talk to a demo agent
              </button>
              {getKey}
            </div>
            <p className="k-meta" style={{ marginTop: 16 }}>No sign-up for the demo. It uses your microphone for a minute.</p>
          </div>
        </section>

        <section id="demos" className="k-section" style={{ paddingTop: 40 }}>
          <div className="k-container">
            <h2 className="k-section-title">Hear it first</h2>
            <p className="k-section-intro">Three agents, one engine. Pick a language inside, then talk, and interrupt it.</p>
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))' }}>
              {DEMOS.map(d => (
                <div key={d.id} className="k-card k-card--hover" style={{ display: 'flex', flexDirection: 'column' }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--k-indigo-50)', border: '1px solid var(--k-indigo-200)', display: 'grid', placeItems: 'center', color: 'var(--k-indigo-800)' }}>
                    <d.icon size={20} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <h3 className="k-h3" style={{ marginTop: 18, fontSize: 20 }}>{d.title}</h3>
                  <p className="k-body" style={{ color: 'var(--k-tx-3)', marginTop: 6, flex: 1 }}>{d.body}</p>
                  <button className="k-btn k-btn--soft" style={{ marginTop: 20, alignSelf: 'flex-start' }} onClick={() => setSandbox(d.id)}>
                    <Mic size={15} strokeWidth={1.5} /> Talk to it
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="k-section">
          <div className="k-container">
            <h2 className="k-section-title">Your own agent in three steps</h2>
            <p className="k-section-intro">An endpoint is an agent you describe in plain words, with its own key.</p>
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', marginBottom: 24 }}>
              {[
                ['Add your provider keys', 'Paste your Deepgram, Groq and Cartesia keys. Each one is checked with its provider and stored encrypted.'],
                ['Create an endpoint', 'Write its instructions, choose a language and a voice, and optionally a first line. Copy its key.'],
                ['Connect', 'Open a WebSocket with the key, stream microphone audio, and play back what comes in. Test it in the dashboard first.'],
              ].map(([t, b], i) => (
                <div key={t} className="k-card">
                  <span className="k-pill k-pill--indigo">Step {i + 1}</span>
                  <h3 className="k-h3" style={{ marginTop: 14 }}>{t}</h3>
                  <p className="k-body" style={{ color: 'var(--k-tx-3)', marginTop: 6 }}>{b}</p>
                </div>
              ))}
            </div>
            <div style={{ maxWidth: 760, margin: '0 auto' }}>
              <Code label="node" code={SNIPPET(s2s)} />
              <p className="k-meta" style={{ textAlign: 'center', marginTop: 12 }}>
                Full protocol, close codes and browser and Python examples in the <Link to="/developer/docs" className="k-link">docs</Link>.
              </p>
            </div>
          </div>
        </section>

        <section className="k-section">
          <div className="k-container">
            <h2 className="k-section-title">Built to feel live</h2>
            <p className="k-section-intro">
              The same engine runs the demos above and every endpoint.
              {p50 !== null && <> Median reply time right now: <b style={{ fontWeight: 525, color: 'var(--k-tx)' }}>{p50} ms</b>.</>}
            </p>
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }}>
              {FEATURES.map(f => (
                <div key={f.title} className="k-card">
                  <f.icon size={20} strokeWidth={1.5} style={{ color: 'var(--k-indigo-600)' }} aria-hidden="true" />
                  <h3 className="k-h3" style={{ marginTop: 14 }}>{f.title}</h3>
                  <p className="k-body" style={{ color: 'var(--k-tx-3)', marginTop: 6 }}>{f.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="k-section">
          <div className="k-container" style={{ maxWidth: 820 }}>
            <h2 className="k-section-title" style={{ marginBottom: 32 }}>Questions</h2>
            <div className="k-card" style={{ padding: '8px 24px' }}>
              {FAQ.map((f, i) => (
                <details key={f.q} style={{ borderTop: i ? '1px solid var(--k-st-2)' : 'none', padding: '18px 0' }}>
                  <summary className="k-h3" style={{ cursor: 'pointer', fontSize: 17 }}>{f.q}</summary>
                  <p className="k-body" style={{ color: 'var(--k-tx-3)', marginTop: 10 }}>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="k-section" style={{ paddingTop: 24 }}>
          <div className="k-container">
            <div className="k-cta-band">
              <h2>Give your product a voice</h2>
              <p style={{ marginTop: 12, fontSize: 17, opacity: 0.85 }}>Free to use. Bring your keys, make an endpoint, connect.</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center', marginTop: 28 }}>
                {user
                  ? <Link to="/endpoints" className="k-btn k-btn--hero k-btn--hero-outline">Open your endpoints</Link>
                  : <button className="k-btn k-btn--hero k-btn--hero-outline" onClick={() => setAuth('signup')}>Get your API key</button>}
                <button className="k-btn k-btn--hero" style={{ color: '#fff', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.35)' }} onClick={() => setSandbox(DEMOS[0].id)}>Try a demo</button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="k-footer">
        <div className="k-container" style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center' }}>
          <span className="k-wordmark" style={{ fontSize: 22 }}>voicely</span>
          <span className="k-meta">Speech-to-speech voice agents in Indian languages.</span>
          <nav className="k-meta" style={{ marginLeft: 'auto', display: 'flex', gap: 18 }}>
            <Link to="/developer/docs">Docs</Link>
            <a href="https://github.com/AbhigyanRaj/Voicely" target="_blank" rel="noreferrer">GitHub</a>
          </nav>
        </div>
      </footer>

      {!!auth && <AuthModal open={!!auth} defaultTab={auth} onClose={() => setAuth(null)} />}
      <VoiceSandbox open={!!sandbox} initialModuleId={sandbox ?? undefined} onClose={() => setSandbox(null)} />
    </div>
  );
};

export default Landing;
