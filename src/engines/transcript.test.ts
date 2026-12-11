import { describe, expect, it } from 'vitest';
import {
  cleanCues,
  findCueProblem,
  foldForSearch,
  formatFromFileName,
  highlightParts,
  parseTimestamp,
  parseTranscript,
  plainCueText,
  searchCues,
  segmentAt,
  splitLongCue,
  TRANSCRIPT_LIMITS,
} from './transcript';

// Todo el texto es de relleno, de prueba
describe('parseTimestamp', () => {
  it('lee horas, minutos, segundos y milésimas con punto o coma', () => {
    expect(parseTimestamp('00:00:01.500')).toBe(1.5);
    expect(parseTimestamp('01:02:03,456')).toBe(3723.456);
    expect(parseTimestamp('1:02:03')).toBe(3723);
    expect(parseTimestamp('02:03.4')).toBe(123.4);
    expect(parseTimestamp('2:03')).toBe(123);
  });

  it('rechaza lo que no es un tiempo o pasa del tope', () => {
    expect(parseTimestamp('abc')).toBeNull();
    expect(parseTimestamp('00:61:00')).toBeNull();
    expect(parseTimestamp('25:00:01')).toBeNull();
    expect(parseTimestamp('')).toBeNull();
  });
});

describe('plainCueText', () => {
  it('quita etiquetas, marcas de posición y entidades, y deja texto plano', () => {
    expect(plainCueText('<v Ana>Hola</v> <i>mundo</i>')).toBe('Hola mundo');
    expect(plainCueText('{\\an8}Arriba <c.amarillo>texto</c>')).toBe('Arriba texto');
    expect(plainCueText('a &amp; b &lt;script&gt; &nbsp;c')).toBe('a & b script c');
    expect(plainCueText('<00:00:01.000>con <b>tiempo</b>')).toBe('con tiempo');
    expect(plainCueText('signos < sueltos >')).toBe('signos sueltos');
  });
});

describe('parseTranscript con VTT', () => {
  it('lee un VTT con BOM, CRLF, ids, posiciones, NOTE y varias líneas por subtítulo', () => {
    const vtt =
      '﻿WEBVTT\r\nKind: captions\r\n\r\nNOTE una nota\r\nque no cuenta\r\n\r\n' +
      'uno\r\n00:00:01.000 --> 00:00:03.500 align:start line:90%\r\n<v Profe>Primera línea\r\nsegunda línea</v>\r\n\r\n' +
      '00:00:04.000 --> 00:00:06.000\r\n<i>Otra</i>\r\n';
    const result = parseTranscript(vtt);
    expect(result).toEqual({
      ok: true,
      format: 'vtt',
      skipped: 0,
      cues: [
        { start: 1, end: 3.5, text: 'Primera línea segunda línea' },
        { start: 4, end: 6, text: 'Otra' },
      ],
    });
  });

  it('descarta subtítulos vacíos o con tiempo roto y los cuenta', () => {
    const vtt =
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<i></i>\n\n' +
      'xx --> 00:00:03.000\nRoto\n\n00:00:05.000 --> 00:00:06.000\nBueno\n';
    const result = parseTranscript(vtt);
    expect(result.ok && result.cues).toEqual([{ start: 5, end: 6, text: 'Bueno' }]);
    expect(result.ok && result.skipped).toBe(2);
  });

  it('ordena por inicio y corrige un fin antes del inicio', () => {
    const vtt = 'WEBVTT\n\n00:00:09.000 --> 00:00:08.000\nB\n\n00:00:01.000 --> 00:00:02.000\nA\n';
    const result = parseTranscript(vtt);
    expect(result.ok && result.cues).toEqual([
      { start: 1, end: 2, text: 'A' },
      { start: 9, end: 9, text: 'B' },
    ]);
  });
});

describe('parseTranscript con SRT', () => {
  it('lee un SRT con números, coma en las milésimas y etiquetas', () => {
    const srt =
      '1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hola</i>\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,000\r\nDos\r\nlíneas\r\n';
    const result = parseTranscript(srt);
    expect(result).toEqual({
      ok: true,
      format: 'srt',
      skipped: 0,
      cues: [
        { start: 1, end: 2.5, text: 'Hola' },
        { start: 60, end: 62, text: 'Dos líneas' },
      ],
    });
  });

  it('sin subtítulos con texto es vacío', () => {
    expect(parseTranscript('1\n00:00:01,000 --> 00:00:02,000\n\n')).toEqual({
      ok: false,
      error: 'empty',
    });
    expect(parseTranscript('')).toEqual({ ok: false, error: 'empty' });
  });
});

describe('parseTranscript con texto pegado', () => {
  it('usa el minuto al inicio de cada renglón y el siguiente para el fin', () => {
    const result = parseTranscript('0:05 Primero\n[00:10] Segundo\n(1:00) - Tercero\n');
    expect(result.ok && result.format).toBe('text');
    expect(result.ok && result.cues).toEqual([
      { start: 5, end: 10, text: 'Primero' },
      { start: 10, end: 60, text: 'Segundo' },
      { start: 60, end: 62, text: 'Tercero' },
    ]);
  });

  it('sin minutos los renglones van seguidos, en orden', () => {
    const result = parseTranscript('Uno\n\nDos');
    expect(result.ok && result.cues).toEqual([
      { start: 0, end: 2, text: 'Uno' },
      { start: 2, end: 4, text: 'Dos' },
    ]);
  });

  it('respeta el formato pedido', () => {
    const result = parseTranscript('00:00:01.000 --> 00:00:02.000', 'text');
    expect(result.ok && result.format).toBe('text');
  });
});

