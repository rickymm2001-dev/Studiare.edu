// Los topes de tamaño de los archivos de una clase, como los ve el navegador. Viven en su propio archivo, sin
// importar nada, para que la prueba de las funciones los pueda comparar con los del servidor

/**
 * Tamaños que acepta lesson-file-upload. Los vuelve a revisar el servidor. Son los mismos números de PDF_MAX_BYTES e
 * IMAGE_MAX_BYTES en supabase/functions/_shared/lessonFileUpload.ts. La página no importa código de las funciones, así
 * que van repetidos, y lessonFileUpload.test.ts compara los dos lados
 */
export const FILE_LIMITS = { pdfMb: 25, imageMb: 8 } as const;

/**
 * El tope en bytes según el tipo que dice el navegador. Una imagen lleva el suyo, y lo demás (un PDF, o un archivo sin
 * tipo) el del PDF, que es el más alto. El servidor decide el tipo por el contenido
 */
export function fileLimitBytes(mimeType: string): number {
  const megabytes = mimeType.toLowerCase().startsWith('image/')
    ? FILE_LIMITS.imageMb
    : FILE_LIMITS.pdfMb;
  return megabytes * 1024 * 1024;
}
