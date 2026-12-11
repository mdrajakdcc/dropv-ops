const PALETTE = ['#c2410c', '#3d7a96', '#6b8f71', '#b07d4f', '#8b6b9e', '#4a6fa5'];

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function avatarColor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

type AvatarProps = {
  name: string;
  size?: 'sm' | 'md';
};

export function Avatar({ name, size = 'md' }: AvatarProps) {
  const color = avatarColor(name || '?');
  return (
    <span
      className={`adm-avatar adm-avatar-${size}`}
      style={{ background: color }}
      aria-hidden
    >
      {initials(name || '?') || '?'}
    </span>
  );
}
