import { describe, expect, it } from 'vitest';
import {
  markdownPlainText,
  parseMarkdown,
  safeHttpUrl,
  type BlockNode,
  type InlineNode,
} from './markdown';

const text = (value: string): InlineNode => ({ type: 'text', value });

/** Todo el texto de un árbol, sin marcas, para buscar en él lo que no debe aparecer como etiqueta */
function collectLinks(blocks: BlockNode[]): string[] {
  const hrefs: string[] = [];
  const walk = (nodes: InlineNode[]) => {
    for (const node of nodes) {
      if (node.type === 'link') {
        hrefs.push(node.href);
        walk(node.children);
      } else if (node.type === 'strong' || node.type === 'em') walk(node.children);
    }
  };
  for (const block of blocks) {
    if (block.type === 'heading' || block.type === 'paragraph') walk(block.children);
    else if (block.type === 'list') block.items.forEach(walk);
    else if (block.type === 'quote') block.paragraphs.forEach(walk);
  }
  return hrefs;
}

describe('bloques', () => {
  it('un texto vacío o de espacios no da bloques', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown('  \n\n \t\n')).toEqual([]);
  });

  it('párrafos separados por línea en blanco, y el salto dentro del párrafo es un espacio', () => {
    expect(parseMarkdown('Uno\ndos\n\nTres')).toEqual([
      { type: 'paragraph', children: [text('Uno dos')] },
      { type: 'paragraph', children: [text('Tres')] },
    ]);
  });

  it('títulos, con # como h2 porque el h1 ya es el de la página', () => {
    expect(parseMarkdown('# Uno\n## Dos\n### Tres\n###### Seis ##')).toEqual([
      { type: 'heading', level: 2, children: [text('Uno')] },
      { type: 'heading', level: 3, children: [text('Dos')] },
      { type: 'heading', level: 4, children: [text('Tres')] },
      { type: 'heading', level: 4, children: [text('Seis')] },
    ]);
    // Sin espacio no es título
    expect(parseMarkdown('#sinespacio')).toEqual([
      { type: 'paragraph', children: [text('#sinespacio')] },
    ]);
  });

  it('listas con viñetas y numeradas, con una línea sangrada que sigue al elemento', () => {
    expect(parseMarkdown('- a\n- b\n  sigue\n+ c')).toEqual([
      { type: 'list', ordered: false, items: [[text('a')], [text('b sigue')], [text('c')]] },
    ]);
    expect(parseMarkdown('1. uno\n2) dos')).toEqual([
      { type: 'list', ordered: true, items: [[text('uno')], [text('dos')]] },
    ]);
  });

  it('un párrafo se corta donde empieza otro bloque', () => {
    const blocks = parseMarkdown('Texto\n- viñeta\n> cita');
    expect(blocks.map((block) => block.type)).toEqual(['paragraph', 'list', 'quote']);
  });

  it('citas, con varias líneas y párrafos', () => {
    expect(parseMarkdown('> uno\n> dos\n>\n> tres')).toEqual([
      { type: 'quote', paragraphs: [[text('uno dos')], [text('tres')]] },
    ]);
  });

  it('línea de separación sin confundirla con una lista', () => {
    expect(parseMarkdown('---\n***\n* * *')).toEqual([
      { type: 'rule' },
      { type: 'rule' },
      { type: 'rule' },
    ]);
    expect(parseMarkdown('* uno')[0]?.type).toBe('list');
  });

  it('acepta saltos de línea de Windows', () => {
    expect(parseMarkdown('Uno\r\n\r\nDos')).toHaveLength(2);
  });
});

describe('en línea', () => {
  it('negritas, cursivas y código, también anidados', () => {
    expect(parseMarkdown('a **b *c* d** `e*f` g')).toEqual([
      {
        type: 'paragraph',
        children: [
          text('a '),
          {
            type: 'strong',
            children: [text('b '), { type: 'em', children: [text('c')] }, text(' d')],
          },
          text(' '),
          { type: 'code', value: 'e*f' },
          text(' g'),
        ],
      },
    ]);
  });

  it('un marcador sin cierre queda como texto', () => {
    expect(parseMarkdown('2 * 3 y **abierta')).toEqual([
      { type: 'paragraph', children: [text('2 * 3 y **abierta')] },
    ]);
  });

  it('una barra invertida deja el signo literal', () => {
    expect(parseMarkdown('\\*no\\* \\[x\\](https://a.mx)')).toEqual([
      { type: 'paragraph', children: [text('*no* [x](https://a.mx)')] },
    ]);
  });

  it('un enlace con https o http se vuelve enlace, con su dirección normalizada', () => {
    const [block] = parseMarkdown(
      'Mira [el sitio](https://Ejemplo.mx/a?b=1) y [otro](http://ejemplo.mx).',
    );
    expect(block).toEqual({
      type: 'paragraph',
      children: [
        text('Mira '),
        { type: 'link', href: 'https://ejemplo.mx/a?b=1', children: [text('el sitio')] },
        text(' y '),
        { type: 'link', href: 'http://ejemplo.mx/', children: [text('otro')] },
        text('.'),
      ],
    });
  });
});

