import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { Alert } from '../../components/Feedback';
import { useToast } from '../../components/Toasts';
import { errorMessage } from '../../lib/api/client';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { Me } from '../../lib/api/types';
import { useLanguages } from '../shared/useLanguages';

export const PICKER_ID = 'learning-language-picker';

/**
 * Elegir el idioma que se aprende sin ir a Configuración (ADR-0020). Cambia solo la preferencia:
 * las palabras de cada idioma y su calendario quedan como estaban.
 */
export function LearningLanguagePicker({ me, onChanged }: { me: Me; onChanged: () => void }) {
  const client = useQueryClient();
  const { notify } = useToast();
  const languages = useLanguages().data?.data ?? [];
  const summary = useQuery({ queryKey: queryKeys.reviewSummary, queryFn: () => endpoints.reviewSummary() });
  const words = new Map((summary.data?.byLanguage ?? []).map((row) => [row.learningLanguage, row.totalWords]));
  const { learningLanguage, nativeLanguage } = me.preferences;

  const change = useMutation({
    mutationFn: (code: string) => endpoints.updatePreferences({ ...me.preferences, learningLanguage: code }),
    onSuccess: (preferences) => {
      client.setQueryData<Me | null>(queryKeys.me, (current) => (current ? { ...current, preferences } : current));
      void client.invalidateQueries({ queryKey: queryKeys.vocabularyLists });
      const name = languages.find((language) => language.code === preferences.learningLanguage)?.name;
      notify(`Ahora aprendés ${name ?? preferences.learningLanguage}.`);
      onChanged();
    },
  });

  return (
    <div id={PICKER_ID} className="flex flex-col gap-3">
      <div role="group" aria-label="Idioma que aprendés" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {languages
          .filter((language) => language.code !== nativeLanguage)
          .map((language) => {
            const selected = language.code === learningLanguage;
            const count = words.get(language.code) ?? 0;
            return (
              <button
                key={language.code}
                type="button"
                aria-pressed={selected}
                disabled={change.isPending}
                onClick={() => (selected ? onChanged() : change.mutate(language.code))}
                className={`flex min-h-16 flex-col items-start justify-center rounded-2xl border-2 border-b-4 px-3 py-2 text-left transition-[transform,border-width] active:translate-y-0.5 active:border-b-2 disabled:opacity-60 ${
                  selected ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-surface-muted'
                }`}
              >
                <span className="flex items-center gap-1 font-display font-semibold capitalize">
                  {selected && <Check className="size-4 text-accent-text" aria-hidden />}
                  {language.name}
                </span>
                <span className="text-sm text-muted">
                  {count === 0 ? 'Sin palabras' : count === 1 ? '1 palabra' : `${count} palabras`}
                </span>
              </button>
            );
          })}
      </div>
      <p className="text-sm text-muted">Tus palabras de cada idioma se guardan aparte: no perdés nada al cambiar.</p>
      {change.isError && <Alert tone="error">{errorMessage(change.error)}</Alert>}
    </div>
  );
}
