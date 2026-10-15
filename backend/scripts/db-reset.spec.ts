import { assertLocalDatabase } from './db-reset';

describe('db-reset: salvaguardas', () => {
  it.each(['localhost', '127.0.0.1', 'postgres'])('acepta el host local %s', (host) => {
    expect(assertLocalDatabase({ DATABASE_URL: `postgresql://u:p@${host}:5432/tipi` }).hostname).toBe(host);
  });

  it('rechaza bases remotas', () => {
    expect(() => assertLocalDatabase({ DATABASE_URL: 'postgresql://u:p@db.example.com/tipi' })).toThrow('locales');
  });

  it('rechaza NODE_ENV=production', () => {
    expect(() =>
      assertLocalDatabase({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@localhost/tipi' }),
    ).toThrow('production');
  });

  it('exige DATABASE_URL', () => {
    expect(() => assertLocalDatabase({})).toThrow('DATABASE_URL');
  });
});
