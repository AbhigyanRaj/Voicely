import React from 'react';
import { NavLink, Link } from 'react-router-dom';
import { AudioLines, ListTree, KeyRound, BookOpen, Settings, LogOut, Menu } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

/**
 * The signed-in app: a white sidebar on an off-white canvas. Everything a
 * developer does here is about endpoints -- making them, the keys they run on,
 * and what happened on them.
 */

const NAV = [
  { to: '/endpoints', label: 'Endpoints', icon: AudioLines },
  { to: '/sessions', label: 'Sessions', icon: ListTree },
  { to: '/keys', label: 'Provider keys', icon: KeyRound },
  { to: '/docs', label: 'Docs', icon: BookOpen },
] as const;

const Item: React.FC<{ to: string; label: string; icon: React.ElementType; onClick?: () => void }> = ({ to, label, icon: Icon, onClick }) => (
  <NavLink to={to} onClick={onClick} className={({ isActive }) => 'k-nav-item' + (isActive ? ' is-active' : '')}>
    <Icon size={17} strokeWidth={1.5} aria-hidden="true" />
    <span>{label}</span>
  </NavLink>
);

const SidebarContent: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const { user, signOut } = useAuth();
  return (
    <>
      <div style={{ padding: '22px 24px 14px' }}>
        <Link to="/" className="k-wordmark" aria-label="voicely home">voicely</Link>
      </div>
      <nav className="k-nav" aria-label="Main">
        {NAV.map(n => <Item key={n.to} {...n} onClick={onNavigate} />)}
      </nav>
      <div style={{ marginTop: 'auto', borderTop: '1px solid var(--k-st-2)', padding: '12px' }}>
        <Item to="/settings" label="Settings" icon={Settings} onClick={onNavigate} />
        <div style={{ padding: '10px 12px 4px' }}>
          <div className="k-body" style={{ fontSize: 14, color: 'var(--k-tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {user?.name || user?.email}
          </div>
          <button
            onClick={() => { signOut().catch(() => {}); }}
            className="k-meta"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 4 }}
          >
            <LogOut size={14} strokeWidth={1.5} aria-hidden="true" /> Sign out
          </button>
        </div>
      </div>
    </>
  );
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="kit k-shell">
      <aside className="k-sidebar"><SidebarContent /></aside>
      <div className="k-main">
        {/* Phones: the sidebar folds into a drawer behind a top bar. */}
        <div className="k-topbar">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="k-btn k-btn--soft k-btn--sm"><Menu size={16} strokeWidth={1.5} /></button>
          <span className="k-wordmark" style={{ fontSize: 20 }}>voicely</span>
        </div>
        {open && (
          <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
            <div className="absolute inset-0 bg-black/20" onClick={() => setOpen(false)} />
            <div className="absolute left-0 top-0 bottom-0 w-[264px] bg-white flex flex-col"><SidebarContent onNavigate={() => setOpen(false)} /></div>
          </div>
        )}
        <main className="k-page">{children}</main>
      </div>
    </div>
  );
};

export default AppShell;
