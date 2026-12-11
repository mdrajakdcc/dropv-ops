import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { toast } from '../components/Toast';
import { ChannelSidebar } from '../components/chat/ChannelSidebar';
import { PersonLink } from '../components/PersonLink';
import { UserFace } from '../components/UserFace';
import { ChatSearch } from '../components/chat/ChatSearch';
import { Composer, type ComposerHandle } from '../components/chat/Composer';
import { CreateChannelModal } from '../components/chat/CreateChannelModal';
import { MessageList } from '../components/chat/MessageList';
import { PresenceDot, isOnline } from '../components/chat/PresenceDot';
import { ThreadPanel } from '../components/chat/ThreadPanel';
import {
  emitChatUnreadChanged,
  type ChatChannel,
  type ChatEntity,
  type ChatMessage,
  type ChatSyncData,
  type ChatUser,
  isOwnChatMessage,
} from '../components/chat/types';
import { connectChatSocket, joinChatChannel, onChatEvent } from '../lib/chatSocket';
import { useChatCall } from '../lib/CallProvider';
import { notifyDesktop, openOpsLink } from '../lib/desktop';

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const map = new Map(current.map((m) => [m._id, m]));
  for (const m of incoming) map.set(m._id, m);
  return [...map.values()].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

function payloadMessage(payload: unknown): ChatMessage | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const row = payload as { message?: ChatMessage } & Partial<ChatMessage>;
  if (row.message && row.message._id) return row.message;
  if (row._id && row.channelId) return row as ChatMessage;
  return undefined;
}

function sameId(a?: string | null, b?: string | null) {
  return Boolean(a && b && String(a) === String(b));
}

function CallAudioIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 3h3l1.5 4-2 1.5a12 12 0 0 0 6 6L17 13l4 1.5V18a2 2 0 0 1-2 2A16 16 0 0 1 5 6a2 2 0 0 1 2-3Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CallVideoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="7" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M15 10.5 21 7v10l-6-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function ChatPage() {
  const { user } = useAuth();
  const meId = user?.id || '';
  const navigate = useNavigate();
  const { startCall, call } = useChatCall();
  const { channelId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightId = searchParams.get('msg');
  const threadId = searchParams.get('thread');

  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [threadMessages, setThreadMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<ChatUser[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [modal, setModal] = useState<'channel' | 'dm' | null>(null);
  const [peek, setPeek] = useState<ChatEntity | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; name: string } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    function onDoc(e: MouseEvent) {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [moreOpen]);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('dropv-chat-sidebar') === '1');
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  const lastSyncRef = useRef<string>('');
  const knownIdsRef = useRef(new Set<string>());
  const composerRef = useRef<ComposerHandle>(null);
  const channelIdRef = useRef(channelId);
  const threadIdRef = useRef(threadId);
  const meIdRef = useRef(meId);
  const syncRef = useRef<() => Promise<void>>(async () => undefined);
  const sidebarCollapsed = isMobile ? false : collapsed;

  channelIdRef.current = channelId;
  threadIdRef.current = threadId;
  meIdRef.current = meId;

  const active = channels.find((c) => c._id === channelId) || null;
  const threadRoot = useMemo(
    () => threadMessages.find((m) => m._id === threadId) || messages.find((m) => m._id === threadId) || null,
    [threadMessages, messages, threadId]
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const unreadByChannelRef = useRef<Map<string, number> | null>(null);

  const applyChannels = useCallback((next: ChatChannel[]) => {
    const prev = unreadByChannelRef.current;
    if (!prev) {
      unreadByChannelRef.current = new Map(next.map((ch) => [ch._id, ch.unreadCount || 0]));
    } else {
      for (const ch of next) {
        const count = ch.unreadCount || 0;
        const was = prev.get(ch._id) ?? 0;
        prev.set(ch._id, count);
        if (count > was && ch._id !== channelIdRef.current) {
          notifyDesktop({
            title: ch.otherUser?.name || ch.name || 'New message',
            body: ch.lastPreview || 'Sent a message',
            channelId: ch._id,
          });
        }
      }
    }
    setChannels(next);
    emitChatUnreadChanged();
  }, []);

  const loadChannels = useCallback(async () => {
    const res = await api<{ data: ChatChannel[] }>('/chat/channels');
    applyChannels(res.data || []);
    return res.data || [];
  }, [applyChannels]);

  const loadHistory = useCallback(
    async (id: string, around?: string | null) => {
      const params = new URLSearchParams({ limit: '50' });
      if (around) params.set('around', around);
      const res = await api<{ data: ChatMessage[] }>(`/chat/channels/${id}/messages?${params}`);
      const items = res.data || [];
      setMessages((prev) => {
        const extras = prev.filter((m) => sameId(m.channelId, id) && !items.some((x) => x._id === m._id));
        return mergeMessages(items, extras);
      });
      setHasOlder(items.length >= 50);
      const known = knownIdsRef.current;
      for (const m of items) known.add(m._id);
      const newest = items[items.length - 1];
      if (newest) lastSyncRef.current = newest.updatedAt || newest.createdAt;
    },
    []
  );

  const loadMembers = useCallback(async (id: string) => {
    try {
      const res = await api<{ data: ChatUser[] }>(`/chat/channels/${id}/members`);
      setMembers(res.data || []);
    } catch {
      setMembers([]);
    }
  }, []);

  const loadThread = useCallback(async (id: string) => {
    const res = await api<{ data: ChatMessage[] }>(`/chat/messages/${id}/thread`);
    setThreadMessages(res.data || []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await loadChannels();
        if (cancelled) return;
        if (!channelId && list.length) {
          navigate(`/chat/${list[0]._id}`, { replace: true });
        }
      } catch (err: any) {
        toast.error(err.message || 'Failed to load chat');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadChannels, navigate, channelId]);

  useEffect(() => {
    if (!channelId) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        await loadHistory(channelId, highlightId);
        await loadMembers(channelId);
        await api(`/chat/channels/${channelId}/read`, { method: 'POST' });
        if (!cancelled) await loadChannels();
      } catch (err: any) {
        if (!cancelled) toast.error(err.message || 'Failed to load messages');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [channelId, loadHistory, loadMembers, loadChannels]);

  useEffect(() => {
    if (!threadId) {
      setThreadMessages([]);
      return;
    }
    loadThread(threadId).catch(() => undefined);
  }, [threadId, loadThread]);

  const notifyIfIncoming = useCallback((message?: ChatMessage) => {
    if (!message || isOwnChatMessage(message.authorId, meIdRef.current)) return;
    notifyDesktop({
      title: message.authorId?.name || 'New message',
      body: message.body?.trim() || 'Sent a message',
      channelId: message.channelId,
      messageId: message._id,
    });
  }, []);

  const sync = useCallback(async () => {
    const params = new URLSearchParams();
    if (channelId) params.set('channelId', channelId);
    if (threadId) params.set('threadId', threadId);
    if (lastSyncRef.current) params.set('since', lastSyncRef.current);
    const res = await api<{ data: ChatSyncData }>(`/chat/sync?${params}`);
    if (res.data.serverTime) {
      const newest = (res.data.messages || [])[(res.data.messages || []).length - 1];
      const stamp = newest?.updatedAt || newest?.createdAt;
      if (stamp && (!lastSyncRef.current || new Date(stamp).getTime() >= new Date(lastSyncRef.current).getTime())) {
        lastSyncRef.current = stamp;
      }
    }
    applyChannels(res.data.channels || []);
    if (res.data.messages?.length) {
      const known = knownIdsRef.current;
      for (const m of res.data.messages) {
        const isNew = !known.has(m._id);
        known.add(m._id);
        if (isNew && !sameId(m.channelId, channelIdRef.current)) notifyIfIncoming(m);
      }
      setMessages((prev) => mergeMessages(prev, res.data.messages.filter((m) => !m.parentId)));
    }
    if (res.data.thread?.length) {
      setThreadMessages((prev) => mergeMessages(prev, res.data.thread));
    }
    if (res.data.presence?.length) {
      const map = new Map(res.data.presence.map((p) => [p._id, p]));
      setMembers((prev) =>
        prev.map((m) => {
          const next = map.get(m._id);
          const lastSeenAt = next?.lastSeenAt ?? m.lastSeenAt;
          return {
            ...m,
            lastSeenAt,
            lastReadAt: next?.lastReadAt ?? m.lastReadAt,
            online: isOnline(lastSeenAt),
          };
        })
      );
    }
  }, [channelId, threadId, applyChannels, notifyIfIncoming]);

  syncRef.current = sync;

  useEffect(() => {
    connectChatSocket();

    function patchChatUser(userId: string, patch: { avatarUrl?: string; name?: string }) {
      const applyUser = (row?: ChatUser | null) => {
        if (!row) return row;
        if (row._id !== userId && row.id !== userId) return row;
        return {
          ...row,
          ...(patch.name ? { name: patch.name } : {}),
          ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl } : {}),
        };
      };
      setMessages((prev) =>
        prev.map((m) => (m.authorId?._id === userId ? { ...m, authorId: applyUser(m.authorId) || m.authorId } : m))
      );
      setThreadMessages((prev) =>
        prev.map((m) => (m.authorId?._id === userId ? { ...m, authorId: applyUser(m.authorId) || m.authorId } : m))
      );
      setMembers((prev) => prev.map((m) => applyUser(m) || m));
      setChannels((prev) =>
        prev.map((ch) => {
          const other = applyUser(ch.otherUser) || ch.otherUser;
          return {
            ...ch,
            otherUser: other,
            name: ch.type === 'dm' && other?.name ? other.name : ch.name,
          };
        })
      );
    }

    const applyMessage = (message?: ChatMessage) => {
      if (!message?._id) return;
      knownIdsRef.current.add(message._id);
      const activeId = channelIdRef.current;
      const activeThread = threadIdRef.current;
      const incomingChannel = String(message.channelId || '');
      if (sameId(incomingChannel, activeId)) {
        if (!message.parentId) {
          setMessages((prev) => mergeMessages(prev, [message]));
        }
        if (activeThread && (sameId(message._id, activeThread) || sameId(message.parentId, activeThread))) {
          setThreadMessages((prev) => mergeMessages(prev, [message]));
        }
      }
      setChannels((prev) =>
        prev.map((ch) =>
          sameId(ch._id, incomingChannel)
            ? {
                ...ch,
                lastMessageAt: message.createdAt || ch.lastMessageAt,
                lastPreview: message.body?.trim() || ch.lastPreview,
              }
            : ch
        )
      );
    };

    const onConnect = () => {
      if (channelIdRef.current) joinChatChannel(channelIdRef.current);
      syncRef.current().catch(() => undefined);
    };

    const offs = [
      onChatEvent('connect', onConnect),
      onChatEvent('message:new', (payload) => applyMessage(payloadMessage(payload))),
      onChatEvent('message:updated', (payload) => applyMessage(payloadMessage(payload))),
      onChatEvent('message:deleted', (payload) => applyMessage(payloadMessage(payload))),
      onChatEvent('reaction:updated', (payload) => applyMessage(payloadMessage(payload))),
      onChatEvent('channel:updated', (payload) => {
        const channelId = (payload as { channelId?: string } | undefined)?.channelId;
        if (channelId) joinChatChannel(channelId);
        loadChannels().catch(() => undefined);
      }),
      onChatEvent('presence:updated', (payload) => {
        const data = payload as { userId?: string; lastReadAt?: string } | undefined;
        if (!data?.userId) return;
        setMembers((prev) =>
          prev.map((m) =>
            m._id === data.userId || m.id === data.userId
              ? { ...m, lastReadAt: data.lastReadAt ?? m.lastReadAt, lastSeenAt: new Date().toISOString(), online: true }
              : m
          )
        );
      }),
      onChatEvent('feed:avatar', (payload) => {
        const data = payload as { userId?: string; avatarUrl?: string; name?: string };
        if (!data.userId) return;
        patchChatUser(data.userId, { avatarUrl: data.avatarUrl, name: data.name });
      }),
      onChatEvent('feed:profile', (payload) => {
        const data = payload as { _id?: string; avatarUrl?: string; name?: string };
        if (!data._id) return;
        patchChatUser(data._id, { avatarUrl: data.avatarUrl, name: data.name });
      }),
    ];
    if (connectChatSocket()?.connected) onConnect();

    return () => {
      for (const off of offs) off();
    };
  }, [loadChannels]);

  useEffect(() => {
    if (channelId) joinChatChannel(channelId);
  }, [channelId]);

  useEffect(() => {
    for (const ch of channels) joinChatChannel(ch._id);
  }, [channels]);

  useEffect(() => {
    const id = window.setInterval(() => {
      sync().catch(() => undefined);
    }, 2000);
    function onVis() {
      sync().catch(() => undefined);
    }
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [sync]);

  function toggleCollapsed() {
    setCollapsed((v) => {
      const next = !v;
      localStorage.setItem('dropv-chat-sidebar', next ? '1' : '0');
      return next;
    });
  }

  async function patchChannel(id: string, body: { pinned?: boolean; archived?: boolean; name?: string }) {
    await api(`/chat/channels/${id}`, { method: 'PATCH', json: body });
    await loadChannels();
  }

  async function selectChannel(ch: ChatChannel) {
    if (ch.archived) {
      try {
        await patchChannel(ch._id, { archived: false });
      } catch {
        /* still open */
      }
    }
    if (!ch.joined && ch.type === 'public') {
      try {
        await api(`/chat/channels/${ch._id}/join`, { method: 'POST' });
      } catch (err: any) {
        toast.error(err.message || 'Could not join');
        return;
      }
    }
    navigate(`/chat/${ch._id}`);
    setSearchOpen(false);
  }

  async function sendTo(channel: string, parentId: string | null, payload: {
    body: string;
    attachmentIds: string[];
    entities: ChatEntity[];
    mentions: string[];
  }) {
    const res = await api<{ data: ChatMessage }>(`/chat/channels/${channel}/messages`, {
      method: 'POST',
      json: { ...payload, parentId },
    });
    if (parentId) {
      setThreadMessages((prev) => mergeMessages(prev, [res.data]));
      setMessages((prev) =>
        prev.map((m) => (m._id === parentId ? { ...m, replyCount: (m.replyCount || 0) + 1 } : m))
      );
    } else {
      setMessages((prev) => mergeMessages(prev, [res.data]));
    }
    await loadChannels();
  }

  async function onReact(messageId: string, emoji: string) {
    const res = await api<{ data: ChatMessage }>(`/chat/messages/${messageId}/reactions`, {
      method: 'POST',
      json: { emoji },
    });
    setMessages((prev) => mergeMessages(prev, [res.data]));
    setThreadMessages((prev) => mergeMessages(prev, [res.data]));
  }

  async function onEdit(message: ChatMessage, body: string) {
    const res = await api<{ data: ChatMessage }>(`/chat/messages/${message._id}`, {
      method: 'PATCH',
      json: { body },
    });
    setMessages((prev) => mergeMessages(prev, [res.data]));
    setThreadMessages((prev) => mergeMessages(prev, [res.data]));
  }

  async function onDelete(message: ChatMessage) {
    if (!window.confirm('Delete this message?')) return;
    const res = await api<{ data: ChatMessage }>(`/chat/messages/${message._id}`, { method: 'DELETE' });
    setMessages((prev) => mergeMessages(prev, [res.data]));
    setThreadMessages((prev) => mergeMessages(prev, [res.data]));
  }

  function openThread(message: ChatMessage) {
    const next = new URLSearchParams(searchParams);
    next.set('thread', message._id);
    setSearchParams(next);
  }

  function closeThread() {
    const next = new URLSearchParams(searchParams);
    next.delete('thread');
    setSearchParams(next);
  }

  function openEntity(entity: ChatEntity) {
    if (entity.kind === 'user') {
      api<{ data: ChatChannel }>('/chat/dms', { method: 'POST', json: { userId: entity.id } })
        .then((res) => {
          if (res.data?._id) navigate(`/chat/${res.data._id}`);
        })
        .catch((err) => toast.error(err.message || 'Could not open DM'));
      return;
    }
    if (entity.kind === 'customer' || (entity.kind === 'serial' && !entity.href)) {
      setPeek(entity);
      return;
    }
    if (entity.href) {
      if (openOpsLink(entity.href)) return;
      navigate(entity.href);
    }
  }

  async function loadOlder() {
    if (!channelId || !messages[0]) return;
    const res = await api<{ data: ChatMessage[] }>(
      `/chat/channels/${channelId}/messages?limit=50&before=${encodeURIComponent(messages[0].createdAt)}`
    );
    const older = res.data || [];
    setHasOlder(older.length >= 50);
    setMessages((prev) => mergeMessages(older, prev));
  }

  async function jumpTo(message: ChatMessage) {
    setSearchOpen(false);
    if (sameId(message.channelId, channelId) && messages.some((m) => m._id === message._id)) {
      setSearchParams({ msg: message._id });
      return;
    }
    navigate(`/chat/${message.channelId}?msg=${message._id}`);
    if (sameId(message.channelId, channelId)) {
      loadHistory(message.channelId, message._id).catch(() => undefined);
    }
  }

  async function leave() {
    if (!channelId || !active) return;
    if (!window.confirm('Leave this conversation?')) return;
    try {
      await api(`/chat/channels/${channelId}/leave`, { method: 'POST' });
      const list = await loadChannels();
      navigate(list[0] ? `/chat/${list[0]._id}` : '/chat');
    } catch (err: any) {
      toast.error(err.message || 'Could not leave');
    }
  }

  const onlineCount = members.filter((m) => m.online || isOnline(m.lastSeenAt)).length;
  const channelLabel = active ? (active.type === 'dm' ? active.name : `# ${active.name}`) : '';

  function callPeer() {
    return active?.otherUser
      ? { id: active.otherUser._id, name: active.otherUser.name || active.name, avatarUrl: active.otherUser.avatarUrl }
      : { id: members.find((member) => (member._id || member.id) !== meId)?._id || '', name: active?.name || 'Chat' };
  }
  const canCall = active?.type === 'dm' || members.some((member) => (member._id || member.id) !== meId);

  return (
    <div className={`sk-page${threadRoot ? ' with-thread' : ''}${!channelId ? ' list-only' : ''}${sidebarCollapsed ? ' is-collapsed' : ''}`}>
      <ChannelSidebar
        channels={channels}
        activeId={channelId}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={toggleCollapsed}
        onSelect={selectChannel}
        onNewDm={() => setModal('dm')}
        onNewChannel={() => setModal('channel')}
        onSearchMessages={() => setSearchOpen((v) => !v)}
        onPin={(ch, pinned) => patchChannel(ch._id, { pinned }).catch((err) => toast.error(err.message))}
        onRename={(ch, name) => patchChannel(ch._id, { name }).catch((err) => toast.error(err.message))}
        onArchive={(ch, archived) =>
          patchChannel(ch._id, { archived }).catch((err) => toast.error(err.message))
        }
        onDelete={async (ch) => {
          const label = ch.type === 'dm' ? 'Remove this conversation from your list?' : 'Leave this channel?';
          if (!window.confirm(label)) return;
          try {
            await api(`/chat/channels/${ch._id}`, { method: 'DELETE' });
            const list = await loadChannels();
            if (channelId === ch._id) navigate(list.find((c) => !c.archived)?._id ? `/chat/${list.find((c) => !c.archived)!._id}` : '/chat');
          } catch (err: any) {
            toast.error(err.message || 'Could not remove');
          }
        }}
      />
      <section
        className="sk-main"
        onMouseDown={(e) => {
          const target = e.target as HTMLElement;
          if (e.detail > 1) return;
          if (
            target.closest(
              'textarea, input, button, a, label, .chat-emoji-picker, .sk-emoji-pop, .sk-menu, .sk-msg, .chat-md, .chat-code, .chat-search'
            )
          ) {
            return;
          }
          if (window.getSelection()?.toString()) return;
          requestAnimationFrame(() => composerRef.current?.focus());
        }}
      >
        {searchOpen && (
          <ChatSearch channelId={channelId} onJump={jumpTo} onClose={() => setSearchOpen(false)} />
        )}
        {!channelId && (
          <div className="sk-empty-main">
            <h1>dropV Chat</h1>
            <p>Pick a conversation or start a new one.</p>
          </div>
        )}
        {channelId && (
          <>
            <header className="sk-head">
              <button type="button" className="sk-icon-btn sk-back" aria-label="Back to conversations" onClick={() => navigate('/chat')}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="m15 5-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <div className="sk-head-title">
                {active?.type === 'dm' && active.otherUser ? (
                  <>
                    <PersonLink
                      className="sk-head-face"
                      id={active.otherUser._id}
                      name={active.otherUser.name || active.name}
                      src={active.otherUser.avatarUrl}
                      size={24}
                    />
                    <PersonLink
                      className="sk-head-name"
                      id={active.otherUser._id}
                      name={active.name || active.otherUser.name}
                      src={active.otherUser.avatarUrl}
                      face={false}
                      showName
                    />
                    <span className="sk-head-status">
                      <PresenceDot online={active.otherUser.online ?? isOnline(active.otherUser.lastSeenAt)} />
                      {active.otherUser.online || isOnline(active.otherUser.lastSeenAt) ? 'Active' : 'Away'}
                    </span>
                  </>
                ) : (
                  <>
                    <strong className="sk-head-name">
                      <span className="sk-head-hash">{active?.type === 'group' ? '🔒' : '#'}</span>
                      {active?.name || 'Chat'}
                    </strong>
                    {active?.topic && <span className="sk-head-topic">{active.topic}</span>}
                  </>
                )}
              </div>
              <div className="sk-head-actions">
                {active?.type !== 'dm' && (
                  <button
                    type="button"
                    className="sk-members"
                    title={`${members.length} members · ${onlineCount} online`}
                    onClick={() => (active?.type === 'group' ? setInviteOpen(true) : undefined)}
                  >
                    <span className="sk-members-faces">
                      {members.slice(0, 3).map((m) => (
                        <UserFace key={m._id || m.id} name={m.name} src={m.avatarUrl} size={20} />
                      ))}
                    </span>
                    {members.length}
                  </button>
                )}
                {canCall && (
                  <>
                    <button
                      type="button"
                      className="sk-icon-btn"
                      title="Start audio call"
                      aria-label="Start audio call"
                      disabled={Boolean(call)}
                      onClick={() => channelId && void startCall({ channelId, kind: 'audio', peer: callPeer() })}
                    >
                      <CallAudioIcon />
                    </button>
                    <button
                      type="button"
                      className="sk-icon-btn"
                      title="Start video call"
                      aria-label="Start video call"
                      disabled={Boolean(call)}
                      onClick={() => channelId && void startCall({ channelId, kind: 'video', peer: callPeer() })}
                    >
                      <CallVideoIcon />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className={`sk-icon-btn${searchOpen ? ' is-on' : ''}`}
                  title="Search messages"
                  aria-label="Search messages"
                  onClick={() => setSearchOpen((v) => !v)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M16 16.5 20 20.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </button>
                {(active?.type === 'group' || active?.type === 'public') && (
                  <div className="sk-more-wrap" ref={moreRef}>
                    <button
                      type="button"
                      className="sk-icon-btn"
                      title="More actions"
                      aria-label="More actions"
                      aria-expanded={moreOpen}
                      onClick={() => setMoreOpen((v) => !v)}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="12" cy="5" r="1.7" fill="currentColor" />
                        <circle cx="12" cy="12" r="1.7" fill="currentColor" />
                        <circle cx="12" cy="19" r="1.7" fill="currentColor" />
                      </svg>
                    </button>
                    {moreOpen && (
                      <div className="sk-menu sk-more-menu" role="menu">
                        {active?.type === 'group' && (
                          <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); setInviteOpen(true); }}>
                            Add people
                          </button>
                        )}
                        <button type="button" role="menuitem" className="is-danger" onClick={() => { setMoreOpen(false); leave(); }}>
                          Leave channel
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </header>
            <nav className="sk-tabs" aria-label="Conversation tabs">
              <span className="sk-tab is-active">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 5 12.5v-7Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                </svg>
                Messages
              </span>
            </nav>
            {loading && <p className="sk-loading">Loading…</p>}
            <MessageList
              messages={messages}
              meId={meId}
              members={members}
              highlightId={highlightId}
              onReact={onReact}
              onEdit={onEdit}
              onDelete={onDelete}
              onThread={openThread}
              onOpenEntity={openEntity}
              onPreviewImage={(url, name) => setLightbox({ url, name })}
              onLoadOlder={loadOlder}
              hasOlder={hasOlder}
              onDropFiles={(files) => composerRef.current?.addFiles(files)}
            />
            <Composer
              ref={composerRef}
              channelId={channelId}
              members={members}
              placeholder={active?.name ? `Message ${active.name}` : 'Message…'}
              onSend={(payload) => sendTo(channelId, null, payload)}
            />
          </>
        )}
      </section>
      {threadRoot && channelId && (
        <ThreadPanel
          root={threadRoot}
          messages={threadMessages}
          meId={meId}
          members={members}
          onClose={closeThread}
          onReact={onReact}
          onEdit={onEdit}
          onDelete={onDelete}
          onOpenEntity={openEntity}
          channelLabel={channelLabel}
          onPreviewImage={(url, name) => setLightbox({ url, name })}
          onSend={(payload) => sendTo(channelId, threadRoot._id, payload)}
        />
      )}
      <CreateChannelModal
        open={modal !== null}
        mode={modal === 'dm' ? 'dm' : 'channel'}
        onClose={() => setModal(null)}
        onCreateChannel={async (payload) => {
          const res = await api<{ data: ChatChannel }>('/chat/channels', { method: 'POST', json: payload });
          await loadChannels();
          if (res.data?._id) navigate(`/chat/${res.data._id}`);
        }}
        onCreateDm={async (userId) => {
          const res = await api<{ data: ChatChannel }>('/chat/dms', { method: 'POST', json: { userId } });
          await loadChannels();
          if (res.data?._id) navigate(`/chat/${res.data._id}`);
        }}
      />
      <CreateChannelModal
        open={inviteOpen}
        mode="invite"
        onClose={() => setInviteOpen(false)}
        onCreateChannel={async () => undefined}
        onCreateDm={async (userId) => {
          if (!channelId) return;
          await api(`/chat/channels/${channelId}/members`, { method: 'POST', json: { userIds: [userId] } });
          await loadMembers(channelId);
          toast.success('Invited');
        }}
      />
      {peek && (
        <div className="chat-peek" role="dialog">
          <div className="chat-peek-card">
            <strong>{peek.label}</strong>
            {peek.subtitle && <p className="muted">{peek.subtitle}</p>}
            {peek.extra &&
              Object.entries(peek.extra).map(([k, v]) =>
                v ? (
                  <p key={k}>
                    <span className="muted">{k}: </span>
                    {String(v)}
                  </p>
                ) : null
              )}
            <button type="button" className="btn-compact" onClick={() => setPeek(null)}>
              Close
            </button>
          </div>
        </div>
      )}
      {lightbox && (
        <div className="chat-lightbox" onClick={() => setLightbox(null)} role="presentation">
          <img src={lightbox.url} alt={lightbox.name} />
        </div>
      )}
    </div>
  );
}
