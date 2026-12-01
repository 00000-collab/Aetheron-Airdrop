import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext';
import { WalletProvider } from './context/WalletContext';
import ErrorBoundary from './components/ErrorBoundary';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Transfer from './pages/Transfer';
import Approve from './pages/Approve';
import TransferFrom from './pages/TransferFrom';
import Burn from './pages/Burn';
import OwnerPanel from './pages/OwnerPanel';
import Tap from './pages/Tap';
import NotFound from './pages/NotFound';

export default function App() {
  return (
    <ToastProvider>
      <WalletProvider>
        <Router>
          <Layout>
            <ErrorBoundary>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/transfer" element={<Transfer />} />
                <Route path="/approve" element={<Approve />} />
                <Route path="/transfer-from" element={<TransferFrom />} />
                <Route path="/burn" element={<Burn />} />
                <Route path="/owner" element={<OwnerPanel />} />
                <Route path="/tap" element={<Tap />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </ErrorBoundary>
          </Layout>
        </Router>
      </WalletProvider>
    </ToastProvider>
  );
}
