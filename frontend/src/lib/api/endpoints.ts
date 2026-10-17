import { api } from './client';
import type {
  AuthProviders,
  CreateVocabulary,
  LanguageList,
  Me,
  Preferences,
  SessionList,
  Translate,
  Translation,
  UpdateMe,
  UpdatePreferences,
  UpdateVocabulary,
  VocabularyDetail,
  VocabularyItem,
  VocabularyList,
} from './types';

export interface VocabularyQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  learningLanguage?: string;
  status?: string;
  due?: string;
  sort?: string;
}

/** Funciones por endpoint; las claves de TanStack Query están en `queryKeys`. */
export const endpoints = {
  providers: () => api.get<AuthProviders>('/auth/providers'),
  startDemo: () => api.post<Me>('/auth/demo', {}),
  logout: () => api.post<void>('/auth/logout'),
  logoutAll: () => api.post<void>('/auth/logout-all'),
  sessions: () => api.get<SessionList>('/auth/sessions'),
  revokeSession: (id: string) => api.delete<void>(`/auth/sessions/${encodeURIComponent(id)}`),

  me: () => api.get<Me>('/me'),
  updateMe: (body: UpdateMe) => api.patch<Me>('/me', body),
  deleteMe: () => api.delete<void>('/me', { confirmation: 'ELIMINAR' }),
  preferences: () => api.get<Preferences>('/preferences'),
  updatePreferences: (body: UpdatePreferences) => api.put<Preferences>('/preferences', body),
  languages: () => api.get<LanguageList>('/languages'),

  translate: (body: Translate) => api.post<Translation>('/translations', body),

  vocabulary: (query: VocabularyQuery) => api.get<VocabularyList>('/vocabulary', { query: { ...query } }),
  vocabularyItem: (id: string) => api.get<VocabularyDetail>(`/vocabulary/${encodeURIComponent(id)}`),
  createVocabulary: (body: CreateVocabulary) => api.post<VocabularyItem>('/vocabulary', body),
  updateVocabulary: (id: string, body: UpdateVocabulary) =>
    api.patch<VocabularyDetail>(`/vocabulary/${encodeURIComponent(id)}`, body),
  deleteVocabulary: (id: string) => api.delete<void>(`/vocabulary/${encodeURIComponent(id)}`),
};

export const queryKeys = {
  me: ['me'] as const,
  providers: ['auth', 'providers'] as const,
  sessions: ['auth', 'sessions'] as const,
  languages: ['languages'] as const,
  vocabulary: ['vocabulary'] as const,
  vocabularyLists: ['vocabulary', 'list'] as const,
  vocabularyList: (query: VocabularyQuery) => ['vocabulary', 'list', query] as const,
  vocabularyItem: (id: string) => ['vocabulary', 'item', id] as const,
};
