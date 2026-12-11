// Lectura del texto de un archivo del alumno para hacer tarjetas (docs/TARJETAS_DESDE_ARCHIVOS.md). PDF, Word (.docx),
// presentaciones (.pptx) y texto (.txt y .md). Todo corre en el navegador y el archivo no sale de él. Los lectores de PDF
// y de zip se cargan con import dinámico solo cuando el alumno elige un archivo de ese tipo, así no pesan en el
// JavaScript inicial. Devuelve unidades de texto con su origen (página, diapositiva o párrafo) que el motor
// filePassages convierte en pasajes. Los topes se revisan antes de leer y se avisan con un código que la pantalla
// traduce a español.
import { slideNumber, slideParagraphs, wordParagraphs } from '../../engines/officeXml';
import {
  paragraphsOfText,
  unitsFromNumbered,
  unitsFromParagraphs,
  unitsFromText,
  type TextUnit,
} from '../../engines/filePassages';
import { IMPORT_LIMITS } from './limits';
import type { PdfDeps } from './pdf';
import { ImportError } from './types';

const MB = 1024 * 1024;

export interface FileTextLimits {
  maxBytes: number;
  maxPages: number;
  maxSlides: number;
  /** Texto máximo que se conserva de un PDF */
  maxChars: number;
}

export const FILE_TEXT_LIMITS: FileTextLimits = {
  maxBytes: 25 * MB,
  maxPages: 200,
  maxSlides: 200,
  maxChars: 300_000,
};

export type FileKind = 'pdf' | 'docx' | 'pptx' | 'text';

export type FileTextErrorCode =
  | 'too_large'
  | 'too_many_pages'
  | 'too_many_slides'
  /** Un .doc o un .ppt de antes, que no son zip */
  | 'legacy_office'
  | 'unsupported'
  | 'corrupt'
  /** Un PDF escaneado, sin texto que se pueda seleccionar */
  | 'no_text'
  | 'empty';

export class FileTextError extends Error {
  readonly code: FileTextErrorCode;
  constructor(code: FileTextErrorCode) {
    super(code);
    this.name = 'FileTextError';
    this.code = code;
  }
}

export interface FileText {
  kind: FileKind;
  units: TextUnit[];
  /** El archivo era más largo que el tope y se leyó solo una parte */
  truncated: boolean;
}

const extensionOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';

const isPdf = (bytes: Uint8Array) =>
  bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;

const isZip = (bytes: Uint8Array) =>
  bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

/** Qué es el archivo, por sus primeros bytes y su extensión. Un PDF se reconoce aunque no diga .pdf */
export function kindOfFile(name: string, bytes: Uint8Array): FileKind {
  const extension = extensionOf(name);
  if (isPdf(bytes)) return 'pdf';
  if (extension === 'docx' || extension === 'pptx') {
    if (!isZip(bytes)) throw new FileTextError('corrupt');
    return extension;
  }
  if (extension === 'doc' || extension === 'ppt') throw new FileTextError('legacy_office');
  if (extension === 'txt' || extension === 'md' || extension === 'markdown') return 'text';
  throw new FileTextError('unsupported');
}

/** Lo que el selector de archivos ofrece */
export const FILE_ACCEPT =
  '.pdf,.docx,.pptx,.txt,.md,application/pdf,text/plain,text/markdown,' +
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document,' +
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

const zipLimits = (limits: FileTextLimits) => ({
  ...IMPORT_LIMITS,
  maxUnpackedBytes: limits.maxBytes * 4,
  maxFiles: 5000,
});

