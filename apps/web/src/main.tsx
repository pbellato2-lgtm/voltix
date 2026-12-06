import { lazy, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { ProfileProvider } from './state/profile';
import { ThemeProvider } from './state/theme';
import { ToastProvider } from './state/toast';
import { AppShell } from './components/AppShell';
import { DashboardPage } from './pages/Dashboard';
import { CatalogPage } from './pages/Catalog';
import { GuidesPage } from './pages/Guides';
import { SettingsPage } from './pages/Settings';
import { OnboardingPage } from './pages/Onboarding';
import { Logo } from './components/Logo';
import './styles/global.css';

const LabPage = lazy(() => import('./pages/Lab').then((m) => ({ default: m.LabPage })));
const UsbLabPage = lazy(() => import('./pages/UsbLab').then((m) => ({ default: m.UsbLabPage })));

function Splash({ message = 'Abrindo a bancada…' }: { message?: string }) {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--paper)' }}>
      <div style={{ display: 'grid', justifyItems: 'center', gap: 16 }}>
        <Logo />
        <div className="mono small muted">{message}</div>
      </div>
    </div>
  );
}

function NotFound() {
  const navigate = useNavigate();
  useEffect(() => {
    document.title = 'Página não encontrada — VOLTIX';
  }, []);
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div style={{ textAlign: 'center' }}>
        <div className="eyebrow">404</div>
        <h1 style={{ marginTop: 8 }}>Essa trilha não fecha circuito.</h1>
        <p className="muted" style={{ marginTop: 6, marginBottom: 18 }}>
          A rota pedida não existe ou foi movida.
        </p>
        <button className="btn btn-primary" onClick={() => navigate('/')}>
          Voltar para a bancada
        </button>
      </div>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="/register" element={<Navigate to="/" replace />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route
        path="/lab/:id"
        element={
          <Suspense fallback={<Splash message="Carregando laboratório 3D…" />}>
            <LabPage />
          </Suspense>
        }
      />
      <Route
        path="/p/:id"
        element={
          <Suspense fallback={<Splash message="Abrindo a visualização pública…" />}>
            <LabPage />
          </Suspense>
        }
      />
      <Route element={<AppShell />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/catalog" element={<CatalogPage />} />
        <Route
          path="/usb"
          element={
            <Suspense fallback={<Splash message="Carregando laboratório USB…" />}>
              <UsbLabPage />
            </Suspense>
          }
        />
        <Route path="/guides" element={<GuidesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <ThemeProvider>
      <ToastProvider>
        <ProfileProvider>
          <App />
        </ProfileProvider>
      </ToastProvider>
    </ThemeProvider>
  </BrowserRouter>,
);