describe('topes', () => {
  it('parte un segmento largo sin perder texto y reparte el tiempo', () => {
    const long = Array.from({ length: 120 }, (_, i) => `palabra${String(i)}`).join(' ');
    const pieces = splitLongCue({ start: 10, end: 20, text: long });
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((piece) => piece.text.length <= TRANSCRIPT_LIMITS.maxSegmentChars)).toBe(
      true,
    );
    expect(pieces.map((piece) => piece.text).join(' ')).toBe(long);
    expect(pieces[0]?.start).toBe(10);
    expect(pieces.at(-1)?.end).toBe(20);
  });

  it('más segmentos del tope es too_many y un texto enorme es too_large', () => {
    const many = Array.from(
      { length: TRANSCRIPT_LIMITS.maxSegments + 1 },
      (_, i) => `Renglón ${String(i)}`,
    ).join('\n');
    expect(parseTranscript(many)).toEqual({ ok: false, error: 'too_many' });
    expect(parseTranscript('a'.repeat(TRANSCRIPT_LIMITS.maxInputChars + 1))).toEqual({
      ok: false,
      error: 'too_large',
    });
  });
});

describe('findCueProblem y cleanCues', () => {
  const ok = { start: 1, end: 2, text: 'Bien' };
  it('acepta una lista bien hecha', () => {
    expect(findCueProblem([ok, { start: 2, end: 3, text: 'Otro' }])).toBeNull();
  });
  it('señala el primer problema con su lugar', () => {
    expect(findCueProblem([])).toEqual({ index: -1, problem: 'none_left' });
    expect(findCueProblem([ok, { ...ok, text: '  ' }])).toEqual({
      index: 1,
      problem: 'empty_text',
    });
    expect(findCueProblem([{ ...ok, text: 'x'.repeat(501) }])).toEqual({
      index: 0,
      problem: 'too_long',
    });
    expect(findCueProblem([{ ...ok, text: '<b>' }])).toEqual({ index: 0, problem: 'has_html' });
    expect(findCueProblem([{ ...ok, end: 0 }])).toEqual({ index: 0, problem: 'bad_time' });
    expect(findCueProblem([{ ...ok, start: Number.NaN }])).toEqual({
      index: 0,
      problem: 'bad_time',
    });
    expect(findCueProblem([{ start: 5, end: 6, text: 'a' }, ok])).toEqual({
      index: 1,
      problem: 'out_of_order',
    });
  });
  it('limpia espacios, redondea y ordena', () => {
    expect(cleanCues([{ start: 5.12345, end: 4, text: ' b  c ' }, ok])).toEqual([
      ok,
      { start: 5.123, end: 5.123, text: 'b c' },
    ]);
  });
});

describe('segmentAt', () => {
  const cues = [
    { start: 1, end: 3 },
    { start: 5, end: 8 },
    { start: 8, end: 10 },
  ];
  it('encuentra el que suena, con los huecos en el anterior', () => {
    expect(segmentAt(cues, 0)).toBe(-1);
    expect(segmentAt(cues, 1)).toBe(0);
    expect(segmentAt(cues, 4)).toBe(0);
    expect(segmentAt(cues, 8)).toBe(2);
    expect(segmentAt(cues, 12)).toBe(2);
    expect(segmentAt(cues, 30)).toBe(-1);
    expect(segmentAt([], 3)).toBe(-1);
    expect(segmentAt(cues, Number.NaN)).toBe(-1);
  });
});

describe('búsqueda', () => {
  const cues = [{ text: 'El Riñón filtra' }, { text: 'La nefrona' }, { text: 'riñon y vejiga' }];
  it('ignora mayúsculas, acentos y la tilde de la eñe, y pide dos letras', () => {
    expect(searchCues(cues, 'RIÑON')).toEqual([0, 2]);
    expect(searchCues(cues, 'rinon')).toEqual([0, 2]);
    expect(searchCues(cues, 'n')).toEqual([]);
    expect(foldForSearch('Árbol')).toBe('arbol');
    expect(foldForSearch('Árbol')).toHaveLength('Árbol'.length);
  });
  it('marca lo encontrado conservando el texto original', () => {
    expect(highlightParts('El Riñón y el riñon', 'riñon')).toEqual([
      { text: 'El ', match: false },
      { text: 'Riñón', match: true },
      { text: ' y el ', match: false },
      { text: 'riñon', match: true },
    ]);
    expect(highlightParts('Nada', '')).toEqual([{ text: 'Nada', match: false }]);
  });
});

describe('formatFromFileName', () => {
  it('reconoce la extensión', () => {
    expect(formatFromFileName('Clase.VTT')).toBe('vtt');
    expect(formatFromFileName('clase.srt')).toBe('srt');
    expect(formatFromFileName('clase.txt')).toBe('text');
    expect(formatFromFileName('clase.doc')).toBeUndefined();
  });
});
