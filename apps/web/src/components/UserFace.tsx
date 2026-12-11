export function initialsFromName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '#';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function avatarTone(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) % 360;
  return `hsl(${hash} 58% 42%)`;
}

type Props = {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
};

export function UserFace({ name, src, size = 40, className = '' }: Props) {
  if (src) {
    return (
      <img
        className={`user-face ${className}`.trim()}
        src={src}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className={`user-face is-fallback ${className}`.trim()}
      style={{ width: size, height: size, background: avatarTone(name || '?') }}
      aria-hidden="true"
    >
      {initialsFromName(name || '?')}
    </span>
  );
}
