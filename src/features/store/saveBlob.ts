// Entrega un archivo ya bajado al alumno. Crea una dirección de objeto, dispara un enlace de descarga y la
// libera después. No abre ninguna página ni necesita cambiar la política de seguridad, porque el archivo ya
// está en memoria y solo se le da un nombre
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  // Se libera después de que el navegador tomó el archivo
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 30_000);
}

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** Un nombre de archivo sano, con el título del material y la extensión que da su tipo. No usa ninguna ruta */
export function fileNameFor(title: string, kind: 'pdf' | 'image', mimeType = ''): string {
  const extension = kind === 'pdf' ? 'pdf' : IMAGE_EXTENSIONS[mimeType.toLowerCase()];
  const base =
    title
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\p{Cc}+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'material';
  return extension ? `${base}.${extension}` : base;
}
