import { Link } from 'react-router-dom';

export function ForbiddenPage({
  title = 'You don’t have access',
  message = 'Your role does not include permission to view this page.',
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="forbidden-page">
      <p className="forbidden-code">403</p>
      <h1>{title}</h1>
      <p className="muted">{message}</p>
      <Link to="/" className="button-link">
        Back to My Work
      </Link>
    </div>
  );
}
