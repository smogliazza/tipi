import { NavLink, Outlet } from 'react-router';
import { useLogout, useMe } from '../features/session/useMe';
import { formatDateTime } from '../lib/format/dates';
import { Button } from './Button';
import { DemoBadge } from './Feedback';

const NAV = [
  { to: '/app', label: 'Inicio', end: true },
  { to: '/app/practica', label: 'Practicar', end: false },
  { to: '/app/progreso', label: 'Progreso', end: false },
  { to: '/app/biblioteca', label: 'Biblioteca', end: false },
  { to: '/app/configuracion', label: 'Configuración', end: false },
];

function navClass({ isActive }: { isActive: boolean }): string {
  return `rounded-lg px-3 py-2 font-medium ${isActive ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-surface-muted'}`;
}

/** Estructura de las pantallas privadas: encabezado, navegación y contenido. */
export function AppLayout() {
  const me = useMe().data;
  const { logout, isPending } = useLogout();

  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <NavLink to="/app" className="text-lg font-extrabold tracking-widest text-accent">
              TIPI
            </NavLink>
            {me?.isDemo && <DemoBadge />}
          </div>
          <Button variant="secondary" onClick={logout} busy={isPending}>
            Cerrar sesión
          </Button>
          <nav aria-label="Principal" className="w-full sm:w-auto sm:order-none">
            <ul className="flex flex-wrap gap-1">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className={navClass}>
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        {me?.isDemo && me.demoExpiresAt && (
          <p className="bg-info-bg px-4 py-2 text-center text-sm text-info">
            Estás usando una cuenta de demostración: los datos son de ejemplo y se borran el{' '}
            {formatDateTime(me.demoExpiresAt, me.timezone)}. Para guardar tu propio vocabulario, iniciá sesión con
            Google.
          </p>
        )}
      </header>
      <main id="main" className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 sm:py-8">
        <Outlet />
      </main>
    </>
  );
}
