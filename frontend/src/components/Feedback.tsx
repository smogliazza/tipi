import type { ReactNode } from 'react';
import { Button } from './Button';

type Tone = 'ok' | 'warn' | 'error' | 'info';

const ALERT_TONES: Record<Tone, string> = {
  ok: 'bg-ok-bg text-ok',
  warn: 'bg-warn-bg text-warn',
  error: 'bg-error-bg text-error',
  info: 'bg-info-bg text-info',
};

/** Aviso en línea. `error` usa role="alert" para que el lector de pantalla lo anuncie. */
export function Alert({ tone = 'info', title, children }: { tone?: Tone; title?: string; children?: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 ${ALERT_TONES[tone]}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  );
}

const BADGE_TONES: Record<Tone | 'neutral', string> = {
  ...ALERT_TONES,
  neutral: 'bg-surface-muted text-ink',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone | 'neutral'; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-0.5 text-sm font-semibold ${BADGE_TONES[tone]}`}>
      {children}
    </span>
  );
}

/** Etiqueta visible en todo lo que viene del modo demo (ADR-0009). */
export function DemoBadge() {
  return <Badge tone="info">Modo demo</Badge>;
}

export function LoadingState({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 py-8 text-muted">
      <span
        aria-hidden="true"
        className="size-5 animate-spin rounded-full border-2 border-line border-t-accent motion-reduce:animate-none"
      />
      {label}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl bg-error-bg px-4 py-4 text-error">
      <p>{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-card)] border border-dashed border-line px-5 py-8">
      <p className="text-lg font-semibold">{title}</p>
      {children}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[var(--radius-card)] border border-line bg-surface p-5 sm:p-6 ${className}`}>
      {children}
    </section>
  );
}

/** Funciones que todavía no existen: se dicen como "Próximamente", nunca como botón falso. */
export function ComingSoon({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="bg-surface-muted">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Badge>Próximamente</Badge>
      </div>
      <div className="mt-2 text-muted">{children}</div>
    </Card>
  );
}
