import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { Role } from '@/lib/types';
import { useAuth } from '@/hooks/useAuth';

export function ProtectedRoute({ children, role }: { children: ReactNode; role?: Role }) {
  const { user } = useAuth();
  const loc = useLocation();

  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  // wrong-role users bounce to their own dashboard
  if (role && user.role !== role) {
    return <Navigate to={user.role === 'dealer' ? '/dealer' : '/client'} replace />;
  }
  return <>{children}</>;
}