async function readPdf(
  bytes: Uint8Array,
  limits: FileTextLimits,
  deps: Partial<PdfDeps>,
): Promise<FileText> {
  const { extractPdfText, PDF_LIMITS, loadPdfjsInBrowser } = await import('./pdf');
  try {
    const read = await extractPdfText(
      bytes,
      { loadPdfjs: deps.loadPdfjs ?? loadPdfjsInBrowser },
      {
        ...PDF_LIMITS,
        maxBytes: limits.maxBytes,
        maxPages: limits.maxPages,
        maxChars: limits.maxChars,
      },
    );
    return {
      kind: 'pdf',
      units: unitsFromNumbered(
        'page',
        read.pageTexts.map((entry) => ({
          number: entry.page,
          paragraphs: paragraphsOfText(entry.text),
        })),
      ),
      truncated: read.truncated,
    };
  } catch (error) {
    if (error instanceof ImportError) {
      // El tamaño ya se revisó antes, así que too_large aquí es por el número de páginas
      if (error.code === 'too_large') throw new FileTextError('too_many_pages');
      if (error.code === 'no_text') throw new FileTextError('no_text');
    }
    throw new FileTextError('corrupt');
  }
}

async function unzip(
  bytes: Uint8Array,
  limits: FileTextLimits,
  wanted: (name: string) => boolean,
): Promise<Record<string, Uint8Array>> {
  const { readZip } = await import('./zip');
  try {
    return readZip(bytes, zipLimits(limits), (info) => wanted(info.name));
  } catch (error) {
    if (error instanceof ImportError && error.code === 'too_large') {
      throw new FileTextError('too_large');
    }
    throw new FileTextError('corrupt');
  }
}

async function readDocx(bytes: Uint8Array, limits: FileTextLimits): Promise<FileText> {
  const entries = await unzip(bytes, limits, (name) => name === 'word/document.xml');
  const document = entries['word/document.xml'];
  if (!document) throw new FileTextError('corrupt');
  return {
    kind: 'docx',
    units: unitsFromParagraphs(wordParagraphs(decodeText(document))),
    truncated: false,
  };
}

async function readPptx(bytes: Uint8Array, limits: FileTextLimits): Promise<FileText> {
  const entries = await unzip(bytes, limits, (name) => slideNumber(name) !== null);
  const slides = Object.entries(entries)
    .map(([name, data]) => ({ number: slideNumber(name) ?? 0, data }))
    .sort((a, b) => a.number - b.number);
  if (slides.length === 0) throw new FileTextError('corrupt');
  if (slides.length > limits.maxSlides) throw new FileTextError('too_many_slides');
  return {
    kind: 'pptx',
    units: unitsFromNumbered(
      'slide',
      slides.map((slide) => ({
        number: slide.number,
        paragraphs: slideParagraphs(decodeText(slide.data)),
      })),
    ),
    truncated: false,
  };
}

/**
 * Lee el texto de un archivo con sus topes. Lanza FileTextError con el motivo si no se puede. Un archivo sin texto
 * también se rechaza, con empty, o con no_text si es un PDF escaneado
 */
export async function readFileText(
  file: { name: string; bytes: Uint8Array },
  options: { limits?: FileTextLimits; pdf?: Partial<PdfDeps> } = {},
): Promise<FileText> {
  const limits = options.limits ?? FILE_TEXT_LIMITS;
  if (file.bytes.length > limits.maxBytes) throw new FileTextError('too_large');
  const kind = kindOfFile(file.name, file.bytes);
  const read =
    kind === 'pdf'
      ? await readPdf(file.bytes, limits, options.pdf ?? {})
      : kind === 'docx'
        ? await readDocx(file.bytes, limits)
        : kind === 'pptx'
          ? await readPptx(file.bytes, limits)
          : { kind, units: unitsFromText(decodeText(file.bytes)), truncated: false };
  if (read.units.length === 0) throw new FileTextError('empty');
  return read;
}

/** El texto que el alumno pega. Mismos pasos que un archivo de texto */
export function pastedText(text: string): FileText {
  const units = unitsFromText(text);
  if (units.length === 0) throw new FileTextError('empty');
  return { kind: 'text', units, truncated: false };
}

/** El nombre del archivo sin su extensión, para nombrar el mazo y la fuente de las tarjetas */
export function titleOfFile(name: string): string {
  const base = name
    .replace(/^.*[\\/]/, '')
    .replace(/\.[a-z0-9]+$/i, '')
    .trim();
  return base === '' ? name.trim() : base;
}
