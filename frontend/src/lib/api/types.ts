import type { components } from './schema';

// Tipos generados desde docs/architecture/openapi.json (`make contracts`). No escribir a mano.
type Schemas = components['schemas'];

export type Me = Schemas['MeDto'];
export type Preferences = Schemas['PreferencesDto'];
export type UpdatePreferences = Schemas['UpdatePreferencesDto'];
export type UpdateMe = Schemas['UpdateMeDto'];
export type AuthProviders = Schemas['AuthProvidersDto'];
export type Session = Schemas['SessionDto'];
export type SessionList = Schemas['SessionListDto'];
export type Language = Schemas['LanguageDto'];
export type LanguageList = Schemas['LanguageListDto'];
export type VocabularyItem = Schemas['VocabularyItemDto'];
export type VocabularyDetail = Schemas['VocabularyDetailDto'];
export type VocabularyList = Schemas['VocabularyListDto'];
export type CreateVocabulary = Schemas['CreateVocabularyDto'];
export type UpdateVocabulary = Schemas['UpdateVocabularyDto'];
export type ReviewStatus = Schemas['ReviewSummaryDto']['status'];
export type Translate = Schemas['TranslateDto'];
export type Translation = Schemas['TranslationResponseDto'];
