import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import { DirectionProvider } from '@radix-ui/react-direction';
import { useTranslation } from 'react-i18next';
import './index.css';
import { Layout } from './components/Layout';
import { TooltipProvider } from './components/ui/overlay';
import { useStore } from './lib/store';
import { useConnection, consumePairingLink, shouldAutoConnectBridge } from './lib/connection';
import i18n from 'i18next';
import { useAppearance } from './lib/theme';
import { initI18n } from './i18n';
const GetStartedPage = React.lazy(() => import('./pages/GetStarted'));
const SourcesPage = React.lazy(() => import('./pages/Sources'));
const SessionsPage = React.lazy(() => import('./pages/Sessions'));
const SessionDetailPage = React.lazy(() => import('./pages/SessionDetail'));
const ComparePage = React.lazy(() => import('./pages/Compare'));
const DashboardPage = React.lazy(() => import('./pages/Dashboard'));
const LivePage = React.lazy(() => import('./pages/Live'));
const LabPage = React.lazy(() => import('./pages/Lab'));
const JobsPage = React.lazy(() => import('./pages/Jobs'));
const ImportPage = React.lazy(() => import('./pages/Import'));
const MethodologyPage = React.lazy(() => import('./pages/Methodology'));
const SettingsPage = React.lazy(() => import('./pages/Settings'));

function Home() {
  const has = useStore((s) => Object.keys(s.sessions).length > 0);
  return has ? <Navigate to="/sessions" replace /> : <GetStartedPage />;
}

/** Radix primitives default to dir="ltr"; follow the UI language instead. */
function Direction({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  const dir = i18n.dir(i18n.language) === 'rtl' ? 'rtl' : 'ltr';
  return <DirectionProvider dir={dir}>{children}</DirectionProvider>;
}

function ThemedToaster() {
  const dark = useAppearance((s) => s.dark);
  return <Toaster theme={dark ? 'dark' : 'light'} position="bottom-right" closeButton toastOptions={{ className: 'rounded-ui! border-border! shadow-ui-lg!' }} />;
}

function ThemeFavicon() {
  const dark = useAppearance((s) => s.dark);
  React.useEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>('#app-favicon');
    if (icon) icon.href = new URL(dark ? './favicon-dark.svg' : './favicon-light.svg', document.baseURI).href;
  }, [dark]);
  return null;
}

function App() {
  const ready = useStore((s) => s.ready);
  const initStarted = React.useRef(false);
  React.useEffect(() => {
    if (initStarted.current) return;
    initStarted.current = true;
    void useStore
      .getState()
      .init()
      .then(async () => {
        // One-click pairing link printed/opened by the bridge, or a token from earlier in this tab.
        const pair = consumePairingLink();
        const conn = useConnection.getState();
        if (pair) {
          conn.setEngine('bridge');
          const ok = await conn.connect(pair.url, pair.token);
          if (ok) toast.success(i18n.t('connect.paired'), { description: useConnection.getState().cwd });
          else toast.error(i18n.t('connect.pairFailed'), { description: useConnection.getState().error });
        } else if (conn.token && shouldAutoConnectBridge()) void conn.connect(undefined, undefined, { silent: true });
      });
  }, []);
  if (!ready) return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">…</div>;
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="sources" element={<SourcesPage />} />
          <Route path="sessions" element={<SessionsPage />} />
          <Route path="sessions/:id" element={<SessionDetailPage />} />
          <Route path="compare" element={<ComparePage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="live" element={<LivePage />} />
          <Route path="lab" element={<LabPage />} />
          <Route path="jobs" element={<JobsPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="methodology" element={<MethodologyPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

void initI18n().then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <Direction>
        <TooltipProvider>
          <App />
          <ThemeFavicon />
          <ThemedToaster />
        </TooltipProvider>
      </Direction>
    </React.StrictMode>,
  );
});
