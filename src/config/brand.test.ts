import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applySiteMetadata } from '../../scripts/site-files.ts';
import { BRAND, BRAND_COPY } from './brand';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

/** El valor de un token en el bloque :root del modo claro de tokens.css */
function lightToken(name: string): string | undefined {
  const css = read('src/ui/tokens.css');
  const light = css.slice(0, css.indexOf('@media (prefers-color-scheme: dark)'));
  return new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(light)?.[1];
}

describe('marca Studiare (D-119, respuesta 54)', () => {
  it('se llama Studiare en el manifest y en la pestaña, sin la palabra prototipo', () => {
    expect(BRAND.name).toBe('Studiare');
    expect(BRAND.shortName).toBe('Studiare');
    for (const text of [BRAND.name, BRAND.shortName, BRAND.title, BRAND.description]) {
      expect(text.toLowerCase()).not.toContain('prototipo');
    }
  });

  it('la marca de pregrado no habla del ENARM, de residencia ni de especialidad (G1)', () => {
    const { title, description, imageAlt } = BRAND_COPY.pregrado;
    for (const text of [title, description, imageAlt]) {
      expect(text).not.toMatch(/enarm|residen|especialidad/i);
    }
    // La del ENARM se conserva para retomarla
    expect(BRAND_COPY.enarm.description).toContain('ENARM');
  });

  it('el título fijo lleva la marca y lo que vende, en una línea corta y sin precio', () => {
    for (const { title } of Object.values(BRAND_COPY)) {
      expect(title.startsWith(`${BRAND.name} · `)).toBe(true);
      expect(Array.from(title).length).toBeLessThanOrEqual(60);
      expect(title).not.toMatch(/[$\d:]|mxn/i);
    }
    expect(BRAND_COPY.pregrado.title).toBe('Studiare · Cursos de ciencias básicas para medicina');
  });

  it('el color del tema y el fondo coinciden con los tokens del modo claro', () => {
    expect(BRAND.themeColor.toLowerCase()).toBe(lightToken('--enarm-primary')?.toLowerCase());
    expect(BRAND.backgroundColor.toLowerCase()).toBe(lightToken('--enarm-canvas')?.toLowerCase());
  });

  it('index.html dice lo mismo que la marca, para Google y WhatsApp (4.17 del plan)', () => {
    // El título y la descripción salen de BRAND por los marcadores %BRAND_TITLE% y %BRAND_DESCRIPTION%, que
    // reemplaza vite.config.ts con esta misma función (B17, 2.6). Aquí se revisa el resultado
    const html = applySiteMetadata(read('index.html'), { site: undefined, base: '/' });
    expect(html).not.toContain('%BRAND_');
    expect(html).toContain(`<title>${BRAND.title}</title>`);
    expect(html).toContain(`<meta name="theme-color" content="${BRAND.themeColor}" />`);
    expect(html).toContain(`content="${BRAND.description}"`);
    expect(html).toContain(`<meta property="og:title" content="${BRAND.title}" />`);
    expect(html).toContain(`<meta property="og:site_name" content="${BRAND.name}" />`);
    expect(html.toLowerCase()).not.toContain('prototipo');
  });
});
