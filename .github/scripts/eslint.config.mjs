// Run from the root of the site by `npm run lint`. The types are checked by tsconfig.json.
import js from '@eslint/js';
import globals from 'globals';

const NODE = ['.github/scripts/**'];

export default [
  { ignores: ['**/node_modules/', '**/vendor/', 'public/'] },
  js.configs.recommended,
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  { files: ['static/js/**/*.js'], languageOptions: { globals: globals.browser } },
  // It runs after main.js, which has showDialog.
  { files: ['static/js/anexo-tesis.js'], languageOptions: { globals: { showDialog: 'readonly' } } },
  { files: NODE, languageOptions: { globals: globals.node } },
  { files: ['.github/scripts/*.js'], languageOptions: { sourceType: 'commonjs' } },
  { files: ['.github/scripts/*.test.js'], languageOptions: { globals: globals.jest } },
  // They also hold functions that run inside the browser.
  { files: ['.github/scripts/*.cjs'], languageOptions: { globals: globals.browser } },
  {
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'off',
      'no-control-regex': 'off',
      'prefer-const': ['error', { destructuring: 'all' }],
    },
  },
  {
    ignores: ['**/*.test.*', '**/*-checks.cjs'],
    rules: { 'max-len': ['error', { code: 160, ignoreStrings: true, ignoreTemplateLiterals: true, ignoreRegExpLiterals: true, ignoreUrls: true }] },
  },
];
