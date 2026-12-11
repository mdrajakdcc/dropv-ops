import { Link } from 'react-router-dom';
import { UserFace } from './UserFace';

type Props = {
  id?: string;
  name: string;
  src?: string | null;
  size?: number;
  showName?: boolean;
  face?: boolean;
  className?: string;
};

export function PersonLink({
  id,
  name,
  src,
  size = 40,
  showName = false,
  face = true,
  className = '',
}: Props) {
  const inner = (
    <>
      {face && <UserFace name={name} src={src} size={size} />}
      {showName && <span className="person-link-name">{name}</span>}
    </>
  );
  if (!id) {
    return <span className={`person-link is-static ${className}`.trim()}>{inner}</span>;
  }
  return (
    <Link
      to={`/profile/${id}`}
      className={`person-link ${className}`.trim()}
      title={name}
      onClick={(e) => e.stopPropagation()}
    >
      {inner}
    </Link>
  );
}
