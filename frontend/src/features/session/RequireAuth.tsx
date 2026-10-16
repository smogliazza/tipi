import { Navigate, Outlet, useLocation } from 'react-router';
import { ErrorState, LoadingState } from '../../components/Feedback';
import { errorMessage } from '../../lib/api/client';
import { useMe } from './useMe';

const ONBOARDING_PATH = '/app/bienvenida';

/** Rutas privadas: sin sesión → landing; sin onboarding → bienvenida. */
export function RequireAuth() {
  const me = useMe();
  const location = useLocation();

  if (me.isPending) {
    return (
      <main id="main" className="mx-auto max-w-5xl px-4">
        <LoadingState label="Cargando tu cuenta…" />
      </main>
    );
  }
  if (me.isError) {
    return (
      <main id="main" className="mx-auto max-w-5xl px-4 py-8">
        <ErrorState message={errorMessage(me.error)} onRetry={() => void me.refetch()} />
      </main>
    );
  }
  if (!me.data) {
    return <Navigate to="/" replace />;
  }
  if (!me.data.onboardingCompleted && location.pathname !== ONBOARDING_PATH) {
    return <Navigate to={ONBOARDING_PATH} replace />;
  }
  return <Outlet />;
}
