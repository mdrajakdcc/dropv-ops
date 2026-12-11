export function PresenceDot({ online, title }: { online?: boolean; title?: string }) {
  return (
    <span
      className={`chat-presence${online ? ' on' : ''}`}
      title={title || (online ? 'Online' : 'Offline')}
      aria-label={online ? 'Online' : 'Offline'}
    />
  );
}

export function isOnline(lastSeenAt?: string | null) {
  if (!lastSeenAt) return false;
  const t = new Date(lastSeenAt).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t < 45_000;
}
