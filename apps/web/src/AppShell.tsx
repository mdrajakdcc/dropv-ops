import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { isDesktopApp, isViewingChatChannel, openOpsLink, type DesktopNotifyPayload } from './lib/desktop';
import { useAuth } from './auth';
import { can, hasRole } from './api';
import { NotificationBell } from './components/NotificationBell';
import { ChatUnreadBadge } from './components/chat/ChatUnreadBadge';
import { ThemeToggle } from './components/ThemeToggle';
import { UserFace } from './components/UserFace';
import { useChatRealtimeBridge } from './lib/useChatRealtime';
import { CallProvider } from './lib/CallProvider';
import { CallOverlay } from './components/chat/CallOverlay';
import { ensureFreshSession, getRefreshToken } from './api';
import { reconnectChatSocket } from './lib/chatSocket';
import { LEGAL_PAGES } from './pages/legalPages';

type NavItem = {
  to: string;
  label: string;
  end?: boolean;
  perm?: string[];
  roles?: string[];
  adminOnly?: boolean;
  external?: boolean;
};

type NavGroup = {
  label: string;
  adminOnly?: boolean;
  children: NavItem[];
};

type NavEntry = NavItem | NavGroup;

function isNavGroup(entry: NavEntry): entry is NavGroup {
  return 'children' in entry;
}

const links: NavEntry[] = [
  { to: '/', label: 'My Work', end: true },
  { to: '/leads', label: 'Leads', perm: ['leads:read', 'leads:read_own'] },
  { to: '/jobs', label: 'Jobs', perm: ['jobs:read', 'jobs:read_own'] },
  { to: '/chat', label: 'Chat' },
  { to: '/feeds', label: 'TeemBOOK' },
  { to: '/dashboard', label: 'Dashboard', roles: ['admin'], adminOnly: true },
  { to: '/reports', label: 'Reports', perm: ['dashboard:read', 'jobs:read', 'jobs:export'] },
  { to: '/tickets', label: 'Tickets', perm: ['tickets:read', 'tickets:manage'] },
  {
    label: 'Website',
    adminOnly: true,
    children: [
      {
        to: '/home',
        label: 'Home',
        adminOnly: true,
      },
      {
        to: '/products',
        label: 'Products',
        perm: ['products:read', 'products:manage', 'catalog:read', 'catalog:manage'],
      },
      {
        to: '/accessories',
        label: 'Accessories',
        adminOnly: true,
      },
      {
        to: '/subscriptions',
        label: 'Subscriptions',
        adminOnly: true,
      },
      {
        to: '/blogs',
        label: 'Blogs',
        adminOnly: true,
      },
      {
        to: '/events',
        label: 'Events',
        adminOnly: true,
      },
      {
        to: '/contact',
        label: 'Contact Information',
        adminOnly: true,
        end: true,
      },
      {
        to: '/contact-forms',
        label: 'Contact Form',
        adminOnly: true,
      },
      {
        to: '/newsletter',
        label: 'Newsletter',
        adminOnly: true,
      },
      ...LEGAL_PAGES.map((page) => ({
        to: `/legal/${page.slug}`,
        label: page.title,
        adminOnly: true,
      })),
    ],
  },
  { to: '/short-links', label: 'URL & QR' },
  {
    to: '/notifications',
    label: 'Notifications',
    perm: ['notifications:read'],
  },
  {
    to: '/admin',
    label: 'Admin',
    perm: ['users:manage', 'roles:manage', 'users:read', 'roles:read'],
  },
];

function MenuIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 7h16M4 12h16M4 17h16"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 6l12 12M18 6L6 18"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function NavGroupBlock({ group, onNavigate }: { group: NavGroup; onNavigate?: () => void }) {
  const location = useLocation();
  const childActive = group.children.some(
    (item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
  );
  const [open, setOpen] = useState(childActive);

  useEffect(() => {
    if (childActive) setOpen(true);
  }, [childActive]);

  return (
    <div className={`nav-group${open ? ' is-open' : ''}${childActive ? ' is-active' : ''}`}>
      <button
        type="button"
        className="nav-group-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{group.label}</span>
        <svg className="nav-group-arrow" viewBox="0 0 20 20" fill="none" aria-hidden>
          <path d="M7.5 5l5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open
        ? group.children.map((item) => <NavItemLink key={item.to} item={item} onNavigate={onNavigate} />)
        : null}
    </div>
  );
}

function NavItemLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  if (item.external) {
    return (
      <a href={item.to} target="_blank" rel="noopener noreferrer" onClick={onNavigate}>
        {item.label}
      </a>
    );
  }
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={item.to === '/chat' ? 'chat-nav' : undefined}
      onClick={onNavigate}
    >
      {item.label}
      {item.to === '/chat' && <ChatUnreadBadge />}
    </NavLink>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const desktop = isDesktopApp();
  const [incoming, setIncoming] = useState<DesktopNotifyPayload | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  useChatRealtimeBridge();

  function itemAllowed(item: NavItem) {
    if (desktop) return item.to === '/chat' || item.to === '/feeds';
    if (item.to === '/feeds') return false;
    if (item.to === '/dashboard' || item.adminOnly) return hasRole(user, 'admin');
    if (item.roles?.length) return item.roles.some((r) => hasRole(user, r));
    return !item.perm || can(user, ...item.perm);
  }

  const visible = links.flatMap((entry) => {
    if (isNavGroup(entry)) {
      if (entry.adminOnly && !hasRole(user, 'admin')) return [];
      const children = entry.children.filter(itemAllowed);
      return children.length ? [{ ...entry, children }] : [];
    }
    return itemAllowed(entry) ? [entry] : [];
  });
  const visibleFlat = visible.flatMap((entry) => (isNavGroup(entry) ? entry.children : [entry]));

  useEffect(() => {
    if (!desktop || !window.dropvDesktop?.onNavigate) return;
    return window.dropvDesktop.onNavigate((path) => {
      if (!path.startsWith('/chat') && !path.startsWith('/feeds') && !path.startsWith('/profile')) {
        openOpsLink(path);
        return;
      }
      const [pathname, search = ''] = path.split('?');
      navigate({ pathname, search: search ? `?${search}` : '' });
    });
  }, [desktop, navigate]);

  useEffect(() => {
    if (!desktop || !window.dropvDesktop?.onResume) return;
    return window.dropvDesktop.onResume(() => {
      if (getRefreshToken()) ensureFreshSession().then((ok) => ok && reconnectChatSocket());
      else reconnectChatSocket();
    });
  }, [desktop]);

  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setNavOpen(false);
    }
    function onResize() {
      if (window.innerWidth >= 1024) setNavOpen(false);
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [navOpen]);

  useEffect(() => {
    function onIncoming(event: Event) {
      const data = (event as CustomEvent<DesktopNotifyPayload>).detail;
      if (!data?.channelId || isViewingChatChannel(data.channelId)) return;
      setIncoming(data);
      window.setTimeout(() => {
        setIncoming((current) => (current?.messageId === data.messageId ? null : current));
      }, 8000);
    }
    window.addEventListener('dropv:chat-notify', onIncoming);
    return () => window.removeEventListener('dropv:chat-notify', onIncoming);
  }, []);

  return (
    <CallProvider>
    <div className={`layout${desktop ? ' is-desktop-chat' : ''}${navOpen ? ' nav-open' : ''}`}>
      {!desktop && navOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close menu"
          onClick={() => setNavOpen(false)}
        />
      )}
      <aside className="sidebar" id="app-sidebar">
        <NavLink to={desktop ? '/feeds' : '/'} end={!desktop} className="brand" aria-label="TeemBOOK">
          <img src="/dropv-logo.png" alt="dropV" />
        </NavLink>
        <nav className="nav">
          {visible.map((entry) =>
            isNavGroup(entry) ? (
              <NavGroupBlock key={entry.label} group={entry} onNavigate={() => setNavOpen(false)} />
            ) : (
              <NavItemLink key={entry.to} item={entry} onNavigate={() => setNavOpen(false)} />
            )
          )}
        </nav>
        <div className="sidebar-user">
          <div className="muted" style={{ fontSize: '0.75rem' }}>
            {user?.roles?.join(', ')}
          </div>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="topbar-spacer">
            {!desktop && (
              <button
                type="button"
                className="sidebar-toggle"
                aria-label={navOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={navOpen}
                aria-controls="app-sidebar"
                onClick={() => setNavOpen((open) => !open)}
              >
                {navOpen ? <CloseIcon /> : <MenuIcon />}
              </button>
            )}
            {desktop && (
              <nav className="desktop-tabs" aria-label="Desktop sections">
                <NavLink to="/chat">
                  Chat
                  <ChatUnreadBadge />
                </NavLink>
                <NavLink to="/feeds">TeemBOOK</NavLink>
              </nav>
            )}
          </div>
          <div className="topbar-actions">
            {user?.name && (
              <NavLink to={`/profile/${user.id}`} className="topbar-profile" title="Your profile">
                <UserFace name={user.name} src={user.avatarUrl} size={32} />
                <span className="topbar-user">{user.name}</span>
              </NavLink>
            )}
            <ThemeToggle />
            {!desktop && <NotificationBell />}
            {desktop && (
              <button
                type="button"
                className="secondary btn-compact"
                onClick={() => openOpsLink('/')}
              >
                Open Ops
              </button>
            )}
            <button type="button" className="secondary btn-compact topbar-logout" onClick={() => logout()}>
              Log out
            </button>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
      {incoming && (
        <button
          type="button"
          className="chat-incoming"
          onClick={() => {
            const channelId = incoming.channelId;
            const messageId = incoming.messageId;
            setIncoming(null);
            if (!channelId) return;
            navigate(
              messageId
                ? `/chat/${channelId}?msg=${encodeURIComponent(messageId)}`
                : `/chat/${channelId}`
            );
          }}
        >
          <strong>{incoming.title || 'New message'}</strong>
          <span>{incoming.body || 'Open conversation'}</span>
        </button>
      )}
      {!desktop && (
        <nav className="mobile-nav">
          {visibleFlat.slice(0, 5).map((l) => (
            <NavItemLink key={l.to} item={l} onNavigate={() => setNavOpen(false)} />
          ))}
        </nav>
      )}
      <CallOverlay />
    </div>
    </CallProvider>
  );
}
