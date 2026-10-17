import Ajv2020 from 'ajv/dist/2020';
import errorSchema from './contracts/error.schema.json';
import exercisesResponseSchema from './contracts/exercises.response.schema.json';
import scenariosResponseSchema from './contracts/scenarios.response.schema.json';
import translationResponseSchema from './contracts/translation.response.schema.json';
import type {
  Envelope,
  ExerciseBatchData,
  LanguageErrorBody,
  ScenarioData,
  TranslationData,
} from './language-service.types';

/**
 * Validadores Ajv de las respuestas del servicio lingüístico, compilados una vez.
 * `strict: false` porque Pydantic emite palabras clave informativas (`discriminator`)
 * que Ajv no necesita para validar.
 */
const ajv = new Ajv2020({ strict: false, allErrors: true });

export const validators = {
  translation: ajv.compile<Envelope<TranslationData>>(translationResponseSchema),
  scenarios: ajv.compile<Envelope<ScenarioData>>(scenariosResponseSchema),
  exercises: ajv.compile<Envelope<ExerciseBatchData>>(exercisesResponseSchema),
  error: ajv.compile<LanguageErrorBody>(errorSchema),
};

/** Resumen de errores de Ajv sin valores (pueden contener texto del usuario). */
export function describeErrors(validate: {
  errors?: Array<{ instancePath: string; keyword: string }> | null;
}): string[] {
  return (validate.errors ?? []).slice(0, 5).map((error) => `${error.instancePath || '/'} ${error.keyword}`);
}
