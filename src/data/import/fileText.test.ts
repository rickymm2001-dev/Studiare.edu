// Lectura de archivos para tarjetas. Los archivos se arman aquí mismo, con texto inventado para la prueba
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  FILE_TEXT_LIMITS,
  FileTextError,
  kindOfFile,
  pastedText,
  readFileText,
  titleOfFile,
} from './fileText';
import { buildDocx, docxParagraph, docxTable } from './testing/fixtures';
import { buildPdf } from './testing/pdf';

// En Node se usa la versión de pdf.js hecha para Node
const pdf = { loadPdfjs: () => import('pdfjs-dist/legacy/build/pdf.mjs') as never };

const enc = (text: string) => new TextEncoder().encode(text);

function buildPptx(slides: readonly (readonly string[])[]): Uint8Array {
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types/>'),
    'ppt/presentation.xml': strToU8('<?xml version="1.0"?><p:presentation/>'),
    'ppt/notesSlides/notesSlide1.xml': strToU8(
      '<p:notes><a:p><a:r><a:t>Notas del orador que no se leen</a:t></a:r></a:p></p:notes>',
    ),
  };
  slides.forEach((paragraphs, index) => {
    files[`ppt/slides/slide${index + 1}.xml`] = strToU8(
      `<p:sld><p:cSld><p:spTree><p:sp><p:txBody>${paragraphs
        .map((text) => `<a:p><a:r><a:t>${text}</a:t></a:r></a:p>`)
        .join('')}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
    );
  });
  return zipSync(files);
}

const codeOf = async (action: () => Promise<unknown>) => {
  try {
    await action();
  } catch (error) {
    return error instanceof FileTextError ? error.code : 'otro';
  }
  return 'ok';
};

describe('qué tipo de archivo es', () => {
  it('reconoce PDF por sus bytes, Office por su extensión y texto por su extensión', () => {
    expect(kindOfFile('sin-extension', buildPdf([['Hola']]))).toBe('pdf');
    expect(kindOfFile('Tema.DOCX', buildDocx(docxParagraph('x')))).toBe('docx');
    expect(kindOfFile('clase.pptx', buildPptx([['x']]))).toBe('pptx');
    expect(kindOfFile('notas.md', enc('x'))).toBe('text');
    expect(kindOfFile('notas.txt', enc('x'))).toBe('text');
  });

  it('rechaza con su motivo los de Office de antes, los que no conoce y un .docx que no es zip', () => {
    expect(() => kindOfFile('viejo.doc', enc('x'))).toThrow(FileTextError);
    expect(() => kindOfFile('viejo.ppt', enc('x'))).toThrow('legacy_office');
    expect(() => kindOfFile('foto.jpg', enc('x'))).toThrow('unsupported');
    expect(() => kindOfFile('falso.docx', enc('no es zip'))).toThrow('corrupt');
  });
});

describe('leer el texto', () => {
  it('un PDF da sus párrafos con el número de página', async () => {
    const read = await readFileText(
      {
        name: 'bioquimica.pdf',
        bytes: buildPdf([
          ['La glucolisis ocurre en el citosol.'],
          ['Produce dos moleculas de ATP.'],
        ]),
      },
      { pdf },
    );
    expect(read.kind).toBe('pdf');
    expect(read.units).toEqual([
      { kind: 'page', number: 1, text: 'La glucolisis ocurre en el citosol.' },
      { kind: 'page', number: 2, text: 'Produce dos moleculas de ATP.' },
    ]);
  });

  it('un PDF escaneado o con demasiadas páginas se rechaza con su motivo', async () => {
    expect(
      await codeOf(() => readFileText({ name: 'a.pdf', bytes: buildPdf([[]]) }, { pdf })),
    ).toBe('no_text');
    const two = buildPdf([['Primera pagina con texto'], ['Segunda pagina con texto']]);
    expect(
      await codeOf(() =>
        readFileText(
          { name: 'a.pdf', bytes: two },
          { pdf, limits: { ...FILE_TEXT_LIMITS, maxPages: 1 } },
        ),
      ),
    ).toBe('too_many_pages');
  });

  it('un Word da sus párrafos, también los de sus tablas, numerados', async () => {
    const bytes = buildDocx(
      docxParagraph('Metabolismo', 'Heading1') +
        docxParagraph([
          { text: 'La insulina ' },
          { text: 'baja', bold: true },
          { text: ' la glucosa.' },
        ]) +
        docxTable([['Hormona', 'Efecto']]),
    );
    const read = await readFileText({ name: 'tema.docx', bytes });
    expect(read.units.map((unit) => [unit.kind, unit.number, unit.text])).toEqual([
      ['paragraph', 1, 'Metabolismo'],
      ['paragraph', 2, 'La insulina baja la glucosa.'],
      ['paragraph', 3, 'Hormona'],
      ['paragraph', 4, 'Efecto'],
    ]);
  });

  it('una presentación da el texto de cada diapositiva en orden y sin las notas', async () => {
    const slides = Array.from({ length: 11 }, (_unused, index) => [`Diapositiva ${index + 1}`]);
    const read = await readFileText({ name: 'clase.pptx', bytes: buildPptx(slides) });
    expect(read.units.map((unit) => unit.number)).toEqual(
      Array.from({ length: 11 }, (_unused, index) => index + 1),
    );
    expect(read.units.every((unit) => unit.kind === 'slide')).toBe(true);
    expect(read.units.some((unit) => unit.text.includes('Notas del orador'))).toBe(false);
  });

  it('respeta el tope de diapositivas y el de tamaño', async () => {
    const bytes = buildPptx([['Uno'], ['Dos'], ['Tres']]);
    expect(
      await codeOf(() =>
        readFileText({ name: 'c.pptx', bytes }, { limits: { ...FILE_TEXT_LIMITS, maxSlides: 2 } }),
      ),
    ).toBe('too_many_slides');
    expect(
      await codeOf(() =>
        readFileText({ name: 'c.pptx', bytes }, { limits: { ...FILE_TEXT_LIMITS, maxBytes: 10 } }),
      ),
    ).toBe('too_large');
  });

  it('un zip dañado con extensión de Word se rechaza como dañado', async () => {
    const broken = buildDocx(docxParagraph('x')).subarray(0, 40);
    expect(await codeOf(() => readFileText({ name: 'roto.docx', bytes: broken }))).toBe('corrupt');
  });

  it('un texto o un Markdown se parte en párrafos, y uno vacío se rechaza', async () => {
    const read = await readFileText({
      name: 'apuntes.md',
      bytes: enc('# Tema\n\nPrimer párrafo\ncon dos renglones.\n\nSegundo.'),
    });
    expect(read.units.map((unit) => unit.text)).toEqual([
      '# Tema',
      'Primer párrafo con dos renglones.',
      'Segundo.',
    ]);
    expect(await codeOf(() => readFileText({ name: 'vacio.txt', bytes: enc(' \n\n ') }))).toBe(
      'empty',
    );
  });
});

describe('texto pegado y nombre del archivo', () => {
  it('el texto pegado sigue los mismos pasos', () => {
    expect(pastedText('Uno\n\nDos').units).toHaveLength(2);
    expect(() => pastedText('   ')).toThrow('empty');
  });

  it('quita la extensión y la carpeta del nombre', () => {
    expect(titleOfFile('Bioquímica tema 3.pdf')).toBe('Bioquímica tema 3');
    expect(titleOfFile('C:\\fakepath\\clase.pptx')).toBe('clase');
    expect(titleOfFile('.pdf')).toBe('.pdf');
  });
});
