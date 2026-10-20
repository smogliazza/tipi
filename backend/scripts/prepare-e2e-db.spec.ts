import { e2eDatabaseName } from './prepare-e2e-db';

describe('e2eDatabaseName', () => {
  it('acepta solo bases que terminan en _e2e', () => {
    expect(e2eDatabaseName('postgresql://u:p@localhost:5432/tipi_e2e')).toBe('tipi_e2e');
    for (const name of ['tipi', 'tipi_test', 'tipi_e2e_x', 'Tipi_e2e', 'x";DROP_e2e']) {
      expect(() => e2eDatabaseName(`postgresql://u:p@localhost:5432/${encodeURIComponent(name)}`)).toThrow('_e2e');
    }
    expect(() => e2eDatabaseName(undefined)).toThrow('DATABASE_URL');
  });
});
