import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Nameplate from './components/Nameplate.jsx';
import Login from './pages/Login.jsx';
import Landing from './pages/Landing.jsx';
import DealerDashboard from './pages/DealerDashboard.jsx';
import DealerFinancials from './pages/DealerFinancials.jsx';
import DealerForecast from './pages/DealerForecast.jsx';
import DealerQueue from './pages/DealerQueue.jsx';
import ClientDashboard from './pages/ClientDashboard.jsx';
import ClientFinancials from './pages/ClientFinancials.jsx';
import Overview from './pages/Overview.jsx';
import { getToken, getRole } from './api.js';

function ProtectedRoute({ children, role }) {
  const token = getToken();
  const userRole = getRole();
  if (!token) return <Navigate to="/login" replace />;
  if (role && userRole !== role) return <Navigate to="/" replace />;
  return children;
}

function Layout({ children }) {
  return (
    <>
      <Nameplate />
      {children}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={
          <ProtectedRoute>
            <Layout><Landing /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/dealer" element={
          <ProtectedRoute>
            <Layout><DealerDashboard /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/dealer/financials" element={
          <ProtectedRoute>
            <Layout><DealerFinancials /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/dealer/forecast" element={
          <ProtectedRoute>
            <Layout><DealerForecast /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/dealer/queue" element={
          <ProtectedRoute>
            <Layout><DealerQueue /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/client" element={
          <ProtectedRoute>
            <Layout><ClientDashboard /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/client/financials" element={
          <ProtectedRoute>
            <Layout><ClientFinancials /></Layout>
          </ProtectedRoute>
        } />
        <Route path="/overview" element={
          <ProtectedRoute>
            <Layout><Overview /></Layout>
          </ProtectedRoute>
        } />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