describe('intentos de inyección', () => {
  it('el HTML crudo queda como texto, no como nodos', () => {
    const blocks = parseMarkdown(
      '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<a href="https://a.mx" onclick="x()">a</a>',
    );
    expect(blocks).toEqual([
      { type: 'paragraph', children: [text('<script>alert(1)</script>')] },
      { type: 'paragraph', children: [text('<img src=x onerror=alert(1)>')] },
      { type: 'paragraph', children: [text('<a href="https://a.mx" onclick="x()">a</a>')] },
    ]);
  });

  it('un enlace con javascript:, data:, vbscript: o sin esquema deja solo el texto', () => {
    const bad = [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' javascript:alert(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      'data:text/html;base64,PHNjcmlwdD4=',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      '//ejemplo.mx/a',
      '/ruta/relativa',
      'ejemplo.mx',
      'https://usuario:clave@ejemplo.mx/',
      'https://',
      'https://con espacio.mx',
      'ftp://ejemplo.mx',
    ];
    for (const href of bad) {
      const blocks = parseMarkdown(`[clic aquí](${href})`);
      expect(collectLinks(blocks), href).toEqual([]);
      // El texto del enlace se conserva, sin dirección. Lo que sobra de un paréntesis cortado queda como texto
      expect(markdownPlainText(`[clic aquí](${href})`, 100), href).toMatch(/^clic aquí/);
    }
  });

  it('un enlace anidado en negritas o con HTML en el texto sigue sin traer atributos', () => {
    const blocks = parseMarkdown(
      '**[x" onmouseover="alert(1)](https://a.mx)** y [<b>hola</b>](javascript:1)',
    );
    expect(collectLinks(blocks)).toEqual(['https://a.mx/']);
    expect(JSON.stringify(blocks)).not.toContain('javascript:');
  });

  it('una imagen escrita en Markdown no carga nada, solo es un enlace seguro o texto', () => {
    const blocks = parseMarkdown('![x](javascript:alert(1)) ![y](https://a.mx/i.png)');
    expect(JSON.stringify(blocks)).not.toMatch(/"type":"(image|img)"/);
    expect(collectLinks(blocks)).toEqual(['https://a.mx/i.png']);
  });

  it('un texto enorme o con anidación profunda no se cuelga ni lanza', () => {
    const deep = `${'*'.repeat(500)}x${'*'.repeat(500)}`;
    const long = `${'[a'.repeat(5000)}](https://a.mx)`;
    const started = Date.now();
    expect(() => parseMarkdown(deep)).not.toThrow();
    expect(() => parseMarkdown(long)).not.toThrow();
    expect(() => parseMarkdown('a'.repeat(300_000))).not.toThrow();
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe('safeHttpUrl', () => {
  it('solo http y https', () => {
    expect(safeHttpUrl('https://ejemplo.mx')).toBe('https://ejemplo.mx/');
    expect(safeHttpUrl('  http://ejemplo.mx/ruta  ')).toBe('http://ejemplo.mx/ruta');
    expect(safeHttpUrl('mailto:a@b.mx')).toBeNull();
    expect(safeHttpUrl('https://a.mx/' + 'x'.repeat(3000))).toBeNull();
    expect(safeHttpUrl('')).toBeNull();
  });
});

describe('markdownPlainText', () => {
  it('quita las marcas y recorta', () => {
    expect(
      markdownPlainText(
        '# Título\n\nUn **texto** con [enlace](https://a.mx).\n\n- uno\n- dos',
        200,
      ),
    ).toBe('Título Un texto con enlace. uno dos');
    expect(markdownPlainText('abcdefghij', 5)).toBe('abcd…');
  });
});
