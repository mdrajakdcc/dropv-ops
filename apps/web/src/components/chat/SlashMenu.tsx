import { useEffect, useState } from 'react';
import type { ChatEntity } from './types';

type Props = {
  items: ChatEntity[];
  loading: boolean;
  command: string;
  onPick: (item: ChatEntity) => void;
};

export function SlashMenu({ items, loading, command, onPick }: Props) {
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
    <div className="chat-menu" role="listbox" aria-label={`${command} picker`}>
      <div className="chat-menu-head">/{command}</div>
      {loading && <p className="muted chat-menu-empty">Searching…</p>}
      {!loading && !items.length && <p className="muted chat-menu-empty">No matches</p>}
      {items.map((item, i) => (
        <button
          key={`${item.kind}-${item.id}`}
          type="button"
          role="option"
          aria-selected={i === active}
          className={`chat-menu-item${i === active ? ' active' : ''}`}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(item);
          }}
        >
          <strong>{item.label}</strong>
          {item.subtitle && <span className="muted">{item.subtitle}</span>}
        </button>
      ))}
    </div>
  );
}
