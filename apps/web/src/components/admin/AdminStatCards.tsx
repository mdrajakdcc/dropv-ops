type Stat = {
  label: string;
  value: string | number;
  hint?: string;
};

export function AdminStatCards({ stats }: { stats: Stat[] }) {
  const cols = Math.min(Math.max(stats.length, 1), 4);
  return (
    <div className={`adm-stats adm-stats-${cols}`}>
      {stats.map((s) => (
        <article key={s.label} className="adm-stat">
          <p className="adm-stat-label">{s.label}</p>
          <p className="adm-stat-value">{s.value}</p>
          {s.hint && <p className="adm-stat-hint">{s.hint}</p>}
        </article>
      ))}
    </div>
  );
}
