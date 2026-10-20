import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'dist-e2e/**',
      'coverage/**',
      'test-results/**',
      'playwright-report/**',
      'src/lib/api/schema.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  prettier,
  {
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Prohibido: todo contenido se renderiza como texto (frontend/AGENTS.md).',
        },
      ],
    },
  },
  // Soportes del E2E que corren en Node (no en el navegador).
  {
    files: ['tests/e2e/**/*.{ts,mjs}', 'tests/smoke/**/*.ts', 'playwright.config.ts', 'playwright.smoke.config.ts'],
    languageOptions: { globals: globals.node },
  },
  { files: ['public/sw.js'], languageOptions: { globals: globals.serviceworker } },
);
