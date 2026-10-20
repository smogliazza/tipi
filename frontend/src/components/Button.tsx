import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'reward';
type Size = 'md' | 'sm';

/** Botones "con volumen": borde inferior que se hunde al tocarlos (ADR-0019). */
const BASE =
  'inline-flex select-none items-center justify-center gap-2 rounded-2xl font-display font-semibold tracking-wide ' +
  'transition-[transform,background-color,border-width] active:translate-y-0.5 ' +
  'disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-y-0';

const SIZES: Record<Size, string> = {
  md: 'min-h-12 px-5 py-2.5 text-lg',
  sm: 'min-h-11 px-3 py-1.5 text-base',
};

const VARIANTS: Record<Variant, string> = {
  primary: 'border-b-4 border-accent-shadow bg-accent text-accent-contrast hover:bg-accent-hover active:border-b-2',
  secondary: 'border-2 border-b-4 border-line bg-surface text-ink hover:bg-surface-muted active:border-b-2',
  danger: 'border-b-4 border-danger-hover bg-danger text-white hover:bg-danger-hover active:border-b-2 dark:text-bg',
  reward: 'border-b-4 border-orange-shadow bg-orange text-on-bright hover:brightness-105 active:border-b-2',
  ghost: 'text-accent-text underline-offset-4 hover:underline active:translate-y-0',
};

export function buttonClass(variant: Variant = 'primary', extra = '', size: Size = 'md'): string {
  const sizing = variant === 'ghost' ? 'min-h-11 px-2 font-sans text-base font-bold tracking-normal' : SIZES[size];
  return `${BASE} ${sizing} ${VARIANTS[variant]} ${extra}`.trim();
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  busy?: boolean;
  children: ReactNode;
}

/** Botón accesible: mientras `busy`, queda deshabilitado y lo anuncia con aria-busy. */
export function Button({
  variant = 'primary',
  size = 'md',
  busy = false,
  className = '',
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={buttonClass(variant, className, size)}
    >
      {children}
    </button>
  );
}

export function LinkButton({
  variant = 'primary',
  size = 'md',
  className = '',
  ...rest
}: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link {...rest} className={buttonClass(variant, className, size)} />;
}
