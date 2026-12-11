// Corre las pruebas de tiempo (src/**/*.performance.test.ts) solas y en serie. Miden milisegundos contra un
// tope fijo del plan (por ejemplo 100 ms al buscar tarjetas) y dentro de npm run coverage competían por el
// procesador con cientos de archivos en paralelo, así que en el CI fallaban por unos milisegundos sin que el
// código fuera más lento. Los topes no cambian. npm run check las llama después de la cobertura
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.performance.test.ts'],
    setupFiles: ['./tests/setup/vitest.setup.ts'],
    restoreMocks: true,
    // Un archivo a la vez, para que ninguna medición comparta procesador con otra
    fileParallelism: false,
  },
});
