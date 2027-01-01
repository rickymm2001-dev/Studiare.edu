// Las pestañas de la clase en el teléfono no caben a 360 px y se recorren de lado. lesson.css les da un margen a cada
// lado (scroll-padding) para que Tabs traiga la pestaña elegida a la vista con un pedazo de la vecina asomando, que es
// una pista de que hay más. La otra es una flecha del lado donde quedan. Esta prueba cuida que eso quede solo en el teléfono, donde va la barra sin desplazamiento, y
// que la pista no sea un degradado, que la app no usa fuera de la portada (D-150). Que Tabs escriba data-overflow y
// traiga a la vista la pestaña elegida lo prueba Tabs.test.tsx
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isCut } from './useTuckUnder';

// Se lee del disco. Vitest no procesa CSS y un import con ?raw de un .css llega vacío
const lessonCss = readFileSync(new URL('./lesson.css', import.meta.url), 'utf8').replace(
  /\r\n/g,
  '\n',
);

/** Lo que va dentro de la primera regla @media que empieza con `query`, contando llaves */
function mediaBlock(css: string, query: string): string {
  const start = css.indexOf(`@media ${query} {`);
  if (start < 0) return '';
  let depth = 0;
  for (let index = css.indexOf('{', start); index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    if (css[index] === '}') depth -= 1;
    if (depth === 0) return css.slice(start, index + 1);
  }
  return '';
}

/** Las declaraciones de una regla con ese selector exacto dentro del bloque */
function rule(block: string, selector: string): string {
  const start = block.indexOf(`${selector} {`);
  if (start < 0) return '';
  return block.slice(start, block.indexOf('}', start));
}

const phone = mediaBlock(lessonCss, '(width < 64rem)');
/** La página entera mientras la clase usa el panel de computadora */
const WIDE_PAGE = 'html:has([data-lesson-wide])';

describe('la página con el panel de computadora', () => {
  it('no guarda lugar para la barra del teléfono, que al enfocar un botón de Apuntes bajaba la página', () => {
    const page = rule(lessonCss, WIDE_PAGE);
    expect(page).toMatch(/scroll-padding-bottom:\s*0\.75rem/);
    expect(page.match(/scroll-padding[\w-]*:/g)).toHaveLength(1);
  });
});

describe('un renglón de botones debajo del video fijo', () => {
  it('se esconde entero en cuanto el video lo tapa, y con el foco adentro se queda', () => {
    const tucked = rule(lessonCss, '[data-tucked]:not(:focus-within)');
    expect(tucked).toMatch(/opacity:\s*0/);
    expect(tucked).toMatch(/pointer-events:\s*none/);
    // Fuera de la vista no se quita de la página, así el tabulador todavía llega a él
    expect(tucked).not.toMatch(/visibility|display/);
  });

  it('cuenta como cortado si el video tapa un pedazo, y no si va debajo de él', () => {
    expect(isCut({ top: 300, bottom: 344 }, 298)).toBe(false);
    expect(isCut({ top: 297.5, bottom: 341 }, 298)).toBe(false);
    expect(isCut({ top: 280, bottom: 324 }, 298)).toBe(true);
    expect(isCut({ top: 100, bottom: 144 }, 298)).toBe(true);
    // Escondido no mide nada
    expect(isCut({ top: 0, bottom: 0 }, 298)).toBe(false);
  });
});

describe('pestañas de la clase en el teléfono', () => {
  it('solo cambian debajo de lg, donde la clase usa las pestañas del teléfono', () => {
    expect(phone).not.toBe('');
    // Fuera del bloque del teléfono, lesson-tabs no se toca salvo para el recorrido suave, que también es del teléfono
    // y la única regla de la página entera, que se prueba abajo
    const outside = lessonCss.replace(phone, '').replace(rule(lessonCss, WIDE_PAGE), '');
    expect(outside).not.toMatch(/scroll-padding[\w-]*:/);
    expect(outside).not.toMatch(/\.lesson-tabs\[data-overflow/);
  });

  it('miden los 44 px de un dedo, y solo con el panel de computadora bajan a 40', () => {
    // Van sin capa y le ganan a min-h-11 de la pieza del catálogo, así que la clase no basta para saberlo
    const start = lessonCss.indexOf("\n.lesson-tabs > [role='tab'] {");
    expect(rule(lessonCss.slice(start), ".lesson-tabs > [role='tab']")).toMatch(
      /min-height:\s*2\.75rem/,
    );
    expect(rule(lessonCss, "[data-lesson-wide] .lesson-tabs > [role='tab']")).toMatch(
      /min-height:\s*2\.5rem/,
    );
  });

  it('la pista de que hay más no es un degradado (D-150)', () => {
    expect(lessonCss).not.toMatch(/-gradient\(/);
    expect(lessonCss).not.toMatch(/mask-image/);
  });

  it('del lado donde quedan más pestañas va una flecha, que no recibe el toque', () => {
    expect(phone).toMatch(/\.lesson-tabs::after \{[^}]*pointer-events: none/);
    for (const [side, edge, arrow] of [
      ['start', '::before', '‹'],
      ['both', '::before', '‹'],
      ['end', '::after', '›'],
      ['both', '::after', '›'],
    ] as const) {
      const at = phone.indexOf(`.lesson-tabs[data-overflow='${side}']${edge}`);
      expect(at).toBeGreaterThan(-1);
      expect(phone.slice(at, phone.indexOf('}', at))).toContain(`content: '${arrow}'`);
    }
  });

  it('la pestaña elegida se trae a la vista con un margen a cada lado, donde asoma la vecina', () => {
    const body = rule(phone, '.lesson-tabs');
    expect(body).toMatch(/--lesson-tabs-peek:\s*[\d.]+rem/);
    expect(body).toMatch(/scroll-padding-inline:\s*var\(--lesson-tabs-peek\)/);
  });

  it('el recorrido suave respeta el movimiento reducido', () => {
    const smooth = mediaBlock(
      lessonCss,
      '(width < 64rem) and (prefers-reduced-motion: no-preference)',
    );
    expect(rule(smooth, '.lesson-tabs')).toMatch(/scroll-behavior:\s*smooth/);
    // overscroll-behavior sí va siempre, para que el deslizamiento no se pase a la página
    expect(phone).not.toMatch(/(^|\s)scroll-behavior:/);
    expect(rule(phone, '.lesson-tabs')).toMatch(/overscroll-behavior-x:\s*contain/);
  });
});
