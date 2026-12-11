import { Navigate, useParams } from 'react-router-dom';
import { FeedsPage } from './FeedsPage';

export function ProfilePage() {
  const { id } = useParams();
  if (!id) return <Navigate to="/feeds" replace />;
  return <FeedsPage profileUserId={id} />;
}
