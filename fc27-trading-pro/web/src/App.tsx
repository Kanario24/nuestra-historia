import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { RealtimeProvider } from './lib/realtime';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { Login } from './pages/Login';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const ConnectEA = lazy(() => import('./pages/ConnectEA'));
const Market = lazy(() => import('./pages/Market'));
const PlayerDetail = lazy(() => import('./pages/PlayerDetail'));
const Engine = lazy(() => import('./pages/Engine'));
const Purchases = lazy(() => import('./pages/Purchases'));
const Sessions = lazy(() => import('./pages/Sessions'));
const Safety = lazy(() => import('./pages/Safety'));
const Portfolio = lazy(() => import('./pages/Portfolio'));
const HistoryPage = lazy(() => import('./pages/History'));
const Notifications = lazy(() => import('./pages/Notifications'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const Admin = lazy(() => import('./pages/admin/Admin'));

function Protected({ children, admin }: { children: ReactNode; admin?: boolean }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (admin && user.role !== 'ADMIN') return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="grid min-h-screen place-items-center"><Spinner label="Iniciando FC27 Trading Pro…" /></div>;
  return (
    <RealtimeProvider enabled={!!user}>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
          <Route path="/admin/*" element={<Protected admin><Admin /></Protected>} />
          <Route element={<Protected><Layout /></Protected>}>
            <Route index element={<Dashboard />} />
            <Route path="connect" element={<ConnectEA />} />
            <Route path="market" element={<Market />} />
            <Route path="market/:id" element={<PlayerDetail />} />
            <Route path="engine" element={<Engine />} />
            <Route path="purchases" element={<Purchases />} />
            <Route path="sessions" element={<Sessions />} />
            <Route path="safety" element={<Safety />} />
            <Route path="portfolio" element={<Portfolio />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </RealtimeProvider>
  );
}
