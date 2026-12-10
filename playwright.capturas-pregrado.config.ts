import { defineConfig } from '@playwright/test';
import base from './playwright.pregrado.config';

// Capturas de pantalla de pregrado para revisión (npm run capturas:pregrado). Mismo build y misma nube simulada que las
// pruebas e2e de pregrado, un solo trabajador. Salida en capturas-pregrado/ con un index.html
export default defineConfig({
  ...base,
  testDir: './tests/screenshots/pregrado',
  fullyParallel: false,
  workers: 1,
  retries: 1,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  outputDir: 'test-results-pregrado-capturas',
  globalTeardown: './tests/screenshots/pregrado/teardown.ts',
});
