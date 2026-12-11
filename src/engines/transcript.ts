// Transcripción de una clase (docs/TRANSCRIPCION.md). Funciones puras, sin React ni Dexie. Lee archivos de subtítulos
// VTT y SRT, o texto pegado, y los deja como segmentos { start, end, text } en segundos. También busca dentro de la
// transcripción y dice qué segmento suena en un segundo dado. La base vuelve a validar todo al guardar
// (lesson_transcript_clean en la migración 20270106000001), con los mismos topes de aquí

/** Los topes que la base también exige */
export const TRANSCRIPT_LIMITS = {
  /** Segmentos por parte del video */
  maxSegments: 4000,
  /** Caracteres de un segmento, ya sin espacios de sobra */
  maxSegmentChars: 500,
  /** Un segundo más allá de esto no es de una clase. Son 24 horas */
  maxSeconds: 86_400,
  /** Lo más que se lee de un archivo o de un texto pegado, en caracteres */
  maxInputChars: 3_000_000,
  /** Lo más corto que se busca */
  minQueryChars: 2,
} as const;

export interface TranscriptCue {
  /** Segundos dentro de la parte */
  start: number;
  end: number;
  text: string;
}

export type TranscriptFormat = 'vtt' | 'srt' | 'text';

export type TranscriptParseError =
  /** No quedó ningún segmento con texto */
  | 'empty'
  /** Pasa del tope de segmentos */
  | 'too_many'
  /** Pasa del tope de caracteres */
  | 'too_large';

export type TranscriptParseResult =
  | {
      ok: true;
      format: TranscriptFormat;
      cues: TranscriptCue[];
      /** Bloques que se descartaron por no tener texto o por un tiempo que no se entiende */
      skipped: number;
    }
  | { ok: false; error: TranscriptParseError };

// -------------------------------------------------------------------------------------------- Tiempos

/**
 * Un tiempo de subtítulo a segundos. Acepta 01:02:03.456, 01:02:03,456, 1:02:03, 02:03.456 y 02:03. La fracción
 * puede traer de 1 a 3 cifras. Devuelve null si no se entiende o pasa del tope
 */
export function parseTimestamp(raw: string): number | null {
  const match = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(raw.trim());
  if (!match) return null;
  const hours = Number(match[1] ?? '0');
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (minutes > 59 || seconds > 59) return null;
  const fraction = match[4] ? Number(match[4].padEnd(3, '0')) / 1000 : 0;
  const total = hours * 3600 + minutes * 60 + seconds + fraction;
  return total <= TRANSCRIPT_LIMITS.maxSeconds ? roundMs(total) : null;
}

/** A milésimas, como lo guarda la base */
export function roundMs(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

// -------------------------------------------------------------------------------------------- Texto

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '',
  '&gt;': '',
  '&nbsp;': ' ',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&lrm;': '',
  '&rlm;': '',
};

/**
 * El texto de un subtítulo como texto plano. Quita etiquetas (<v Ana>, <i>, <c.amarillo>, <00:01.000>), las
 * marcas de posición de SRT ({\an8}), las entidades más comunes y los signos < y >, y deja un solo espacio entre
 * palabras. Lo que queda nunca es HTML
 */
