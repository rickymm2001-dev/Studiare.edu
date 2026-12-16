// Baja un texto como archivo desde el navegador. Con marca de orden de bytes para que Excel lea bien los acentos
export function downloadTextFile(filename: string, content: string, type: string): void {
  const blob = new Blob(['﻿', content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Safari empieza la descarga después del clic. Soltar el archivo al momento la cancela
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Sin revokeObjectURL el archivo se suelta al cerrar la página
    }
  }, 1000);
}
