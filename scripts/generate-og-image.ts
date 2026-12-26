// Genera la imagen para compartir de pregrado, public/og-image.png, la que muestran WhatsApp, Facebook y X al pegar
// la dirección de Studiare. Mide 1200 por 630, lleva el logotipo, el titular de la portada y los colores de la marca.
// El titular sale de src/i18n/lanes/landing.ts y de la bandera partialExam en producción (src/config/featureFlags.ts),
// el mismo que ve quien abre la portada publicada. Si cambia cualquiera de los dos, basta con volver a correr este guion.
// Arma una página HTML y le toma una captura con el Chromium de Playwright, igual que scripts/generate-icons.ts.
// Uso: node scripts/generate-og-image.ts
// Si el Chromium no vive dentro del proyecto, se apunta al del usuario antes de correrlo, por ejemplo en Windows
// PLAYWRIGHT_BROWSERS_PATH="$LOCALAPPDATA/ms-playwright" node scripts/generate-og-image.ts
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FEATURE_FLAGS } from '../src/config/featureFlags.ts';
import { landingLaneText } from '../src/i18n/lanes/landing.ts';

export const OG_IMAGE = { width: 1200, height: 630, file: 'og-image.png' } as const;

const ROOT = join(import.meta.dirname, '..');
const LOGO = join(ROOT, 'src', 'assets', 'brand', 'studiare-logo-dark.png');
const FONT = join(
  ROOT,
  'node_modules',
  '@fontsource-variable',
  'plus-jakarta-sans',
  'files',
  'plus-jakarta-sans-latin-wght-normal.woff2',
);

// Los colores de la marca, los mismos de src/index.css
const NAVY = '#01337a';
const NAVY_DEEP = '#02275e';
const SKY = '#0f96e3';
const SKY_SOFT = '#e6f3fc';
const CREAM = '#fbf7f2';

const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/**
 * El titular, con la coma y el punto en su propia caja. Plus Jakarta Sans a peso 800 deja mucho aire antes de esos dos
 * signos. No viene del texto ni del letter-spacing, que sin él queda igual, y a peso 400 no pasa. Se recorre solo la
 * puntuación (h1 .punct)
 */
export function headlineHtml(headline: string): string {
  return escapeHtml(headline).replace(/([,.])/g, '<span class="punct">$1</span>');
}

/**
 * Lo que dice la imagen. El titular que muestra la portada en producción y la primera frase de su bajada. Con el
 * simulador de parcial apagado la portada habla de cuestionarios y no de simuladores, y la imagen tampoco promete algo
 * que no está
 */
export function ogImageCopy(showExam: boolean = FEATURE_FLAGS.partialExam.defaults.production): {
  headline: string;
  tagline: string;
} {
  const { title, titleWithoutExam, subtitle } = landingLaneText.pregrado;
  return { headline: showExam ? title : titleWithoutExam, tagline: subtitle.split('\n')[0] ?? '' };
}

/** La página que se captura. Recibe el logotipo y la fuente ya como direcciones data, para no depender de la red */
export function ogImageHtml(assets: { logo: string; font: string }): string {
  const { headline, tagline } = ogImageCopy();
  return `<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'Plus Jakarta Sans';
    src: url('${assets.font}') format('woff2');
    font-weight: 200 800;
    font-style: normal;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${OG_IMAGE.width}px; height: ${OG_IMAGE.height}px; }
  body {
    position: relative;
    overflow: hidden;
    background: ${NAVY};
    color: #ffffff;
    font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  /* Franja más oscura a la derecha, donde van las tarjetas */
  .side {
    position: absolute;
    top: 0;
    right: 0;
    width: 380px;
    height: 100%;
    background: ${NAVY_DEEP};
  }
  .bar { position: absolute; left: 0; bottom: 0; width: 100%; height: 12px; background: ${SKY}; }
  .text {
    position: absolute;
    left: 72px;
    top: 64px;
    width: 700px;
    height: 490px;
    display: flex;
    flex-direction: column;
  }
  .logo { height: 54px; width: auto; align-self: flex-start; }
  h1 {
    margin-top: auto;
    font-size: 56px;
    line-height: 1.12;
    font-weight: 800;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  h1 .punct { margin-left: -0.06em; }
  .tagline {
    margin-top: 26px;
    font-size: 28px;
    line-height: 1.3;
    font-weight: 500;
    color: ${SKY_SOFT};
  }
  /* Tres tarjetas de repaso, la figura de la repetición espaciada. Son solo formas, sin texto */
  .cards { position: absolute; right: 70px; top: 150px; width: 250px; height: 330px; }
  .card {
    position: absolute;
    inset: 0;
    border-radius: 26px;
    background: ${CREAM};
  }
  .card.back2 { transform: rotate(11deg) translate(34px, 6px); background: ${SKY}; }
  .card.back1 { transform: rotate(5deg) translate(16px, 2px); background: ${SKY_SOFT}; }
  .card.front { padding: 34px 30px; }
  .line { height: 14px; border-radius: 7px; background: ${NAVY}; opacity: 0.16; margin-bottom: 16px; }
  .line.title { height: 20px; width: 62%; border-radius: 10px; opacity: 1; background: ${NAVY}; margin-bottom: 28px; }
  .line.short { width: 74%; }
  .dots { position: absolute; left: 30px; bottom: 32px; display: flex; gap: 12px; }
  .dot { width: 30px; height: 30px; border-radius: 50%; background: ${SKY_SOFT}; }
  .dot.on { background: ${SKY}; }
</style>
</head>
<body>
  <div class="side"></div>
  <div class="text">
    <img class="logo" src="${assets.logo}" alt="Studiare" />
    <h1>${headlineHtml(headline)}</h1>
    <p class="tagline">${escapeHtml(tagline)}</p>
  </div>
  <div class="cards" aria-hidden="true">
    <div class="card back2"></div>
    <div class="card back1"></div>
    <div class="card front">
      <div class="line title"></div>
      <div class="line"></div>
      <div class="line"></div>
      <div class="line short"></div>
      <div class="dots">
        <div class="dot on"></div>
        <div class="dot on"></div>
        <div class="dot on"></div>
        <div class="dot"></div>
      </div>
    </div>
  </div>
  <div class="bar"></div>
</body>
</html>`;
}

const dataUrl = (file: string, type: string): string =>
  `data:${type};base64,${readFileSync(file).toString('base64')}`;

/** Captura la página y la guarda. Devuelve dónde quedó */
export async function generateOgImage(outDir = join(ROOT, 'public')): Promise<string> {
  process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';
  const { chromium } = await import('@playwright/test');
  const html = ogImageHtml({
    logo: dataUrl(LOGO, 'image/png'),
    font: dataUrl(FONT, 'font/woff2'),
  });
  const out = join(outDir, OG_IMAGE.file);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: OG_IMAGE.width, height: OG_IMAGE.height },
      deviceScaleFactor: 1,
    });
    await page.setContent(html, { waitUntil: 'load' });
    // La fuente y el logotipo ya cargaron antes de la captura. Va como texto porque corre en la página, y los guiones
    // de Node se revisan sin los tipos del navegador
    await page.evaluate(
      'document.fonts.ready.then(() => Promise.all([...document.images].map((image) => image.decode())))',
    );
    await page.screenshot({ path: out, type: 'png' });
  } finally {
    await browser.close();
  }
  return out;
}

// Solo al correrlo directo. Las pruebas importan las funciones sin abrir el navegador
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(await generateOgImage());
}
