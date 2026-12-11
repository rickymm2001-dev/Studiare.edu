// Las vistas previas de docs/correo-vistas deben coincidir con lo que generan las plantillas. Si esta prueba
// falla, corre node scripts/email-previews.ts y sube los archivos que cambien
import { describe, expect, it } from 'vitest';
import { buildFiles, staleFiles } from './email-previews.ts';

describe('vistas previas de los correos', () => {
  it('están al día con las plantillas', () => {
    expect(staleFiles()).toEqual([]);
  });

  it('cada una lleva la franja de vista previa, sin scripts ni recursos remotos y con datos de ejemplo', () => {
    for (const [name, html] of buildFiles()) {
      expect(html, name).toContain('Vista previa con datos de ejemplo');
      expect(html, name).not.toMatch(/<script|<img|<link|@import|url\(/i);
      expect(html, name).not.toMatch(/\{\{|\}\}/);
      if (name !== 'index.html') expect(html, name).toContain('example.com');
    }
  });
});
