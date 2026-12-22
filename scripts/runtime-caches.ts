// Los nombres de los cachés de ejecución de la app, en un solo lugar. vite.config.ts los pone en workbox.runtimeCaching y
// el service worker de despedida de la mudanza (scripts/deploy/moved-site.ts) borra solo estos y los de precarga de
// Workbox de su propio alcance, porque en un sitio de usuario de GitHub Pages todos los proyectos comparten el almacén
// de cachés del origen. Un nombre nuevo en vite.config.ts sin pasar por aquí no lo borraría la despedida

export const RUNTIME_CACHES = {
  simulateWorker: 'simulate-worker',
  importEngine: 'import-engine',
  pdfReader: 'pdf-reader',
  demoMedia: 'demo-media',
  // Pantallas y fuentes que la construcción de pregrado no precarga (scripts/precache-policy.ts). Se guardan al usarse
  onDemand: 'on-demand-assets',
} as const;

/** Los nombres, para quien necesita la lista completa */
export const RUNTIME_CACHE_NAMES: readonly string[] = Object.values(RUNTIME_CACHES);

/**
 * Para las reglas CacheFirst de assets/. Workbox guarda cualquier respuesta 200, también la portada en HTML que un
 * servidor puede contestar en lugar de un archivo, y CacheFirst ya no la vuelve a pedir. Aquí nunca se guarda un HTML.
 * workbox-build copia esta función como texto dentro de sw.js, así que no puede usar nada de fuera de ella
 */
export const NEVER_CACHE_HTML = {
  cacheWillUpdate: ({ response }: { response: Response }): Promise<Response | null> =>
    Promise.resolve(
      response.status === 200 &&
        !(response.headers.get('content-type') ?? '').toLowerCase().includes('text/html')
        ? response
        : null,
    ),
};