export function plainCueText(raw: string): string {
  return raw
    .replace(/<(?:\/?[a-zA-Z][^<>\n]*|\d[\d:.]*)>/g, ' ')
    .replace(/\{\\[^}\n]*\}/g, '')
    .replace(
      /&(?:amp|lt|gt|nbsp|quot|#39|apos|lrm|rlm);/gi,
      (entity) => ENTITIES[entity.toLowerCase()] ?? '',
    )
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parte un texto largo en trozos del tope, en un espacio si se puede, y reparte el tiempo según el largo de cada
 * trozo. Así ningún segmento pasa de maxSegmentChars y nada del texto se pierde
 */
export function splitLongCue(
  cue: TranscriptCue,
  max: number = TRANSCRIPT_LIMITS.maxSegmentChars,
): TranscriptCue[] {
  if (cue.text.length <= max) return [cue];
  const pieces: string[] = [];
  let rest = cue.text;
  while (rest.length > max) {
    const space = rest.lastIndexOf(' ', max);
    const cut = space > max / 2 ? space : max;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest !== '') pieces.push(rest);
  const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const span = Math.max(0, cue.end - cue.start);
  const out: TranscriptCue[] = [];
  let at = cue.start;
  pieces.forEach((piece, index) => {
    const end = index === pieces.length - 1 ? cue.end : roundMs(at + (span * piece.length) / total);
    out.push({ start: roundMs(at), end: Math.max(roundMs(at), end), text: piece });
    at = end;
  });
  return out;
}

/** BOM fuera, saltos de línea de Windows y de Mac viejo a \n */
function normalizeInput(raw: string): string {
  return raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

const TIMING = /^\s*(\S+)\s*-->\s*(\S+)(?:\s+.*)?$/;

/** Si el texto tiene renglones de tiempo de subtítulo */
function looksLikeCues(text: string): boolean {
  return text.split('\n').some((line) => line.includes('-->') && TIMING.test(line));
}

/** Ordena por inicio sin cambiar el orden de los que empiezan igual */
function sortCues(cues: TranscriptCue[]): TranscriptCue[] {
  return cues
    .map((cue, index) => ({ cue, index }))
    .sort((a, b) => a.cue.start - b.cue.start || a.index - b.index)
    .map(({ cue }) => cue);
}

function finish(
  format: TranscriptFormat,
  cues: TranscriptCue[],
  skipped: number,
): TranscriptParseResult {
  const split = sortCues(cues).flatMap((cue) => splitLongCue(cue));
  if (split.length === 0) return { ok: false, error: 'empty' };
  if (split.length > TRANSCRIPT_LIMITS.maxSegments) return { ok: false, error: 'too_many' };
  return { ok: true, format, cues: split, skipped };
}

// -------------------------------------------------------------------------------------------- VTT y SRT

/**
 * Lee VTT o SRT. Cada bloque separado por un renglón en blanco es un subtítulo. El renglón con --> trae el tiempo y
 * lo que va antes (el número de SRT o el id de VTT) se ignora. Los renglones de texto de un mismo subtítulo se unen
 * con un espacio. Las posiciones que siguen al tiempo (align:start, line:90%) se ignoran. WEBVTT, NOTE, STYLE y
 * REGION no tienen tiempo y no cuentan. Un subtítulo sin texto o con un tiempo que no se entiende se descarta
 */
function parseCueBlocks(text: string): { cues: TranscriptCue[]; skipped: number } {
  const cues: TranscriptCue[] = [];
  let skipped = 0;
  for (const block of text.split(/\n[ \t]*\n/)) {
    const lines = block.split('\n');
    const timingAt = lines.findIndex((line) => line.includes('-->'));
    if (timingAt < 0) continue;
    const timing = TIMING.exec(lines[timingAt] ?? '');
    const start = timing ? parseTimestamp(timing[1] ?? '') : null;
    const end = timing ? parseTimestamp(timing[2] ?? '') : null;
    const body = plainCueText(lines.slice(timingAt + 1).join('\n'));
    if (start === null || end === null || body === '') {
      skipped += 1;
      continue;
    }
    cues.push({ start, end: Math.max(start, end), text: body });
  }
  return { cues, skipped };
}

// -------------------------------------------------------------------------------------------- Texto pegado

/** Un minuto al inicio de un renglón pegado, 0:15, [00:15], (1:02:03) o 00:15 - */
const LEADING_TIME = /^[[(]?((?:\d{1,3}:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)[\])]?\s*[-–—:]?\s*/;

/** Cuánto se tarda en decir un texto, a unos 15 caracteres por segundo, con un mínimo de 2 segundos */
const speakSeconds = (text: string): number => Math.max(2, Math.round(text.length / 15));

/**
 * Texto pegado sin tiempos de subtítulo. Cada renglón con texto es un segmento. Un renglón que empieza con un minuto
 * lo usa como inicio. Uno sin minuto empieza donde terminó el anterior, así el instructor ve el orden y corrige los
 * minutos después. El fin de cada uno es el inicio del siguiente, y el del último se estima por su largo
 */
function parsePlainLines(text: string): { cues: TranscriptCue[]; skipped: number } {
  const rows: { start: number | null; text: string }[] = [];
  for (const line of text.split('\n')) {
    const match = LEADING_TIME.exec(line.trim());
    const time = match ? parseTimestamp(match[1] ?? '') : null;
    const body = plainCueText(match && time !== null ? line.trim().slice(match[0].length) : line);
    if (body === '') continue;
    rows.push({ start: time, text: body });
  }
  // El inicio del siguiente renglón con minuto, de atrás hacia adelante, para no buscarlo en cada renglón
  const following: (number | null)[] = new Array<number | null>(rows.length).fill(null);
  for (let index = rows.length - 2; index >= 0; index -= 1) {
    following[index] = rows[index + 1]?.start ?? following[index + 1] ?? null;
  }
  const cues: TranscriptCue[] = [];
  let at = 0;
  rows.forEach((row, index) => {
    const start = Math.min(row.start ?? at, TRANSCRIPT_LIMITS.maxSeconds);
    // El siguiente renglón con minuto pone el límite. Si es justo el que sigue, el fin es su inicio
    const next = rows[index + 1];
    const limit = following[index] ?? null;
    let end = start + speakSeconds(row.text);
    if (limit !== null && limit >= start) end = Math.min(end, limit);
    if (next !== undefined && next.start !== null && next.start >= start) end = next.start;
    end = Math.min(Math.max(start, end), TRANSCRIPT_LIMITS.maxSeconds);
    cues.push({ start: roundMs(start), end: roundMs(end), text: row.text });
    at = end;
  });
  return { cues, skipped: 0 };
}

// -------------------------------------------------------------------------------------------- Entrada

/**
 * Lee un archivo de subtítulos o un texto pegado. Con format dado se respeta. Sin él se decide solo, VTT si empieza
 * con WEBVTT, SRT si trae renglones con --> y texto pegado si no
 */
export function parseTranscript(raw: string, format?: TranscriptFormat): TranscriptParseResult {
  if (raw.length > TRANSCRIPT_LIMITS.maxInputChars) return { ok: false, error: 'too_large' };
  const text = normalizeInput(raw);
  const detected: TranscriptFormat =
    format ?? (/^\s*WEBVTT/.test(text) ? 'vtt' : looksLikeCues(text) ? 'srt' : 'text');
  const { cues, skipped } = detected === 'text' ? parsePlainLines(text) : parseCueBlocks(text);
  return finish(detected, cues, skipped);
}

/** El formato que sugiere el nombre de un archivo */
export function formatFromFileName(name: string): TranscriptFormat | undefined {
  const lower = name.toLowerCase();
  if (lower.endsWith('.vtt')) return 'vtt';
  if (lower.endsWith('.srt')) return 'srt';
  if (lower.endsWith('.txt')) return 'text';
  return undefined;
}

// -------------------------------------------------------------------------------------------- Validación

export type CueProblem = 'empty_text' | 'too_long' | 'bad_time' | 'out_of_order' | 'has_html';

/**
 * El primer problema de una lista de segmentos, con su posición, o null si la base la aceptaría. Es la misma
 * revisión que hace lesson_transcript_clean en el servidor
 */
export function findCueProblem(
  cues: readonly TranscriptCue[],
):
  { index: number; problem: CueProblem } | { index: -1; problem: 'none_left' | 'too_many' } | null {
  if (cues.length === 0) return { index: -1, problem: 'none_left' };
  if (cues.length > TRANSCRIPT_LIMITS.maxSegments) return { index: -1, problem: 'too_many' };
  let previous = 0;
  for (const [index, cue] of cues.entries()) {
    const text = cue.text.replace(/\s+/g, ' ').trim();
    if (text === '') return { index, problem: 'empty_text' };
    if (text.length > TRANSCRIPT_LIMITS.maxSegmentChars) return { index, problem: 'too_long' };
    if (/[<>]/.test(text)) return { index, problem: 'has_html' };
    if (
      !Number.isFinite(cue.start) ||
      !Number.isFinite(cue.end) ||
      cue.start < 0 ||
      cue.end < cue.start ||
      cue.end > TRANSCRIPT_LIMITS.maxSeconds
    ) {
      return { index, problem: 'bad_time' };
    }
    if (cue.start < previous) return { index, problem: 'out_of_order' };
    previous = cue.start;
  }
  return null;
}

/** Los segmentos listos para la base. Texto sin espacios de sobra, tiempos a milésimas y en orden */
export function cleanCues(cues: readonly TranscriptCue[]): TranscriptCue[] {
  return sortCues(
    cues.map((cue) => ({
      start: roundMs(cue.start),
      end: roundMs(Math.max(cue.start, cue.end)),
      text: cue.text.replace(/\s+/g, ' ').trim(),
    })),
  );
}

// -------------------------------------------------------------------------------------------- Lectura del alumno

/**
 * El segmento que suena en ese segundo. Es el último que ya empezó, si no ha terminado o si el siguiente todavía
 * no empieza (los huecos entre subtítulos se quedan en el anterior). -1 antes del primero o lejos del último
 */
export function segmentAt(
  cues: readonly Pick<TranscriptCue, 'start' | 'end'>[],
  seconds: number,
): number {
  if (!Number.isFinite(seconds) || cues.length === 0) return -1;
  let low = 0;
  let high = cues.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const cue = cues[mid];
    if (cue && cue.start <= seconds) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (found < 0) return -1;
  const cue = cues[found];
  const next = cues[found + 1];
  if (!cue) return -1;
  if (seconds < cue.end || next !== undefined) return found;
  // Después del último solo cuenta un poco, por si el video sigue sin voz
  return seconds <= cue.end + 5 ? found : -1;
}

/**
 * El texto para buscar, del mismo largo que el original para poder marcar lo encontrado. En minúsculas y sin
 * acentos, así «riñon» encuentra «Riñón»
 */
export function foldForSearch(text: string): string {
  let out = '';
  for (const char of text) {
    const folded = char.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    out += folded.length === char.length ? folded : char;
  }
  return out;
}

/** Los índices de los segmentos que traen la búsqueda. Vacío si la búsqueda es muy corta */
export function searchCues(cues: readonly Pick<TranscriptCue, 'text'>[], query: string): number[] {
  const needle = foldForSearch(query.replace(/\s+/g, ' ').trim());
  if (needle.length < TRANSCRIPT_LIMITS.minQueryChars) return [];
  const hits: number[] = [];
  cues.forEach((cue, index) => {
    if (foldForSearch(cue.text).includes(needle)) hits.push(index);
  });
  return hits;
}

/** Los tramos de un texto que coinciden con la búsqueda, para marcarlos. Sin búsqueda es un solo tramo sin marca */
export function highlightParts(text: string, query: string): { text: string; match: boolean }[] {
  const needle = foldForSearch(query.replace(/\s+/g, ' ').trim());
  if (needle.length < TRANSCRIPT_LIMITS.minQueryChars) return [{ text, match: false }];
  const haystack = foldForSearch(text);
  const parts: { text: string; match: boolean }[] = [];
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) break;
    if (at > from) parts.push({ text: text.slice(from, at), match: false });
    parts.push({ text: text.slice(at, at + needle.length), match: true });
    from = at + needle.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), match: false });
  return parts.length > 0 ? parts : [{ text, match: false }];
}
