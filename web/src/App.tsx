import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/hooks/useAuth';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import Login from '@/pages/Login';
import Landing from '@/pages/Landing';
import DealerDashboard from '@/pages/DealerDashboard';
import ClientDashboard from '@/pages/ClientDashboard';
import Financials from '@/pages/Financials';
import Forecast from '@/pages/Forecast';
import Queue from '@/pages/Queue';

/** Gate the whole shell on auth; individual routes add role checks. */
function ShellGuard() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <AppShell />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Landing />} />

      <Route element={<ShellGuard />}>
        <Route
          path="/dealer"
          element={
            <ProtectedRoute role="dealer">
              <DealerDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/client"
          element={
            <ProtectedRoute role="client">
              <ClientDashboard />
            </ProtectedRoute>
          }
        />
        <Route path="/financials" element={<Financials />} />
        <Route
          path="/forecast"
          element={
            <ProtectedRoute role="dealer">
              <Forecast />
            </ProtectedRoute>
          }
        />
        <Route
          path="/queue"
          element={
            <ProtectedRoute role="dealer">
              <Queue />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
