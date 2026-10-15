import { normalizeTerm } from './normalize-term';

describe('normalizeTerm', () => {
  it.each([
    ['  Bark  ', 'en', 'bark'],
    ['¿bark?', 'en', 'bark'],
    ['Run   out\tof', 'en', 'run out of'],
    ['¡Hola!', 'es', 'hola'],
    ['"cozy."', 'en', 'cozy'],
    ['l’amour', 'fr', 'l’amour'],
    ['well-being', 'en', 'well-being'],
  ])('normaliza %j (%s) como %j', (input, language, expected) => {
    expect(normalizeTerm(input, language)).toBe(expected);
  });

  it('conserva tildes: papa y papá son distintas', () => {
    expect(normalizeTerm('Papá', 'es')).toBe('papá');
    expect(normalizeTerm('papa', 'es')).not.toBe(normalizeTerm('papá', 'es'));
  });

  it('unifica formas Unicode equivalentes (NFC)', () => {
    const decomposed = 'café';
    expect(normalizeTerm(decomposed, 'fr')).toBe('café');
  });
});
