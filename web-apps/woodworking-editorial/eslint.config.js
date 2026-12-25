import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'node_modules/', 'public/vendor/'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } },
  },
  {
    files: ['public/js/**/*.js'],
    languageOptions: { globals: { ...globals.browser, gsap: 'readonly', ScrollTrigger: 'readonly', Lenis: 'readonly' } },
  },
  {
    files: ['public/js/theme-boot.js'],
    languageOptions: { sourceType: 'script', ecmaVersion: 5 },
  },
];
