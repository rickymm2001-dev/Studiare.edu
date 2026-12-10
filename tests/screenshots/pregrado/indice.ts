// Carpeta de salida de las capturas de pregrado y el index.html que las muestra en orden, sin depender de internet
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const CAPTURAS_DIR = resolve('capturas-pregrado');

interface Ficha {
  number: number;
  slug: string;
  title: string;
  device: 'escritorio' | 'telefono';
  file: string;
}

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Junta las fichas que dejó cada captura y escribe el index.html */
export default function buildIndex(): void {
  const dir = join(CAPTURAS_DIR, '.fichas');
  if (!existsSync(dir)) return;
  const fichas = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as Ficha);
  const byNumber = new Map<number, Ficha[]>();
  for (const ficha of fichas)
    byNumber.set(ficha.number, [...(byNumber.get(ficha.number) ?? []), ficha]);
  const rows = [...byNumber.keys()]
    .sort((a, b) => a - b)
    .map((number) => {
      const group = byNumber.get(number) ?? [];
      const title = group[0]?.title ?? '';
      const cells = (['escritorio', 'telefono'] as const)
        .map((device) => {
          const one = group.find((ficha) => ficha.device === device);
          return one
            ? `<figure class="${device}"><figcaption>${device === 'escritorio' ? 'Escritorio, 1280' : 'Teléfono, 390'}</figcaption><a href="${one.file}"><img src="${one.file}" alt="${escape(title)}, ${device}" loading="lazy"></a></figure>`
            : `<figure class="${device}"><figcaption>${device}, sin captura</figcaption></figure>`;
        })
        .join('');
      return `<section><h2>${String(number).padStart(2, '0')}. ${escape(title)}</h2><div class="par">${cells}</div></section>`;
    })
    .join('\n');
  writeFileSync(
    join(CAPTURAS_DIR, 'index.html'),
    `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Capturas de pregrado</title><style>
body{font-family:system-ui,sans-serif;margin:0;padding:24px;background:#f4f4f5;color:#18181b}
h1{margin:0 0 4px}p.nota{margin:0 0 24px;color:#52525b}
section{background:#fff;border:1px solid #d4d4d8;border-radius:12px;padding:16px;margin-bottom:24px}
h2{margin:0 0 12px;font-size:1.1rem}.par{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}
figure{margin:0}figure.escritorio{flex:1 1 640px;min-width:0}figure.telefono{flex:0 0 260px}
figcaption{font-size:.8rem;color:#52525b;margin-bottom:4px}img{width:100%;height:auto;border:1px solid #d4d4d8;display:block}
</style></head><body><h1>Capturas de pregrado</h1><p class="nota">Datos inventados con una nube simulada. Pulsa una imagen para verla a tamaño completo.</p>
${rows}
</body></html>`,
  );
}
