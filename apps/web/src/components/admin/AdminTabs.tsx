type Tab = { id: string; label: string; count?: number; alert?: boolean };

type Props = {
  tabs: Tab[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
};

export function AdminTabs({ tabs, value, onChange, ariaLabel = 'Sections' }: Props) {
  return (
    <div className="adm-tabs" role="tablist" aria-label={ariaLabel}>
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={active ? 'adm-tab active' : 'adm-tab'}
            onClick={() => onChange(t.id)}
          >
            <span>{t.label}</span>
            {typeof t.count === 'number' && <span className="adm-tab-count">{t.count}</span>}
            {t.alert && <span className="adm-tab-alert" aria-label="Has outstanding work" />}
          </button>
        );
      })}
    </div>
  );
}
