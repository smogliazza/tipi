import { useQuery } from '@tanstack/react-query';
import { Flame, Languages, LayoutGrid, Target } from 'lucide-react';
import type { ComponentType } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useMe } from '../features/session/useMe';
import { endpoints, queryKeys } from '../lib/api/endpoints';
import { formatDateTime } from '../lib/format/dates';
import { DemoBadge } from './Feedback';
import { Wordmark } from './Logo';

/** Pantallas que se abren desde "Más": mientras estás en ellas, "Más" queda marcado. */
const MORE_PATHS = ['/app/mas', '/app/agregar', '/app/biblioteca', '/app/progreso', '/app/configuracion'];

interface Tab {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  end?: boolean;
}

const TABS: Tab[] = [
  { to: '/app', label: 'Traducir', icon: Languages, end: true },
  { to: '/app/practica', label: 'Practicar', icon: Target },
  { to: '/app/mas', label: 'Más', icon: LayoutGrid },
];

function tabClass(active: boolean): string {
  return (
    'relative flex flex-1 flex-col items-center gap-0.5 rounded-2xl px-3 py-2 font-display text-sm font-semibold ' +
    'transition-colors md:flex-none md:flex-row md:gap-3 md:px-4 md:py-3 md:text-lg ' +
    (active ? 'bg-accent-soft text-accent-text' : 'text-muted hover:bg-surface-muted hover:text-ink')
  );
}

/**
 * Estructura de app (ADR-0019): tres destinos (Traducir, Practicar, Más). Una sola navegación:
 * barra inferior en el celular y columna lateral en pantallas anchas.
 */
export function AppLayout() {
  const me = useMe().data;
  const { pathname } = useLocation();
  const summary = useQuery({
    queryKey: queryKeys.reviewSummary,
    queryFn: () => endpoints.reviewSummary(),
    enabled: !!me,
  });
  const due = summary.data?.dueNow ?? 0;
  // Sin llama en 0: nada de reproches por días sin practicar (docs/product/user-flows.md).
  const streak = summary.data?.streak?.current || null;
  const moreActive = MORE_PATHS.some((path) => pathname.startsWith(path));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:gap-6 md:border-t-0 md:border-r md:px-4 md:py-6"
      >
        <Link to="/app" className="hidden px-2 md:block">
          <Wordmark />
          <span className="sr-only">: ir a Traducir</span>
        </Link>
        <ul className="mx-auto flex max-w-md gap-1 md:mx-0 md:max-w-none md:flex-col">
          {TABS.map(({ to, label, icon: Icon, end }) => (
            <li key={to} className="flex flex-1 md:flex-none">
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) => tabClass(to === '/app/mas' ? moreActive || isActive : isActive)}
              >
                <Icon className="size-6" aria-hidden />
                <span>{label}</span>
                {to === '/app/practica' && due > 0 && (
                  <span className="absolute top-1 right-[calc(50%-1.9rem)] min-w-5 rounded-full bg-orange px-1.5 text-center text-xs leading-5 font-bold text-on-bright md:static md:ml-auto">
                    {due > 99 ? '99+' : due}
                    <span className="sr-only"> para practicar</span>
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex min-w-0 flex-col pb-24 md:pb-0">
        <header className="flex items-center justify-between gap-3 px-4 pt-4 md:justify-end md:px-8 md:pt-6">
          <Link to="/app" className="md:hidden">
            <Wordmark />
            <span className="sr-only">: ir a Traducir</span>
          </Link>
          <div className="flex items-center gap-2">
            {me?.isDemo && <DemoBadge />}
            {streak !== null && (
              <Link
                to="/app/progreso"
                className="flex items-center gap-1 rounded-full bg-orange-soft px-3 py-1 font-display font-bold text-orange-text"
                aria-label={`Racha: ${streak} ${streak === 1 ? 'día' : 'días'}. Ver progreso`}
              >
                <Flame className="size-5" aria-hidden />
                {streak}
              </Link>
            )}
          </div>
        </header>
        {me?.isDemo && me.demoExpiresAt && (
          <p className="mx-4 mt-3 rounded-2xl bg-info-bg px-4 py-2 text-center text-sm text-info md:mx-8">
            Cuenta de prueba: se borra el {formatDateTime(me.demoExpiresAt, me.timezone)}.
          </p>
        )}
        <main id="main" className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-5 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
