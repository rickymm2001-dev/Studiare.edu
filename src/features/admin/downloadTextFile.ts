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
  URL.revokeObjectURL(url);
}
