import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Título de página: actualiza document.title y recibe el foco al montar, para que
 * quien navega con teclado o lector de pantalla sepa que cambió la pantalla.
 */
export function PageHeading({ title, children }: { title: string; children?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} · TIPI`;
    ref.current?.focus();
  }, [title]);
  return (
    <h1 ref={ref} tabIndex={-1} className="font-display text-3xl font-semibold outline-none">
      {children ?? title}
    </h1>
  );
}
