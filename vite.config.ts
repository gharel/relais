import { defineConfig } from 'vitest/config';

// Publié sur https://gharel.github.io/relais/ ; chemins relatifs : l'appli ne dépend pas de son adresse.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
