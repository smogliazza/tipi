import { api } from './client';
import type {
  AdjustGrade,
  AttemptResult,
  AuthProviders,
  CreateAttempt,
  CreateExerciseReport,
  CreatePracticeSession,
  CreatePushSubscription,
  CreateVocabulary,
  ExerciseReport,
  LanguageList,
  Me,
  PracticeSession,
  PracticeSessionEnvelope,
  Preferences,
  Progress,
  PushConfig,
  PushSubscriptionCreated,
  PushTestResult,
  ReviewSummaryStats,
  SessionSummary,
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

  startPractice: (body: CreatePracticeSession) => api.post<PracticeSessionEnvelope>('/practice-sessions', body),
  currentPractice: () => api.get<PracticeSessionEnvelope>('/practice-sessions/current'),
  finishPractice: (id: string) => api.post<PracticeSession>(`/practice-sessions/${encodeURIComponent(id)}/finish`),
  practiceSummary: (id: string) => api.get<SessionSummary>(`/practice-sessions/${encodeURIComponent(id)}/summary`),
  answer: (body: CreateAttempt) => api.post<AttemptResult>('/reviews/attempts', body),
  adjustGrade: (id: string, body: AdjustGrade) =>
    api.patch<AttemptResult>(`/reviews/attempts/${encodeURIComponent(id)}`, body),
  pushConfig: () => api.get<PushConfig>('/push/config'),
  subscribePush: (body: CreatePushSubscription) => api.post<PushSubscriptionCreated>('/push-subscriptions', body),
  unsubscribePush: (endpoint: string) => api.delete<void>('/push-subscriptions', { endpoint }),
  testPush: () => api.post<PushTestResult>('/push-subscriptions/test'),
  reportExercise: (body: CreateExerciseReport) => api.post<ExerciseReport>('/exercise-reports', body),
  /** Sin idioma: de todos los idiomas (ADR-0020). */
  reviewSummary: (learningLanguage?: string) =>
    api.get<ReviewSummaryStats>('/reviews/summary', { query: { learningLanguage } }),
  progress: (learningLanguage?: string) => api.get<Progress>('/progress', { query: { learningLanguage } }),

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
  /** Todo lo que cambia al responder: listas, pendientes, resumen y progreso. */
  reviews: ['reviews'] as const,
  /** Resumen de todos los idiomas (contador de la navegación y desglose `byLanguage`). */
  reviewSummary: ['reviews', 'summary'] as const,
  reviewSummaryFor: (learningLanguage: string | null) => ['reviews', 'summary', learningLanguage] as const,
  progress: (learningLanguage: string | null) => ['reviews', 'progress', learningLanguage] as const,
  currentPractice: ['practice', 'current'] as const,
  pushConfig: ['push', 'config'] as const,
};
