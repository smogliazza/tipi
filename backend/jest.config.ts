import type { Config } from 'jest';

// Tests unitarios (`*.spec.ts` en src/, prisma/ y scripts/), sin base de datos.
const config: Config = {
  rootDir: '.',
  roots: ['<rootDir>/src', '<rootDir>/prisma', '<rootDir>/scripts'],
  testRegex: '.*\\.spec\\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  testEnvironment: 'node',
  modulePathIgnorePatterns: ['<rootDir>/dist'],
};

export default config;
