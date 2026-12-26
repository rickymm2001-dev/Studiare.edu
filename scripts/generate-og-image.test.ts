// La imagen para compartir de pregrado. Dice lo mismo que la portada, no menciona el ENARM y el archivo publicado
// mide lo que index.html declara. El guion se prueba sin abrir el navegador
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FEATURE_FLAGS } from '../src/config/featureFlags.ts';
import { landingLaneText } from '../src/i18n/lanes/landing.ts';
import { OG_IMAGE, headlineHtml, ogImageCopy, ogImageHtml } from './generate-og-image.ts';

const ROOT = join(import.meta.dirname, '..');

describe('imagen para compartir de pregrado', () => {
  const text = landingLaneText.pregrado;
  const showExam = FEATURE_FLAGS.partialExam.defaults.production;

  it('lleva el titular que la portada muestra en producción y la primera frase de su bajada', () => {
    const copy = ogImageCopy();
    // Sin argumento vale la bandera de producción, y cada valor de la bandera lleva su titular
    expect(copy).toEqual(ogImageCopy(showExam));
    expect(copy.tagline).toBe('Aprende mejor en menos tiempo.');
    expect(text.subtitle.startsWith(copy.tagline)).toBe(true);
    expect(ogImageCopy(true).headline).toBe(text.title);
    expect(ogImageCopy(false).headline).toBe(text.titleWithoutExam);
  });

  it('con el simulador de parcial apagado en producción no promete simuladores', () => {
    // Si un día se prende, esta prueba se ajusta junto con la imagen, que se vuelve a generar
    expect(showExam).toBe(false);
    expect(ogImageCopy().headline).not.toMatch(/simulad/i);
    const html = ogImageHtml({
      logo: 'data:image/png;base64,AAAA',
      font: 'data:font/woff2;base64,AAAA',
    });
    expect(html).not.toMatch(/simulad/i);
  });

  it('la coma y el punto del titular van en su caja, para quitarles el aire de más', () => {
    expect(headlineHtml('Uno, dos.')).toBe(
      'Uno<span class="punct">,</span> dos<span class="punct">.</span>',
    );
    expect(headlineHtml('a < b & c')).toBe('a &lt; b &amp; c');
  });

  it('la página que se captura trae el logotipo de Studiare y el titular, sin la palabra ENARM', () => {
    const html = ogImageHtml({
      logo: 'data:image/png;base64,AAAA',
      font: 'data:font/woff2;base64,AAAA',
    });
    expect(html).toContain(`<h1>${headlineHtml(ogImageCopy().headline)}</h1>`);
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
