import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { AppLayout } from '../components/AppLayout';
import { LoadingState } from '../components/Feedback';
import { OfflineBanner } from '../components/OfflineBanner';
import { PageHeading } from '../components/PageHeading';
import { LandingPage } from '../features/landing/LandingPage';
import { RequireAuth } from '../features/session/RequireAuth';

// Las pantallas privadas se cargan por ruta: la landing no descarga formularios ni validación.
const screens = {
  dashboard: () => import('../features/dashboard/DashboardPage'),
  addWord: () => import('../features/dashboard/AddWordPage'),
  more: () => import('../features/more/MorePage'),
  library: () => import('../features/library/LibraryPage'),
  wordDetail: () => import('../features/library/WordDetailPage'),
  practice: () => import('../features/practice/PracticePage'),
  progress: () => import('../features/progress/ProgressPage'),
  settings: () => import('../features/settings/SettingsPage'),
};
const DashboardPage = lazy(() => screens.dashboard().then((m) => ({ default: m.DashboardPage })));
const AddWordPage = lazy(() => screens.addWord().then((m) => ({ default: m.AddWordPage })));
const MorePage = lazy(() => screens.more().then((m) => ({ default: m.MorePage })));
const LibraryPage = lazy(() => screens.library().then((m) => ({ default: m.LibraryPage })));
const WordDetailPage = lazy(() => screens.wordDetail().then((m) => ({ default: m.WordDetailPage })));
const OnboardingPage = lazy(() =>
  import('../features/onboarding/OnboardingPage').then((m) => ({ default: m.OnboardingPage })),
);
const PracticePage = lazy(() => screens.practice().then((m) => ({ default: m.PracticePage })));
const ProgressPage = lazy(() => screens.progress().then((m) => ({ default: m.ProgressPage })));
const SettingsPage = lazy(() => screens.settings().then((m) => ({ default: m.SettingsPage })));
const SystemStatus = lazy(() => import('../features/status/SystemStatus').then((m) => ({ default: m.SystemStatus })));

/**
 * Dentro de la app, descarga en segundo plano el resto de las pantallas: así el service worker
 * las guarda y abren sin conexión aunque nunca se hayan visitado (ADR-0017).
 */
function AppShell() {
  useEffect(() => {
    const preload = () => Object.values(screens).forEach((load) => void load().catch(() => undefined));
    const timer = window.setTimeout(preload, 1500);
    return () => window.clearTimeout(timer);
  }, []);
  return <AppLayout />;
}

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingState />}>{children}</Suspense>;
}

function NotFoundPage() {
  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-16">
      <PageHeading title="No encontramos esta página" />
      <p className="text-muted">Puede que el enlace esté mal escrito o que la página ya no exista.</p>
      <Link to="/" className="text-accent-text underline">
        Ir al inicio
      </Link>
    </main>
  );
}

function StatusPage() {
  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-10">
      <PageHeading title="Estado del sistema" />
      <Page>
        <SystemStatus />
      </Page>
    </main>
  );
}

/** Rutas de la aplicación. Las privadas cuelgan de /app y exigen sesión. */
export function AppRoutes() {
  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-surface px-4 py-2 focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>
      <OfflineBanner />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/estado" element={<StatusPage />} />
        <Route path="/app" element={<RequireAuth />}>
          <Route
            path="bienvenida"
            element={
              <Page>
                <OnboardingPage />
              </Page>
            }
          />
          <Route element={<AppShell />}>
            <Route
              index
              element={
                <Page>
                  <DashboardPage />
                </Page>
              }
            />
            <Route
              path="practica"
              element={
                <Page>
                  <PracticePage />
                </Page>
              }
            />
            <Route
              path="mas"
              element={
                <Page>
                  <MorePage />
                </Page>
              }
            />
            <Route
              path="agregar"
              element={
                <Page>
                  <AddWordPage />
                </Page>
              }
            />
            <Route
              path="progreso"
              element={
                <Page>
                  <ProgressPage />
                </Page>
              }
            />
            <Route
              path="biblioteca"
              element={
                <Page>
                  <LibraryPage />
                </Page>
              }
            />
            <Route
              path="biblioteca/:id"
              element={
                <Page>
                  <WordDetailPage />
                </Page>
              }
            />
            <Route
              path="configuracion"
              element={
                <Page>
                  <SettingsPage />
                </Page>
              }
            />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
