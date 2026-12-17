import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT_E2E ?? 4190);

// Tests muets : Relais ne joue aucun son, et le navigateur est coupé par précaution.
export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}/relais/`,
    ...devices['Desktop Chrome'],
    launchOptions: { args: ['--mute-audio'] },
  },
  webServer: {
    command: `npm run build && node outils/serveur-pages.mjs ${PORT}`,
    url: `http://localhost:${PORT}/relais/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
