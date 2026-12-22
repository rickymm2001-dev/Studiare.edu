import { defineConfig, devices } from '@playwright/test';
import { PREGRADO_PREVIEW_PORT, PREGRADO_PREVIEW_URL } from './tests/e2e/pregrado/support/config';
import { FAKE_SUPABASE_ANON_KEY, FAKE_SUPABASE_URL } from './tests/e2e/support/fakeSupabaseConfig';
import { mayReuseServer, serverStartTimeout, testPorts } from './server/src/testPorts.ts';

// Pruebas de punta a punta de la app de pregrado (H1). Corren contra un build propio con VITE_AUDIENCE=pregrado y la
// nube apuntando a un proyecto de Supabase que no existe, que tests/e2e/pregrado/support atiende con las
// respuestas de red simuladas de Playwright. Nada sale a Supabase, Stripe, Bunny ni Resend. No necesitan el proxy
// de IA. Ver tests/e2e/README.md. Con PW_PORT_OFFSET se corren junto a otra copia del repositorio
const PORTS = testPorts(process.env);

const MOBILE = {
  browserName: 'chromium',
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
} as const;
const DESKTOP = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } };

// El service worker se bloquea para que toda petición pase por las respuestas simuladas y no por su caché
const SHARED = { baseURL: PREGRADO_PREVIEW_URL, serviceWorkers: 'block' } as const;

export default defineConfig({
  testDir: './tests/e2e/pregrado',
  testMatch: /.*\.spec\.ts$/,
  tsconfig: './tsconfig.tests.json',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 1,
  // Cada pantalla recarga la app de cero con la sesión simulada. En una computadora con poca memoria tarda más de los 5 s de siempre
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // En CI el reporter github deja cada prueba fallida como anotación del trabajo, que se lee sin bajar el log
  reporter: process.env.CI
    ? [
        ['list'],
        ['github'],
        ['html', { open: 'never', outputFolder: 'playwright-report-pregrado' }],
      ]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-pregrado' }]],
  outputDir: 'test-results-pregrado',
  use: {
    locale: 'es-MX',
    timezoneId: 'America/Merida',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(process.env.PW_CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH } }
      : {}),
  },
  projects: [
    { name: 'pregrado-desktop', use: { ...DESKTOP, ...SHARED } },
    { name: 'pregrado-mobile', use: { ...MOBILE, ...SHARED } },
  ],
  webServer: [
    {
      // El build de pregrado con la nube simulada, en su propia carpeta. El escáner de secretos revisa también
      // este build. VITE_AUDIENCE va explícita porque el trabajo e2e del CI define la del ENARM para el resto
      name: 'pregrado',
      command: `npx vite build --outDir dist-pregrado && node scripts/secrets.ts dist-pregrado && npx vite preview --bypass-lock --outDir dist-pregrado --port ${PREGRADO_PREVIEW_PORT} --strictPort`,
      env: {
        VITE_AUDIENCE: 'pregrado',
        VITE_SUPABASE_URL: FAKE_SUPABASE_URL,
        VITE_SUPABASE_ANON_KEY: FAKE_SUPABASE_ANON_KEY,
      },
      url: PREGRADO_PREVIEW_URL,
      reuseExistingServer: mayReuseServer(PORTS, process.env),
      timeout: serverStartTimeout(240_000, PORTS),
    },
  ],
});
