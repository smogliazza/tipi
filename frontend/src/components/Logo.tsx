/** Marca provisoria (ADR-0019): el ícono "T" y la palabra TIPI. Sin logo ni mascota definitivos. */
export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="18" fill="var(--tipi-accent)" />
      <rect y="52" width="64" height="12" rx="6" fill="var(--tipi-accent-shadow)" opacity="0.35" />
      <text
        x="32"
        y="44"
        textAnchor="middle"
        fontFamily="var(--font-display)"
        fontSize="36"
        fontWeight="700"
        fill="var(--tipi-accent-contrast)"
      >
        T
      </text>
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="font-display text-2xl font-bold tracking-wide text-accent-text">TIPI</span>
    </span>
  );
}
