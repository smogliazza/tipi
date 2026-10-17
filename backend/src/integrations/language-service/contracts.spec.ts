/**
 * Pruebas de contrato sin tokens: los JSON Schema copiados coinciden con los exportados
 * por el servicio lingüístico, y Ajv acepta las fixtures válidas y rechaza las inválidas.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validators } from './contracts';

const SERVICE_CONTRACTS = join(__dirname, '../../../../services/language-ai/contracts');
const LOCAL_CONTRACTS = join(__dirname, 'contracts');
const FIXTURES = join(SERVICE_CONTRACTS, 'fixtures');

function fixtures(kind: 'valid' | 'invalid'): Array<[string, unknown]> {
  return readdirSync(join(FIXTURES, kind))
    .filter((name) => name.endsWith('.json'))
    .map((name) => [name, JSON.parse(readFileSync(join(FIXTURES, kind, name), 'utf8')) as unknown]);
}

/** Las respuestas inválidas se nombran `<operación>.<regla>.json`; las peticiones no se validan acá. */
function validatorFor(name: string): (typeof validators)[keyof typeof validators] | null {
  if (name.includes('.request.')) return null;
  const operation = name.split('.')[0];
  if (operation === 'error') return validators.error;
  if (operation === 'translation') return validators.translation;
  if (operation === 'scenarios') return validators.scenarios;
  if (operation === 'exercises') return validators.exercises;
  return null;
}

describe('contrato interno (JSON Schema)', () => {
  it('la copia en el backend es idéntica a la exportada (make contracts)', () => {
    const exported = readdirSync(SERVICE_CONTRACTS).filter((name) => name.endsWith('.schema.json'));
    expect(exported.length).toBeGreaterThanOrEqual(7);
    for (const name of exported) {
      expect(readFileSync(join(LOCAL_CONTRACTS, name), 'utf8')).toBe(
        readFileSync(join(SERVICE_CONTRACTS, name), 'utf8'),
      );
    }
  });

  it.each(fixtures('valid').filter(([name]) => validatorFor(name)))('acepta %s', (name, payload) => {
    const validate = validatorFor(name);
    expect(validate?.(payload)).toBe(true);
  });

  it.each(fixtures('invalid'))('rechaza %s', (name, payload) => {
    const validate = validatorFor(name);
    expect(validate).not.toBeNull();
    expect(validate?.(payload)).toBe(false);
  });
});
