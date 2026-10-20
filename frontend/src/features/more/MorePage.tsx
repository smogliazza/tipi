import { BookMarked, ChevronRight, LogOut, PlusCircle, Settings, TrendingUp } from 'lucide-react';
import type { ComponentType } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/Button';
import { PageHeading } from '../../components/PageHeading';
import { useLogout, useMe } from '../session/useMe';

interface Entry {
  to: string;
  title: string;
  hint: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  tone: string;
}

const ENTRIES: Entry[] = [
  {
    to: '/app/agregar',
    title: 'Agregar una palabra',
    hint: 'A mano, con tu significado',
    icon: PlusCircle,
    tone: 'bg-accent-soft text-accent-text',
  },
  {
    to: '/app/biblioteca',
    title: 'Guardadas recientemente',
    hint: 'Todas tus palabras',
    icon: BookMarked,
    tone: 'bg-info-bg text-info',
  },
  {
    to: '/app/progreso',
    title: 'Progreso',
    hint: 'Racha, palabras e hitos',
    icon: TrendingUp,
    tone: 'bg-orange-soft text-orange-text',
  },
  {
    to: '/app/configuracion',
    title: 'Configuración',
    hint: 'Idiomas, avisos y cuenta',
    icon: Settings,
    tone: 'bg-surface-muted text-ink',
  },
];

/** "Más" (ADR-0019): todo lo que no es traducir ni practicar. */
export function MorePage() {
  const me = useMe().data;
  const { logout, isPending } = useLogout();
  return (
    <>
      <PageHeading title="Más" />
      {me && <p className="-mt-2 text-muted">Hola, {me.displayName}</p>}
      <ul className="flex flex-col gap-3">
        {ENTRIES.map(({ to, title, hint, icon: Icon, tone }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex items-center gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-4 shadow-[var(--shadow-card)] transition-transform hover:-translate-y-0.5"
            >
              <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${tone}`}>
                <Icon className="size-6" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-display text-lg font-semibold">{title}</span>
                <span className="text-sm text-muted">{hint}</span>
              </span>
              <ChevronRight className="size-5 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <div>
        <Button variant="secondary" onClick={logout} busy={isPending}>
          <LogOut className="size-5" aria-hidden />
          Cerrar sesión
        </Button>
      </div>
    </>
  );
}
