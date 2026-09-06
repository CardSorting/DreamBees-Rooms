import nextPlugin from '@next/eslint-plugin-next';
import js from '@eslint/js';
import babelParser from '@babel/eslint-parser';

export default [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'dist/**',
      'test-results/**',
      'public/**',
      'supabase/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx,mjs,ts,tsx}'],
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          presets: [
            '@babel/preset-react',
            ['@babel/preset-typescript', { allowNamespaces: true }],
          ],
        },
      },
    },
    plugins: {
      '@next/next': nextPlugin,
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      'no-console': 'off',
      'no-unused-vars': 'off', // Managed by TypeScript compiler
      'no-undef': 'off',
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-useless-assignment': 'off',
      'no-useless-escape': 'warn',
      // Redacting causes is required for financial security to prevent credential / URL leakage
      'preserve-caught-error': 'off',
    },
  },
];
