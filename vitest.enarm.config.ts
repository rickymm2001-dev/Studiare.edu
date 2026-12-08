// Corre las pruebas del ENARM apartadas en tests/enarm-en-pausa (D-152, 4.8 del plan de pregrado) con la
// audiencia ENARM, que es con la que fueron escritas. No forman parte de npm run check
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

process.env.VITE_AUDIENCE = 'enarm';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'virtual:pwa-register/react': fileURLToPath(
        new URL('./tests/setup/pwa-register-stub.ts', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/enarm-en-pausa/**/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup/vitest.setup.ts'],
    restoreMocks: true,
  },
});
