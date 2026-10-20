import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Alert } from '../../components/Feedback';
import { TextAreaField } from '../../components/Field';
import { errorMessage } from '../../lib/api/client';
import { endpoints } from '../../lib/api/endpoints';
import type { ExerciseReportReason } from '../../lib/api/types';

const REASONS: Record<ExerciseReportReason, string> = {
  wrong_answer: 'La respuesta correcta está mal',
  unclear: 'Es confuso o tiene más de una respuesta posible',
  wrong_language: 'Está en el idioma equivocado',
  inappropriate: 'Tiene contenido ofensivo o inapropiado',
  other: 'Otro motivo',
};

const COMMENT_MAX = 300;

/**
 * "Este ejercicio está mal": el ejercicio se retira y no se vuelve a mostrar
 * (docs/domain/practice-and-exercises.md). No cambia la respuesta ya registrada.
 */
export function ReportExercise({
  sessionItemId,
  alreadyReported,
}: {
  sessionItemId: string;
  alreadyReported: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ExerciseReportReason | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | undefined>();
  const name = useId();
  const firstOptionRef = useRef<HTMLInputElement>(null);
  const thanksRef = useRef<HTMLParagraphElement>(null);
  const report = useMutation({
    mutationFn: () =>
      endpoints.reportExercise({
        sessionItemId,
        reason: reason as ExerciseReportReason,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
      }),
  });
  const done = alreadyReported || report.isSuccess;

  useEffect(() => {
    if (open) firstOptionRef.current?.focus();
  }, [open]);
  useEffect(() => {
    if (report.isSuccess) thanksRef.current?.focus();
  }, [report.isSuccess]);

  if (done) {
    return (
      <p ref={thanksRef} tabIndex={-1} className="text-sm text-muted">
        Gracias por avisar: no te vamos a volver a mostrar este ejercicio. Tu respuesta y tu próximo repaso no cambian.
      </p>
    );
  }
  if (!open) {
    return (
      <div>
        <Button variant="ghost" className="text-sm" onClick={() => setOpen(true)}>
          Este ejercicio está mal
        </Button>
      </div>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!reason) return setError('Elegí un motivo.');
    report.mutate();
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <fieldset aria-describedby={error ? `${name}-error` : undefined} className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">¿Qué tiene de malo?</legend>
        {(Object.keys(REASONS) as ExerciseReportReason[]).map((value, index) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              ref={index === 0 ? firstOptionRef : undefined}
              type="radio"
              name={name}
              value={value}
              checked={reason === value}
              onChange={() => {
                setReason(value);
                setError(undefined);
              }}
              className="size-5 accent-[var(--tipi-accent)]"
            />
            <span>{REASONS[value]}</span>
          </label>
        ))}
        {error && (
          <p id={`${name}-error`} className="text-error">
            {error}
          </p>
        )}
      </fieldset>
      <TextAreaField
        label="Detalle (opcional)"
        hint={`Hasta ${COMMENT_MAX} caracteres. No incluyas datos personales.`}
        maxLength={COMMENT_MAX}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
      />
      {report.isError && <Alert tone="error">{errorMessage(report.error)}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" busy={report.isPending}>
          Enviar reporte
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)} disabled={report.isPending}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
