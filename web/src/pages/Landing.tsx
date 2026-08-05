import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';

/** Auth-based redirect entry point. */
export default function Landing() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'dealer' ? '/dealer' : '/client'} replace />;
}
