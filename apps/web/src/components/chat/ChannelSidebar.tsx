import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { UserFace } from '../UserFace';
import { PresenceDot, isOnline } from './PresenceDot';
import type { ChatChannel } from './types';

type Props = {
  channels: ChatChannel[];
  activeId?: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onSelect: (channel: ChatChannel) => void;
  onNewDm: () => void;
  onNewChannel: () => void;
  onSearchMessages: () => void;
  onPin: (channel: ChatChannel, pinned: boolean) => void;
  onRename: (channel: ChatChannel, name: string) => void;
  onArchive: (channel: ChatChannel, archived: boolean) => void;
  onDelete: (channel: ChatChannel) => void;
};

type View = 'home' | 'dms';

const VIEW_KEY = 'dropv-chat-view';

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

/** Slack-style list timestamp: time today, "Yesterday", weekday this week, else "October 12th". */
export function listTime(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  if (days <= 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  const month = d.toLocaleDateString(undefined, { month: 'long' });
  const base = `${month} ${ordinal(d.getDate())}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base}, ${d.getFullYear()}`;
}

function matches(ch: ChatChannel, q: string) {
  if (!q) return true;
  const hay = `${ch.name} ${ch.lastPreview} ${ch.otherUser?.email || ''}`.toLowerCase();
  return hay.includes(q);
}

/** Strip lightweight markdown so list previews read as plain text. */
function plainPreview(text?: string) {
  return (text || '')
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(^|\s)[_~](\S[^_~\n]*?)[_~](?=\s|$|[.,!?])/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*(?:>|[-*•])\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function byRecent(a: ChatChannel, b: ChatChannel) {
  return new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime();
}

/* ---------- icons ---------- */
const svg = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true } as const;
const stroke = { stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function HomeIcon() {
  return (
    <svg {...svg}>
      <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z" {...stroke} />
    </svg>
  );
}
function DmIcon() {
  return (
    <svg {...svg}>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h7A2.5 2.5 0 0 1 16 6.5v4a2.5 2.5 0 0 1-2.5 2.5H9l-3.5 3v-3A2.5 2.5 0 0 1 4 10.5v-4Z" {...stroke} />
      <path d="M18.5 9A1.5 1.5 0 0 1 20 10.5v4a2 2 0 0 1-2 2v2.5l-3-2.5h-3" {...stroke} />
    </svg>
  );
}
function SearchIcon({ size = 20 }: { size?: number }) {
  return (
    <svg {...svg} width={size} height={size}>
      <circle cx="11" cy="11" r="6.5" {...stroke} />
      <path d="M16 16.5 20 20.5" {...stroke} />
    </svg>
  );
}
function PlusIcon({ size = 20 }: { size?: number }) {
  return (
    <svg {...svg} width={size} height={size}>
      <path d="M12 5v14M5 12h14" {...stroke} />
    </svg>
  );
}
function ComposeIcon() {
  return (
    <svg {...svg} width={18} height={18}>
      <path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" {...stroke} />
      <path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 8.5-8.5Z" {...stroke} />
    </svg>
  );
}
function PanelIcon() {
  return (
    <svg {...svg} width={18} height={18}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" {...stroke} />
      <path d="M9 5v14" {...stroke} />
    </svg>
  );
}
function Caret({ open }: { open: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`sk-caret${open ? '' : ' is-closed'}`}>
      <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DmFace({ ch, size }: { ch: ChatChannel; size: number }) {
  const online = ch.otherUser?.online ?? isOnline(ch.otherUser?.lastSeenAt);
  return (
    <span className="sk-face">
      <UserFace name={ch.otherUser?.name || ch.name} src={ch.otherUser?.avatarUrl} size={size} />
      <PresenceDot online={online} />
    </span>
  );
}

export function ChannelSidebar(props: Props) {
  const {
    channels,
    activeId,
    collapsed,
    onToggleCollapsed,
    onSelect,
    onNewDm,
    onNewChannel,
    onSearchMessages,
    onPin,
    onRename,
    onArchive,
    onDelete,
  } = props;

  const [view, setView] = useState<View>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'dms' ? 'dms' : 'home';
    } catch {
      return 'home';
    }
  });
  const [query, setQuery] = useState('');
  const [unreadsOnly, setUnreadsOnly] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [closed, setClosed] = useState<Record<string, boolean>>({ archived: true });
  const newRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () => channels.filter((c) => matches(c, q) && (!unreadsOnly || c.unreadCount > 0)),
    [channels, q, unreadsOnly]
  );
  const starred = visible.filter((c) => c.pinned && !c.archived);
  const rooms = visible.filter((c) => c.type !== 'dm' && !c.pinned && !c.archived);
  const dms = visible.filter((c) => c.type === 'dm' && !c.pinned && !c.archived);
  const archived = visible.filter((c) => c.archived);
  const dmList = useMemo(
    () => visible.filter((c) => c.type === 'dm' && !c.archived).sort(byRecent),
    [visible]
  );
  const unreadTotal = channels.reduce((n, c) => n + (c.unreadCount || 0), 0);
  const dmUnread = channels.filter((c) => c.type === 'dm').reduce((n, c) => n + (c.unreadCount || 0), 0);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (!newRef.current?.contains(t)) setNewOpen(false);
      if (!menuRef.current?.contains(t)) setMenuId(null);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  function pickView(next: View) {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* ignore */
    }
    if (collapsed) onToggleCollapsed();
  }

  function startRename(ch: ChatChannel) {
    setRenameId(ch._id);
    setRenameValue(ch.name);
    setMenuId(null);
  }

  function submitRename(e: FormEvent, ch: ChatChannel) {
    e.preventDefault();
    const name = renameValue.trim();
    if (name && name !== ch.name) onRename(ch, name);
    setRenameId(null);
  }

  function rowMenu(ch: ChatChannel) {
    return (
      <>
        <button
          type="button"
          className="sk-row-more"
          aria-label={`Actions for ${ch.name}`}
          aria-expanded={menuId === ch._id}
          onClick={(e) => {
            e.stopPropagation();
            setMenuId((id) => (id === ch._id ? null : ch._id));
          }}
        >
          ⋮
        </button>
        {menuId === ch._id && (
          <div className="sk-menu sk-row-menu" ref={menuRef} role="menu">
            <button type="button" role="menuitem" onClick={() => { setMenuId(null); onPin(ch, !ch.pinned); }}>
              {ch.pinned ? 'Unstar' : 'Star'}
            </button>
            <button type="button" role="menuitem" onClick={() => startRename(ch)}>
              Rename
            </button>
            {ch.type !== 'org' && (
              <button type="button" role="menuitem" onClick={() => { setMenuId(null); onArchive(ch, !ch.archived); }}>
                {ch.archived ? 'Unarchive' : 'Archive'}
              </button>
            )}
            {ch.type !== 'org' && (
              <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenuId(null); onDelete(ch); }}>
                {ch.type === 'dm' ? 'Remove from list' : 'Leave channel'}
              </button>
            )}
          </div>
        )}
      </>
    );
  }

  function renameForm(ch: ChatChannel) {
    return (
      <form className="sk-rename" onSubmit={(e) => submitRename(e, ch)}>
        <input
          autoFocus
          value={renameValue}
          maxLength={80}
          aria-label="Conversation name"
          onChange={(e) => setRenameValue(e.target.value)}
          onBlur={() => setRenameId(null)}
          onClick={(e) => e.stopPropagation()}
        />
      </form>
    );
  }

  /** Compact one-line row used in the Home view. */
  function homeRow(ch: ChatChannel) {
    const active = ch._id === activeId;
    const unread = ch.unreadCount > 0;
    return (
      <div key={ch._id} className={`sk-row${active ? ' is-active' : ''}${unread ? ' is-unread' : ''}${ch.joined ? '' : ' is-unjoined'}`}>
        <button type="button" className="sk-row-main" onClick={() => onSelect(ch)} title={ch.name}>
          {ch.type === 'dm' ? (
            <DmFace ch={ch} size={20} />
          ) : (
            <span className="sk-hash" aria-hidden="true">{ch.type === 'public' || ch.type === 'org' ? '#' : '🔒'}</span>
          )}
          {renameId === ch._id ? renameForm(ch) : <span className="sk-row-name">{ch.name}</span>}
          {unread && <span className="sk-badge">{ch.unreadCount > 99 ? '99+' : ch.unreadCount}</span>}
        </button>
        {rowMenu(ch)}
      </div>
    );
  }

  /** Two-line row with preview used in the Direct messages view. */
  function dmRow(ch: ChatChannel) {
    const active = ch._id === activeId;
    const unread = ch.unreadCount > 0;
    return (
      <div key={ch._id} className={`sk-dm${active ? ' is-active' : ''}${unread ? ' is-unread' : ''}`}>
        <button type="button" className="sk-dm-main" onClick={() => onSelect(ch)}>
          <DmFace ch={ch} size={36} />
          <span className="sk-dm-copy">
            <span className="sk-dm-top">
              {renameId === ch._id ? renameForm(ch) : <span className="sk-dm-name">{ch.name}</span>}
              <time dateTime={ch.lastMessageAt}>{listTime(ch.lastMessageAt)}</time>
            </span>
            <span className="sk-dm-preview">{plainPreview(ch.lastPreview) || 'No messages yet'}</span>
          </span>
          {unread && <span className="sk-badge">{ch.unreadCount > 99 ? '99+' : ch.unreadCount}</span>}
        </button>
        {rowMenu(ch)}
      </div>
    );
  }

  function section(key: string, label: string, rows: ChatChannel[], addLabel?: string, onAdd?: () => void) {
    if (!rows.length && !onAdd) return null;
    const open = !closed[key];
    return (
      <section className="sk-section" key={key}>
        <button
          type="button"
          className="sk-section-head"
          aria-expanded={open}
          onClick={() => setClosed((c) => ({ ...c, [key]: open }))}
        >
          <Caret open={open} />
          {label}
        </button>
        {open && rows.map(homeRow)}
        {open && onAdd && (
          <button type="button" className="sk-row-main sk-add" onClick={onAdd}>
            <span className="sk-add-icon" aria-hidden="true">
              <PlusIcon size={14} />
            </span>
            <span className="sk-row-name">{addLabel}</span>
          </button>
        )}
      </section>
    );
  }

  return (
    <div className={`sk-nav${collapsed ? ' is-collapsed' : ''}`}>
      <nav className="sk-rail" aria-label="Chat sections">
        <button
          type="button"
          className={`sk-rail-btn${view === 'home' && !collapsed ? ' is-active' : ''}`}
          onClick={() => pickView('home')}
        >
          <span className="sk-rail-icon">
            <HomeIcon />
            {unreadTotal > 0 && view !== 'home' && <span className="sk-rail-dot" />}
          </span>
          <span className="sk-rail-label">Home</span>
        </button>
        <button
          type="button"
          className={`sk-rail-btn${view === 'dms' && !collapsed ? ' is-active' : ''}`}
          onClick={() => pickView('dms')}
        >
          <span className="sk-rail-icon">
            <DmIcon />
            {dmUnread > 0 && <span className="sk-rail-count">{dmUnread > 9 ? '9+' : dmUnread}</span>}
          </span>
          <span className="sk-rail-label">DMs</span>
        </button>
        <button type="button" className="sk-rail-btn" onClick={onSearchMessages}>
          <span className="sk-rail-icon">
            <SearchIcon />
          </span>
          <span className="sk-rail-label">Search</span>
        </button>
        <div className="sk-rail-spacer" />
        <div className="sk-new-wrap" ref={newRef}>
          <button
            type="button"
            className="sk-rail-new"
            aria-label="New message"
            title="New"
            onClick={() => setNewOpen((v) => !v)}
          >
            <PlusIcon />
          </button>
          {newOpen && (
            <div className="sk-menu sk-new-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { setNewOpen(false); onNewDm(); }}>
                Direct message
              </button>
              <button type="button" role="menuitem" onClick={() => { setNewOpen(false); onNewChannel(); }}>
                Channel
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className="sk-rail-new sk-rail-collapse"
          aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
          title={collapsed ? 'Show sidebar' : 'Hide sidebar'}
          onClick={onToggleCollapsed}
        >
          <PanelIcon />
        </button>
      </nav>

      {!collapsed && (
        <aside className="sk-side" aria-label="Conversations">
          <header className="sk-side-head">
            <h2>{view === 'dms' ? 'Direct messages' : 'dropV Chat'}</h2>
            <label className="sk-toggle" title="Show only unread conversations">
              <span>Unreads</span>
              <input
                type="checkbox"
                role="switch"
                checked={unreadsOnly}
                onChange={(e) => setUnreadsOnly(e.target.checked)}
              />
              <span className="sk-toggle-track" aria-hidden="true" />
            </label>
            <button
              type="button"
              className="sk-icon-btn"
              aria-label={view === 'dms' ? 'New direct message' : 'New message'}
              title={view === 'dms' ? 'New direct message' : 'New message'}
              onClick={onNewDm}
            >
              <ComposeIcon />
            </button>
          </header>

          <div className="sk-find">
            <SearchIcon size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={view === 'dms' ? 'Find a DM…' : 'Find a conversation…'}
              aria-label="Find a conversation"
            />
          </div>

          {view === 'dms' ? (
            <div className="sk-list sk-dm-list">
              {dmList.length ? (
                dmList.map(dmRow)
              ) : (
                <p className="sk-empty">
                  {unreadsOnly ? 'No unread direct messages.' : q ? 'No matches.' : 'No direct messages yet.'}
                </p>
              )}
            </div>
          ) : (
            <div className="sk-list">
              {section('starred', 'Starred', starred)}
              {section('channels', 'Channels', rooms, 'Add channels', onNewChannel)}
              {section('dms', 'Direct messages', dms, 'Add coworkers', onNewDm)}
              {section('archived', `Archived${archived.length ? ` (${archived.length})` : ''}`, archived)}
              {unreadsOnly && !visible.length && <p className="sk-empty">You’re all caught up.</p>}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
