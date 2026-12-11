// Capturas reales para la portada de pregrado (npm run capturas:portada). Abre el sitio publicado sin cuenta, solo
// lee, y recorta dos partes de la tienda que cualquiera puede ver. Los bloques de una materia en computadora y las
// clases de un bloque en teléfono. Deja los .webp en public/portada/capturas y sus medidas y fecha en
// src/features/landing/realScreens.json, que es lo que lee la sección de la portada.
//
// Los recortes dejan fuera todo precio a propósito. Un monto dentro de una imagen se quedaría viejo cuando el admin
// lo cambie en product_prices, y los precios de la portada salen siempre del servidor. Por eso en la ficha de la
// materia se esconde el renglón de precio de cada bloque antes de recortar. El resto se captura como está.
//
// Uso. node scripts/landing-captures.ts [--base https://studiare.com.mx] [--subject bioquimica] [--block <slug>]
// Sin --block toma el primer bloque de la materia. PW_CHROMIUM_PATH sirve donde el navegador vive en otra carpeta.
// Las pantallas con sesión (clase, cuestionario, repaso) no entran aquí, porque piden una cuenta de prueba
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'public', 'portada', 'capturas');
const MANIFEST = path.join(ROOT, 'src', 'features', 'landing', 'realScreens.json');
const WEBP_QUALITY = 0.86;

interface Options {
  base: string;
  subject: string;
  block: string | null;
}

export interface CapturedShot {
  id: 'subject-desktop' | 'block-phone';
  file: string;
  width: number;
  height: number;
}

function readOptions(argv: string[]): Options {
  const value = (name: string): string | null => {
    const index = argv.indexOf(`--${name}`);
    const found = index >= 0 ? argv[index + 1] : undefined;
    return found && !found.startsWith('--') ? found : null;
  };
  const base = (value('base') ?? 'https://studiare.com.mx').replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+$/.test(base)) throw new Error(`Dirección base no válida, ${base}`);
  const slug = (name: string, fallback: string | null): string | null => {
    const found = value(name) ?? fallback;
    if (found !== null && !/^[a-z0-9-]+$/.test(found))
      throw new Error(`${name} no válido, ${found}`);
    return found;
  };
  return {
    base,
    subject: slug('subject', 'bioquimica') ?? 'bioquimica',
    block: slug('block', null),
  };
}

/** Pasa un PNG a WebP con el propio navegador, en una página en blanco, para no sumar dependencias */
async function toWebp(browser: Browser, png: Buffer): Promise<Buffer> {
  const page = await browser.newPage();
  try {
    const dataUrl = await page.evaluate(
      async ({ base64, quality }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d')?.drawImage(image, 0, 0);
        return canvas.toDataURL('image/webp', quality);
      },
      { base64: png.toString('base64'), quality: WEBP_QUALITY },
    );
    const [, body] = dataUrl.split(',');
    if (!dataUrl.startsWith('data:image/webp') || !body)
      throw new Error('El navegador no dio WebP');
    return Buffer.from(body, 'base64');
  } finally {
    await page.close();
  }
}

async function openReady(page: Page, url: string): Promise<void> {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (!response?.ok()) throw new Error(`No se pudo abrir ${url}`);
  await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
}

/** Los dos primeros bloques de la materia, con sus clases y duraciones, sin el renglón de precio */
async function captureSubject(
  browser: Browser,
  options: Options,
): Promise<{ png: Buffer; block: string }> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 1600 },
    deviceScaleFactor: 2,
    locale: 'es-MX',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await openReady(page, `${options.base}/tienda/${options.subject}`);
    const cards = page.locator('[aria-labelledby^="bloque-"]');
    await cards.first().waitFor({ timeout: 30_000 });
    const firstHref = await cards.first().getByRole('link').last().getAttribute('href');
    const block = options.block ?? firstHref?.split('/').pop() ?? '';
    if (!/^[a-z0-9-]+$/.test(block)) throw new Error('La materia no tiene un bloque que abrir');
    // Fuera el renglón de precio y botón de cada bloque. Es el último hijo directo de la tarjeta
    await page.addStyleTag({
      content: '[aria-labelledby^="bloque-"] > :last-child { display: none !important; }',
    });
    const count = Math.min(2, await cards.count());
    const first = await cards.first().boundingBox();
    const last = await cards.nth(count - 1).boundingBox();
    if (!first || !last) throw new Error('No se pudo medir la lista de bloques');
    const margin = 12;
    const png = await page.screenshot({
      clip: {
        x: first.x - margin,
        y: first.y - margin,
        width: first.width + margin * 2,
        height: last.y + last.height - first.y + margin * 2,
      },
    });
    return { png, block };
  } finally {
    await context.close();
  }
}

/** Las clases del bloque como se ven en un teléfono. Hasta cuatro, para que la imagen no salga larguísima */
async function captureBlock(browser: Browser, options: Options, block: string): Promise<Buffer> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 1600 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'es-MX',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await openReady(page, `${options.base}/tienda/${options.subject}/${block}`);
    const section = page.locator('section[aria-labelledby="clases-bloque"]');
    await section.waitFor({ timeout: 30_000 });
    const lessons = section.locator('ol > li');
    const count = Math.min(4, await lessons.count());
    if (count === 0) throw new Error('El bloque no tiene clases publicadas');
    // La barra de abajo del teléfono es fija y taparía el recorte
    await page.addStyleTag({
      content:
        'nav[class*="fixed"], [class*="fixed"][class*="bottom-0"] { display: none !important; }',
    });
    const top = await section.boundingBox();
    const last = await lessons.nth(count - 1).boundingBox();
    if (!top || !last) throw new Error('No se pudo medir la lista de clases');
    const margin = 12;
    return await page.screenshot({
      fullPage: true,
      clip: {
        x: 0,
        y: top.y - margin,
        width: 390,
        // Abajo menos margen que el hueco entre tarjetas, para que no asome la siguiente
        height: last.y + last.height - top.y + margin + 6,
      },
    });
  } finally {
    await context.close();
  }
}

async function sizeOf(browser: Browser, webp: Buffer): Promise<{ width: number; height: number }> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/webp;base64,${base64}`;
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight };
    }, webp.toString('base64'));
  } finally {
    await page.close();
  }
}

async function main(): Promise<void> {
  const options = readOptions(process.argv.slice(2));
  const executablePath = process.env.PW_CHROMIUM_PATH;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    await mkdir(OUT_DIR, { recursive: true });
    const subject = await captureSubject(browser, options);
    const blockPng = await captureBlock(browser, options, subject.block);
    const shots: CapturedShot[] = [];
    for (const [id, file, png] of [
      ['subject-desktop', 'materia-computadora.webp', subject.png],
      ['block-phone', 'bloque-telefono.webp', blockPng],
    ] as const) {
      const webp = await toWebp(browser, png);
      await writeFile(path.join(OUT_DIR, file), webp);
      shots.push({ id, file, ...(await sizeOf(browser, webp)) });
      console.log(`${file}, ${Math.round(webp.length / 1024)} KB`);
    }
    const manifest = {
      capturedOn: new Date().toISOString().slice(0, 10),
      source: new URL(options.base).host,
      subject: options.subject,
      block: subject.block,
      shots,
    };
    await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(
      `Listo. ${shots.length} capturas de ${manifest.source}, ${manifest.subject} y ${manifest.block}`,
    );
  } finally {
    await browser.close();
  }
}

await main();
