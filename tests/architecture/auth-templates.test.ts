// Las plantillas de los correos que manda Supabase Auth (M3). Viven en supabase/templates y se pegan a mano en el
// panel (docs/CORREO.md). La app de A1 pide escribir el código del correo, así que cada una debe traer
// {{ .Token }}. Aquí solo se cuida que no se pierda el código ni el enlace, y que lleven la marca y el trato de tú
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../../src/config/brand.ts';

const DIR = join(import.meta.dirname, '..', '..', 'supabase', 'templates');
const NAMES = ['confirmation', 'magic_link', 'recovery'] as const;
const read = (name: string) => readFileSync(join(DIR, `${name}.html`), 'utf8');
/** El texto que ve la persona, sin etiquetas ni estilos */
const visible = (html: string) =>
  html
    .replace(/<(style|title)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

describe('plantillas de Supabase Auth', () => {
  it.each(NAMES)('%s trae el código, el enlace y la marca', (name) => {
    const html = read(name);
    expect(html).toContain('{{ .Token }}');
    expect(html).toContain('{{ .ConfirmationURL }}');
    expect(html).toContain(BRAND.name);
    expect(html).toContain(BRAND.themeColor);
  });

  it.each(NAMES)('%s trata de tú, sin dos puntos ni nombrar el examen de residencias', (name) => {
    const text = visible(read(name));
    expect(text).not.toContain(':');
    expect(text).not.toMatch(/\busted\b|enarm|residencia|especialidad/i);
    expect(text).toMatch(/\btu\b/);
  });

  it.each(NAMES)('%s es robusta como correo, con vista previa y modo oscuro', (name) => {
    const html = read(name);
    expect(html).toContain('role="presentation"');
    expect(html).toContain('max-width: 600px');
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toMatch(
      /display: none[^>]*>[^<]*\d+ dígitos|display: none[^>]*>[^<]*seis dígitos/,
    );
    expect(html).toContain('{{ .SiteURL }}');
    expect(html).not.toMatch(/<script|<img|<link|@import|url\(|linear-gradient/i);
    // El código es lo más grande del correo
    expect(html).toMatch(/font-size: 40px[^>]*>\s*\{\{ \.Token \}\}/);
  });
});
