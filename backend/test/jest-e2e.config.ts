import type { Config } from 'jest';

// Integración contra PostgreSQL real (DATABASE_URL_TEST). Ver docs/development/testing.md.
const config: Config = {
  rootDir: '..',
  roots: ['<rootDir>/test'],
  testRegex: '.*\\.e2e-spec\\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  testEnvironment: 'node',
  globalSetup: '<rootDir>/test/support/global-setup.ts',
  setupFiles: ['<rootDir>/test/support/test-env.ts'],
  modulePathIgnorePatterns: ['<rootDir>/dist'],
  testTimeout: 30000,
};

export default config;
