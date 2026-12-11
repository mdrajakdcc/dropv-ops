import { FormEvent, useState } from 'react';
import { api } from '../../api';
import type { ChatMessage } from './types';

type Props = {
  channelId?: string;
  onJump: (message: ChatMessage) => void;
  onClose: () => void;
};

export function ChatSearch({ channelId, onJump, onClose }: Props) {
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'channel' | 'global'>(channelId ? 'channel' : 'global');
  const [items, setItems] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function run(e?: FormEvent) {
    e?.preventDefault();
    if (!q.trim()) return;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ q: q.trim() });
      if (scope === 'channel' && channelId) params.set('channelId', channelId);
      const res = await api<{ data: ChatMessage[] }>(`/chat/search?${params}`);
      setItems(res.data || []);
    } catch (err: any) {
      setError(err.message || 'Search failed');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="chat-search">
      <form className="chat-search-form" onSubmit={run}>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={scope === 'channel' ? 'Search this conversation' : 'Search all chats'}
        />
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value as 'channel' | 'global')}
          aria-label="Search scope"
        >
          {channelId && <option value="channel">This chat</option>}
          <option value="global">All chats</option>
        </select>
        <button type="submit" className="btn-compact" disabled={loading}>
          Search
        </button>
        <button type="button" className="secondary btn-compact" onClick={onClose}>
          Close
        </button>
      </form>
      {error && <p className="muted">{error}</p>}
      <div className="chat-search-results">
        {loading && <p className="muted">Searching…</p>}
        {!loading && !items.length && q && <p className="muted">No messages found</p>}
        {items.map((m) => (
          <button key={m._id} type="button" className="chat-search-item" onClick={() => onJump(m)}>
            <strong>{m.channelName || 'Chat'}</strong>
            <span>{m.authorId.name}</span>
            <span className="muted">{m.snippet || m.body}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
