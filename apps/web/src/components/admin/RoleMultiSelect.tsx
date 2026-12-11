import { useEffect, useId, useMemo, useRef, useState } from 'react';

export type RoleOption = { id: string; name: string; key?: string };

type Props = {
  options: RoleOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
  emptyMessage?: string;
};

export function RoleMultiSelect({
  options,
  value,
  onChange,
  placeholder = 'Search roles…',
  emptyMessage = 'No roles found',
}: Props) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(
    () => options.filter((o) => value.includes(o.id)),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.key && o.key.toLowerCase().includes(q))
    );
  }, [options, query]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  function remove(id: string) {
    onChange(value.filter((v) => v !== id));
  }

  return (
    <div className="adm-multiselect" ref={rootRef}>
      <div
        className="adm-multiselect-control"
        onClick={() => setOpen(true)}
      >
        <div className="adm-multiselect-chips">
          {selected.map((s) => (
            <span key={s.id} className="adm-chip">
              {s.name}
              <button
                type="button"
                aria-label={`Remove ${s.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  remove(s.id);
                }}
              >
                ×
              </button>
            </span>
          ))}
          <input
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            role="combobox"
            placeholder={selected.length ? '' : placeholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
          />
        </div>
      </div>
      {open && (
        <ul id={listId} className="adm-multiselect-list" role="listbox" aria-multiselectable>
          {filtered.length === 0 && <li className="adm-empty-inline">{emptyMessage}</li>}
          {filtered.map((opt) => {
            const checked = value.includes(opt.id);
            return (
              <li key={opt.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={checked}
                  className={checked ? 'active' : ''}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggle(opt.id)}
                >
                  <span className={`adm-check ${checked ? 'on' : ''}`} aria-hidden />
                  <span>
                    {opt.name}
                    {opt.key && <em>{opt.key}</em>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
