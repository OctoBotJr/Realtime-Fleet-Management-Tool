import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Nameplate from './components/Nameplate.jsx';
import Landing from './pages/Landing.jsx';
import DealerDashboard from './pages/DealerDashboard.jsx';
import DealerFinancials from './pages/DealerFinancials.jsx';
import ClientDashboard from './pages/ClientDashboard.jsx';
import ClientFinancials from './pages/ClientFinancials.jsx';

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
        <Route path="/" element={<Landing />} />
        <Route path="/dealer" element={<Layout><DealerDashboard /></Layout>} />
        <Route path="/dealer/financials" element={<Layout><DealerFinancials /></Layout>} />
        <Route path="/client" element={<Layout><ClientDashboard /></Layout>} />
        <Route path="/client/financials" element={<Layout><ClientFinancials /></Layout>} />
        {/* fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
