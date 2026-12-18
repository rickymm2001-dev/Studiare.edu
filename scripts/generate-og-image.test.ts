// La imagen para compartir de pregrado. Dice lo mismo que la portada, no menciona el ENARM y el archivo publicado
// mide lo que index.html declara. El guion se prueba sin abrir el navegador
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { landingLaneText } from '../src/i18n/lanes/landing.ts';
import { OG_IMAGE, ogImageCopy, ogImageHtml } from './generate-og-image.ts';

const ROOT = join(import.meta.dirname, '..');

describe('imagen para compartir de pregrado', () => {
  it('lleva el titular de la portada y la primera frase de su bajada', () => {
    const copy = ogImageCopy();
    expect(copy.headline).toBe(landingLaneText.pregrado.title);
    expect(copy.tagline).toBe('Aprende mejor en menos tiempo.');
    expect(landingLaneText.pregrado.subtitle.startsWith(copy.tagline)).toBe(true);
  });

  it('la página que se captura trae el logotipo de Studiare y el titular, sin la palabra ENARM', () => {
    const html = ogImageHtml({
      logo: 'data:image/png;base64,AAAA',
      font: 'data:font/woff2;base64,AAAA',
    });
    expect(html).toContain(landingLaneText.pregrado.title);
    expect(html).toContain('alt="Studiare"');
    expect(html).not.toMatch(/ENARM/i);
    // Nada se pide a la red. El logotipo y la fuente van dentro de la página
    expect(html).not.toMatch(/https?:\/\//);
    // Los colores de la marca
    expect(html).toContain('#01337a');
    expect(html).toContain('#0f96e3');
  });

  it('el archivo publicado es un PNG de 1200 por 630, como declara index.html, y pesa menos de 300 KB', () => {
    const png = readFileSync(join(ROOT, 'public', OG_IMAGE.file));
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    // El ancho y el alto van al inicio del bloque IHDR
    expect(png.readUInt32BE(16)).toBe(OG_IMAGE.width);
    expect(png.readUInt32BE(20)).toBe(OG_IMAGE.height);
    expect(png.length).toBeLessThan(300_000);
    const index = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(index).toContain(
      `<meta property="og:image:width" content="${String(OG_IMAGE.width)}" />`,
    );
    expect(index).toContain(`og-image.png`);
  });
});
