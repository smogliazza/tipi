import type { LanguageList, Me, VocabularyDetail, VocabularyItem, VocabularyList } from '../lib/api/types';

export function makeMe(overrides: Partial<Me> = {}): Me {
  return {
    id: '0192f0c1-0000-7000-8000-000000000001',
    displayName: 'Ana',
    email: 'ana@example.com',
    avatarUrl: null,
    timezone: 'America/Montevideo',
    isDemo: false,
    demoExpiresAt: null,
    onboardingCompleted: true,
    preferences: {
      nativeLanguage: 'es',
      learningLanguage: 'en',
      proficiencyLevel: null,
      sessionSize: 10,
      streaksEnabled: true,
      notificationsEnabled: false,
      reminderLocalTime: null,
      quietHoursStart: null,
      quietHoursEnd: null,
    },
    ...overrides,
  };
}

export const LANGUAGES: LanguageList = {
  data: [
    { code: 'es', name: 'español', nativeName: 'español' },
    { code: 'en', name: 'inglés', nativeName: 'English' },
    { code: 'pt', name: 'portugués', nativeName: 'português' },
  ],
};

export function makeItem(overrides: Partial<VocabularyItem> = {}): VocabularyItem {
  return {
    id: '0192f0c1-0000-7000-8000-0000000000aa',
    term: 'bark',
    meaning: 'ladrar',
    learningLanguage: 'en',
    nativeLanguage: 'es',
    partOfSpeech: 'verb',
    register: 'neutral',
    senses: [],
    definition: null,
    notes: null,
    lookupDirection: 'to_native',
    origin: 'manual',
    archived: false,
    review: {
      status: 'new',
      step: 0,
      nextReviewAt: '2099-01-01T00:00:00.000Z',
      lastReviewedAt: null,
      reviewCount: 0,
      correctCount: 0,
    },
    createdAt: '2026-10-15T12:00:00.000Z',
    updatedAt: '2026-10-15T12:00:00.000Z',
    ...overrides,
  };
}

export function makeDetail(overrides: Partial<VocabularyDetail> = {}): VocabularyDetail {
  return {
    ...makeItem(),
    examples: [
      {
        id: 'e1',
        sentence: 'Dogs bark at night.',
        translation: 'Los perros ladran de noche.',
        position: 0,
        origin: 'manual',
      },
    ],
    recentAttempts: [],
    ...overrides,
  };
}

export function page(items: VocabularyItem[], total = items.length, pageNumber = 1): VocabularyList {
  return { data: items, meta: { page: pageNumber, pageSize: 20, total } };
}
