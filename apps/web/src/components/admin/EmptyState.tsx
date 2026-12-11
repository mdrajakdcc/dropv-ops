export function SkeletonRows({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="adm-skeleton-table" aria-hidden>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="adm-skeleton-row">
          {Array.from({ length: cols }).map((__, c) => (
            <span key={c} className="adm-skeleton-bar" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <div className="adm-empty">
      <strong>{title}</strong>
      {body && <p>{body}</p>}
    </div>
  );
}
