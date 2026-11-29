import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'sonner';
import './index.css';
import { Layout } from './components/Layout';
import { TooltipProvider } from './components/ui/overlay';
import { useStore } from './lib/store';
const SourcesPage = React.lazy(() => import('./pages/Sources'));
const SessionsPage = React.lazy(() => import('./pages/Sessions'));
const SessionDetailPage = React.lazy(() => import('./pages/SessionDetail'));
const ComparePage = React.lazy(() => import('./pages/Compare'));
const DashboardPage = React.lazy(() => import('./pages/Dashboard'));
const LabPage = React.lazy(() => import('./pages/Lab'));
const ImportPage = React.lazy(() => import('./pages/Import'));
const MethodologyPage = React.lazy(() => import('./pages/Methodology'));
const SettingsPage = React.lazy(() => import('./pages/Settings'));

function App() {
  const ready = useStore((s) => s.ready);
  React.useEffect(() => {
    void useStore.getState().init();
  }, []);
  if (!ready) return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<SourcesPage />} />
          <Route path="sessions" element={<SessionsPage />} />
          <Route path="sessions/:id" element={<SessionDetailPage />} />
          <Route path="compare" element={<ComparePage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="lab" element={<LabPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="methodology" element={<MethodologyPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <TooltipProvider>
      <App />
      <Toaster richColors position="bottom-right" closeButton />
    </TooltipProvider>
  </React.StrictMode>,
);
