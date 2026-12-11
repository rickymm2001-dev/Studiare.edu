// Capturas reales para la portada de pregrado (npm run capturas:portada). Abre el sitio publicado sin cuenta, solo
// lee, y recorta dos partes del catálogo que cualquiera puede ver. Los cursos de una materia en computadora
// (/cursos?materia=) y el temario de un curso en teléfono (/cursos/:materia/:curso). Deja los .webp en public/portada/capturas y sus medidas y fecha en
// src/features/landing/realScreens.json, que es lo que lee la sección de la portada.
//
// Los recortes dejan fuera todo precio a propósito. Un monto dentro de una imagen se quedaría viejo cuando el admin
// lo cambie en product_prices, y los precios de la portada salen siempre del servidor. Por eso se esconde el
// renglón de precio de cada tarjeta y de cada clase antes de recortar. El resto se captura como está.
//
// Uso. node scripts/landing-captures.ts [--base https://studiare.com.mx] [--subject bioquimica] [--block <slug>]
// Sin --block toma el primer curso de la materia. PW_CHROMIUM_PATH sirve donde el navegador vive en otra carpeta.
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

/** La primera fila de cursos de la materia en el catálogo, con su portada y número de clases, sin el precio */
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
    await openReady(page, `${options.base}/cursos?materia=${options.subject}`);
    const cards = page.locator('[data-course-card]');
    await cards.first().waitFor({ timeout: 30_000 });
    const firstHref = await cards.first().getByRole('link').first().getAttribute('href');
    const block = options.block ?? firstHref?.split('/').pop() ?? '';
    if (!/^[a-z0-9-]+$/.test(block)) throw new Error('La materia no tiene un curso que abrir');
    // Fuera el renglón de precio de cada tarjeta. Es el último hijo del cuerpo, que es el último hijo de la tarjeta
    await page.addStyleTag({
      content: '[data-course-card] > div:last-child > :last-child { display: none !important; }',
    });
    const first = await cards.first().boundingBox();
    if (!first) throw new Error('No se pudo medir la lista de cursos');
    // Solo la primera fila, hasta tres tarjetas
    let right = first.x + first.width;
    let bottom = first.y + first.height;
    const count = Math.min(3, await cards.count());
    for (let index = 1; index < count; index += 1) {
      const box = await cards.nth(index).boundingBox();
      if (!box || Math.abs(box.y - first.y) > 4) break;
      right = Math.max(right, box.x + box.width);
      bottom = Math.max(bottom, box.y + box.height);
    }
    const margin = 12;
    const png = await page.screenshot({
      fullPage: true,
      clip: {
        x: first.x - margin,
        y: first.y - margin,
        width: right - first.x + margin * 2,
        height: bottom - first.y + margin * 2,
      },
    });
    return { png, block };
  } finally {
    await context.close();
  }
}

/** El temario del curso como se ve en un teléfono. Hasta cuatro clases, para que la imagen no salga larguísima */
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
    await openReady(page, `${options.base}/cursos/${options.subject}/${block}`);
    await page.getByRole('tab', { name: 'Temario', exact: true }).click();
    const lessons = page.locator('ol > li:has(h3[id^="clase-"])');
    await lessons.first().waitFor({ timeout: 30_000 });
    const count = Math.min(4, await lessons.count());
    // Las barras fijas del teléfono taparían el recorte, y el precio y el botón de una clase suelta no van en la imagen
    await page.addStyleTag({
      content: [
        'nav[class*="fixed"], [class*="fixed"][class*="bottom-"] { display: none !important; }',
        'ol > li:has(h3[id^="clase-"]) > div > div[class*="shrink-0"] { display: none !important; }',
      ].join('\n'),
    });
    const top = await lessons.first().boundingBox();
    const last = await lessons.nth(count - 1).boundingBox();
    if (!top || !last) throw new Error('No se pudo medir el temario');
    const margin = 16;
    return await page.screenshot({
      fullPage: true,
      clip: {
        x: 0,
        y: top.y - margin,
        width: 390,
        height: last.y + last.height - top.y + margin,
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
