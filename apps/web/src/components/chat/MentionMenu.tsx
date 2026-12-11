import { useEffect, useState } from 'react';
import type { ChatUser } from './types';
import { PresenceDot, isOnline } from './PresenceDot';

type Props = {
  items: ChatUser[];
  loading: boolean;
  onPick: (user: ChatUser) => void;
};

export function MentionMenu({ items, loading, onPick }: Props) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    setActive(0);
  }, [items]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive((i) => Math.min(items.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && items[active]) {
        e.preventDefault();
        onPick(items[active]);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [items, active, onPick]);

  return (
    <div className="chat-menu" role="listbox" aria-label="Mention teammate">
      <div className="chat-menu-head">Mention</div>
      {loading && <p className="muted chat-menu-empty">Searching…</p>}
      {!loading && !items.length && <p className="muted chat-menu-empty">No teammates</p>}
      {items.map((user, i) => (
        <button
          key={user._id}
          type="button"
          role="option"
          aria-selected={i === active}
          className={`chat-menu-item${i === active ? ' active' : ''}`}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(user);
          }}
        >
          <span className="chat-menu-user">
            <PresenceDot online={user.online ?? isOnline(user.lastSeenAt)} />
            <strong>{user.name}</strong>
          </span>
          <span className="muted">{user.email}</span>
        </button>
      ))}
    </div>
  );
}
