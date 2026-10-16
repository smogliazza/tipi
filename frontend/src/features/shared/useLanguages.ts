import { useQuery } from '@tanstack/react-query';
import { endpoints, queryKeys } from '../../lib/api/endpoints';
import type { Language } from '../../lib/api/types';

export function useLanguages() {
  return useQuery({ queryKey: queryKeys.languages, queryFn: endpoints.languages, staleTime: 60 * 60_000 });
}

export function languageName(languages: Language[] | undefined, code: string): string {
  return languages?.find((language) => language.code === code)?.name ?? code;
}
