// Pruebas de la importación de alumnos de M2 con datos sintéticos. No hay datos de nadie. Los correos son de
// example.com y todo lo que se escribe va a carpetas temporales fuera del repo
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { CatalogOutput, MappingFile } from '../content/legacy-schema.ts';
import { emptyTables } from '../content/legacy-schema.ts';
import { assertOutsideRepo, main } from './cli.ts';
import { buildCourseIndex, normalizeTitle, parseCourseIndex } from './course-index.ts';
import {
  compareWithServer,
  isAllowedSupabaseUrl,
  loadPlan,
  verifyLoad,
  type ExistingUser,
  type GrantState,
  type ImportClient,
} from './load.ts';
import {
  DEFAULT_STARTS_AT,
  addMonths,
  buildPlan,
  parseLegacyDate,
  type ImportPlan,
} from './plan.ts';
import {
  cleanCell,
  extractEnrolments,
  extractStudents,
  normalizeHeader,
  readTable,
} from './reader.ts';
import { safeLine, summaryLines } from './report.ts';
import { DEFAULT_COLUMN_MAP, ImportError, type CourseIndex } from './schema.ts';
import { generateSynthetic } from './synthetic.ts';
import { isValidEmail, normalizeEmail, validateStudents } from './validate.ts';
import { parseStart } from './cli.ts';

const FIXTURES = resolve(import.meta.dirname, '..', '..', 'tests', 'fixtures', 'student-import');
const fixture = (name: string): string => join(FIXTURES, name);

const tmp: string[] = [];
function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'm2-import-'));
  tmp.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tmp.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fixturePlan(): ImportPlan {
  const index = parseCourseIndex(JSON.parse(readFileSync(fixture('indice-cursos.json'), 'utf8')));
  const students = validateStudents(
    extractStudents(
      readTable(readFileSync(fixture('alumnos.csv'), 'utf8'), 'alumnos.csv'),
      DEFAULT_COLUMN_MAP,
    ),
  );
  const enrolments = extractEnrolments(
    readTable(readFileSync(fixture('inscripciones.json'), 'utf8'), 'inscripciones.json'),
    DEFAULT_COLUMN_MAP,
  );
  return buildPlan({ students, enrolments, index });
}

/** Índice de 60 cursos para el generador. Los cursos 7 y 13 quedan pendientes y el 20 da un bloque */
function bigIndex(): CourseIndex {
  const courses: CourseIndex['courses'] = [];
  for (let cid = 1; cid <= 60; cid += 1) {
    const pending = cid === 7 || cid === 13;
    courses.push({
      cid: String(cid),
      title: `Curso sintético ${cid}`,
      status: pending ? 'pending' : 'mapped',
      reason: pending ? 'Dudoso' : null,
      grants: pending
        ? []
        : cid === 20
          ? [{ scope: 'block', key: 'block:materia/bloque-20' }]
          : [{ scope: 'lesson', key: `lesson:c${cid}` }],
      note: null,
    });
  }
  return { version: 1, source: { catalogSha256: 'x', mappingSha256: 'x' }, courses };
}

function synthPlan(
  format: 'csv' | 'json',
  seed?: number,
): { plan: ImportPlan; gen: ReturnType<typeof generateSynthetic> } {
  const gen = generateSynthetic(bigIndex(), { format, ...(seed !== undefined ? { seed } : {}) });
  const students = validateStudents(
    extractStudents(readTable(gen.studentsText, gen.studentsFile), DEFAULT_COLUMN_MAP),
  );
  const enrolments = extractEnrolments(
    readTable(gen.enrolmentsText, gen.enrolmentsFile),
    DEFAULT_COLUMN_MAP,
  );
  return { plan: buildPlan({ students, enrolments, index: bigIndex() }), gen };
}

describe('lector', () => {
  it('lee CSV con BOM, punto y coma, comillas, comillas dobles y saltos de línea dentro de una celda', () => {
    const text =
      '﻿Id Usuario;Nombre;Email\r\n1;"Ana, la ""Primera""\ndos líneas";ana@example.com\r\n\r\n2;Beto;beto@example.com';
    const table = readTable(text, 'a.csv');
    expect(table.headers).toEqual(['id usuario', 'nombre', 'email']);
    expect(table.records).toHaveLength(2);
    expect(table.records[0]?.cells[1]).toBe('Ana, la "Primera" dos líneas');
    expect(table.records[0]?.line).toBe(2);
    expect(table.records[1]?.line).toBe(5);
  });

  it('detecta coma, tabulador y barra vertical, y respeta el separador configurado', () => {
    expect(readTable('a,b\n1,2', 'x.csv').headers).toEqual(['a', 'b']);
    expect(readTable('a\tb\n1\t2', 'x.csv').headers).toEqual(['a', 'b']);
    expect(readTable('a|b\n1|2', 'x.csv').headers).toEqual(['a', 'b']);
    expect(readTable('a;b,c\n1;2,3', 'x.csv', ';').headers).toEqual(['a', 'b,c']);
  });

  it('normaliza encabezados con acentos, mayúsculas y espacios de sobra', () => {
    expect(normalizeHeader('  Correo   Electrónico ')).toBe('correo electronico');
    expect(normalizeHeader('FIRST_NAME')).toBe('first name');
  });

  it('quita HTML de las celdas del panel viejo', () => {
    expect(cleanCell('<a href="x">Ana &amp; Co</a> <img src="f.png">')).toBe('Ana & Co');
  });

  it('lee JSON como lista, o dentro de una propiedad, o con otras llaves', () => {
    expect(readTable('[{"Email":"a@example.com"}]', 'x.json').records).toHaveLength(1);
    expect(
      readTable('{"data":[{"Email":"a@example.com"},{"Email":"b@example.com"}]}', 'x').records,
    ).toHaveLength(2);
    expect(readTable('﻿{"aaData":[{"Email":1}]}', 'x.json').records[0]?.cells[0]).toBe('1');
  });

  it('marca como mal formado el renglón con celdas de más', () => {
    const table = readTable('a;b\n1;2;3\n4;5', 'x.csv');
    expect(table.records.map((r) => r.malformed)).toEqual([true, false]);
  });

  it('los errores no citan valores del archivo', () => {
    const secret = 'secreto.persona@example.com';
    for (const run of [
      () => readTable(`a;b\n"${secret};2`, 'x.csv'),
      () => readTable(`{"a": "${secret}" "b"}`, 'x.json'),
      () => extractStudents(readTable(`Nombre\n${secret}`, 'x.csv'), DEFAULT_COLUMN_MAP),
    ]) {
      let message = '';
      try {
        run();
      } catch (error) {
        expect(error).toBeInstanceOf(ImportError);
        message = (error as Error).message;
      }
      expect(message).not.toBe('');
      expect(message).not.toContain(secret);
      expect(message).not.toContain('@');
    }
  });

  it('pide ajustar el mapeo cuando falta una columna, con cuántas columnas vio y sin citar encabezados', () => {
    let message = '';
    let detail = '';
    try {
      extractEnrolments(readTable('Foo;Bar\n1;2', 'x.csv'), DEFAULT_COLUMN_MAP);
    } catch (error) {
      message = (error as ImportError).message;
      detail = (error as ImportError).detail ?? '';
    }
    expect(message).toContain('2 columnas');
    expect(message).not.toMatch(/foo|bar/i);
    // El detalle con los encabezados queda para el archivo de la carpeta de salida
    expect(detail).toContain('foo');
  });

  it('toma el correo antes de limpiar el HTML', () => {
    expect(normalizeEmail('Ana Prueba <Ana@Example.com>')).toBe('ana@example.com');
    const rows = extractStudents(
      readTable('Nombre;Correo\nAna <b>Prueba</b>;Ana Prueba <ana@example.com>', 'x.csv'),
      DEFAULT_COLUMN_MAP,
    );
    expect(normalizeEmail(rows[0]?.email ?? '')).toBe('ana@example.com');
  });

  it('el mapeo de columnas permite otros encabezados sin tocar el código', () => {
    const map = {
      ...DEFAULT_COLUMN_MAP,
      students: { ...DEFAULT_COLUMN_MAP.students, email: ['Dirección de contacto'] },
    };
    const rows = extractStudents(readTable('Dirección de contacto\nx@example.com', 'x.csv'), map);
    expect(rows[0]?.email).toBe('x@example.com');
  });

  it('une nombre y apellido cuando no hay nombre completo', () => {
    const rows = extractStudents(
      readTable('first_name;last_name;email\nAna;Pérez;a@example.com', 'x.csv'),
      DEFAULT_COLUMN_MAP,
    );
    expect(rows[0]?.name).toBe('Ana Pérez');
  });
});

describe('validación de alumnos', () => {
  it('normaliza y valida correos', () => {
    expect(normalizeEmail(' <Ana@Example.COM> ')).toBe('ana@example.com');
    for (const ok of ['a@example.com', 'a.b+c@sub.example.com.mx'])
      expect(isValidEmail(normalizeEmail(ok)), ok).toBe(true);
    for (const bad of [
      '',
      'sin-arroba',
      'a@@b.com',
      'a@b',
      'a b@c.com',
      '.a@b.com',
      'a..b@c.com',
      'a@-b.com',
      'a@b.c',
      'a@b..com',
    ])
      expect(isValidEmail(normalizeEmail(bad)), bad).toBe(false);
  });

  it('marca como correo_no_ascii el correo con caracteres fuera de ASCII', () => {
    const result = validateStudents(
      extractStudents(
        readTable('Id;Correo\n1;ñandú@example.mx\n2;ok@example.com\n3;ok@exámple.com', 'x.csv'),
        DEFAULT_COLUMN_MAP,
      ),
    );
    expect(result.accepted.map((x) => x.email)).toEqual(['ok@example.com']);
    expect(result.rejected.map((x) => x.reason)).toEqual(['correo_no_ascii', 'correo_no_ascii']);
  });

  it('rechaza con motivo y renglón, y junta el correo repetido en la primera cuenta', () => {
    const result = validateStudents(
      extractStudents(
        readTable(readFileSync(fixture('alumnos.csv'), 'utf8'), 'alumnos.csv'),
        DEFAULT_COLUMN_MAP,
      ),
    );
    expect(result.read).toBe(10);
    expect(result.accepted).toHaveLength(6);
    expect(result.rejected.map((r) => [r.line, r.reason])).toEqual([
      [6, 'correo_invalido'],
      [7, 'correo_vacio'],
      [9, 'correo_repetido'],
      [11, 'id_repetido'],
    ]);
    expect(result.read).toBe(result.accepted.length + result.rejected.length);
    expect(result.emailByLegacyId.get('8')).toBe('ana@example.com');
    expect(result.accepted.find((s) => s.legacyId === '4')?.email).toBe('dora@example.com');
  });
});

describe('plan y conteos', () => {
  it('cuadra los conteos del fixture, con cada motivo', () => {
    const plan = fixturePlan();
    const c = plan.counts;
    expect(c.mismatches).toEqual([]);
    expect(c.students).toMatchObject({ read: 10, accepted: 6, rejected: 4 });
    expect(c.enrolments).toMatchObject({
      read: 16,
      withAccess: 6,
      duplicates: 1,
      rejected: 8,
      pending: 1,
      withoutValidDate: 1,
    });
    expect(c.enrolments.rejectedByReason).toEqual({
      alumno_rechazado: 1,
      alumno_inexistente: 1,
      curso_ambiguo: 1,
      curso_inexistente: 1,
      sin_referencia_alumno: 1,
      sin_referencia_curso: 1,
      alumno_en_conflicto: 2,
    });
    expect(c.accounts).toEqual({ toCreate: 6, withoutPurchases: 2 });
    expect(c.grants).toEqual({ total: 8, byScope: { lesson: 6, block: 2, subject: 0 } });
    expect(c.enrolments.read).toBe(
      c.enrolments.withAccess +
        c.enrolments.duplicates +
        c.enrolments.rejected +
        c.enrolments.pending,
    );
  });

  it('colapsa duplicados, junta el alias de correo repetido y reporta aparte el curso pendiente', () => {
    const plan = fixturePlan();
    const ana = plan.accounts.find((a) => a.email === 'ana@example.com');
    expect(ana?.grants.map((g) => g.key)).toEqual([
      'block:fisiologia/fisiologia-renal',
      'lesson:c1',
      'lesson:c3-l1',
      'lesson:c3-l2',
    ]);
    expect(ana?.legacyIds).toEqual(['1', '8']);
    expect(plan.detail.pendingByCourse).toEqual([
      { cid: '4', title: 'Prueba', reason: 'Título Prueba, probable basura', enrolments: 1 },
    ]);
    expect(plan.detail.notes.map((n) => [n.cid, n.enrolments])).toEqual([['3', 2]]);
    expect(plan.accounts.find((a) => a.email === 'dora@example.com')?.grants).toEqual([]);
  });

  it('da la vigencia de 12 meses desde el 11 de enero de 2027 en Mérida', () => {
    const plan = fixturePlan();
    expect(plan.startsAt).toBe(DEFAULT_STARTS_AT);
    expect(plan.startsAt).toBe('2027-01-11T06:00:00.000Z');
    expect(plan.endsAt).toBe('2028-01-11T06:00:00.000Z');
    expect(addMonths('2027-01-31T00:00:00.000Z', 12)).toBe('2028-01-31T00:00:00.000Z');
    expect(() => addMonths('no', 1)).toThrow(ImportError);
  });

  it('la huella cambia si cambia un acceso y no depende del orden de los renglones', () => {
    const first = fixturePlan();
    expect(fixturePlan().fingerprint).toBe(first.fingerprint);
    const index = parseCourseIndex(JSON.parse(readFileSync(fixture('indice-cursos.json'), 'utf8')));
    const students = validateStudents(
      extractStudents(
        readTable(readFileSync(fixture('alumnos.csv'), 'utf8'), 'a.csv'),
        DEFAULT_COLUMN_MAP,
      ),
    );
    const enrolments = extractEnrolments(
      readTable(readFileSync(fixture('inscripciones.json'), 'utf8'), 'i.json'),
      DEFAULT_COLUMN_MAP,
    );
    const reversed = buildPlan({ students, enrolments: [...enrolments].reverse(), index });
    expect(reversed.fingerprint).toBe(first.fingerprint);
    const fewer = buildPlan({ students, enrolments: enrolments.filter((_, i) => i !== 1), index });
    expect(fewer.fingerprint).not.toBe(first.fingerprint);
  });

  it('reconoce fechas de día y mes sin decidir accesos con ellas', () => {
    expect(parseLegacyDate('03/04/2026', 'dmy')).toBe('2026-04-03');
    expect(parseLegacyDate('03/04/2026', 'mdy')).toBe('2026-03-04');
    expect(parseLegacyDate('2026-04-03 10:20:00', 'dmy')).toBe('2026-04-03');
    expect(parseLegacyDate('31/02/2026', 'dmy')).toBeNull();
    expect(parseLegacyDate('ayer', 'dmy')).toBeNull();
    expect(parseLegacyDate('', 'dmy')).toBeNull();
  });
});

describe('índice de cursos desde M1', () => {
  function lesson(key: string, cid: string, blockKey: string | null, title = `Curso ${cid}`) {
    return {
      key,
      blockKey,
      title: 'x',
      description: null,
      order: 1,
      durationSeconds: null,
      isFreeSample: false,
      state: 'draft' as const,
      legacy: { cid, lessonIds: ['1'], section: null, courseTitle: title },
    };
  }
  const catalog = (): CatalogOutput => {
    const tables = emptyTables();
    tables.lessons.push(
      lesson('lesson:c1', '1', 'block:m/a'),
      lesson('lesson:c2-l5', '2', 'block:m/b'),
      lesson('lesson:c2-l6', '2', 'block:m/b'),
      lesson('lesson:c2-l7', '2', 'block:m/b'),
      lesson('lesson:c3-l8', '3', 'block:m/c'),
      lesson('lesson:c3-l9', '3', 'block:m/c'),
      lesson('lesson:c3-l10', '3', 'block:m/c'),
      lesson('lesson:c4', '4', 'block:m/c'),
    );
    const held = emptyTables();
    held.lessons.push(lesson('lesson:c5', '5', null));
    return { schemaVersion: 1, note: 'x', instructors: [], tables, held };
  };
  const mapping = (): MappingFile => ({
    version: 1,
    source: { file: 'plan', section: '8.1', sha256: 'a'.repeat(64) },
    subjects: [
      {
        slug: 'm',
        title: 'M',
        blocks: [
          { slug: 'a', title: 'A', courses: ['1'] },
          { slug: 'b', title: 'B', courses: ['2'] },
          { slug: 'c', title: 'C', courses: ['3', '4'] },
        ],
      },
    ],
    doubtful: [
      { cid: '5', title: 'Cinco', reason: 'Sin tema claro', decision: 'pendiente' },
      { cid: '6', title: 'Seis', reason: 'Probable basura', decision: 'pendiente' },
    ],
    openQuestions: [],
    privateCourses: 'pendiente',
  });
  const hashes = { catalogSha256: 'a', mappingSha256: 'b' };

  it('da clase, bloque o clases según el curso, y deja pendiente lo dudoso', () => {
    const index = buildCourseIndex(catalog(), mapping(), hashes);
    const by = new Map(index.courses.map((c) => [c.cid, c]));
    expect(by.get('1')?.grants).toEqual([{ scope: 'lesson', key: 'lesson:c1' }]);
    // Curso con varias lecciones que es el único de su bloque, da el bloque
    expect(by.get('2')?.grants).toEqual([{ scope: 'block', key: 'block:m/b' }]);
    // Curso con varias lecciones en un bloque compartido, da sus clases y lo anota
    expect(by.get('3')?.grants.map((g) => g.key)).toEqual([
      'lesson:c3-l8',
      'lesson:c3-l9',
      'lesson:c3-l10',
    ]);
    expect(by.get('3')?.note).toMatch(/compartido/);
    expect(by.get('4')?.grants).toEqual([{ scope: 'lesson', key: 'lesson:c4' }]);
    // Lo que M1 dejó sin bloque, y lo que no tiene ni una clase, queda pendiente con su motivo
    expect(by.get('5')).toMatchObject({ status: 'pending', reason: 'Sin tema claro', grants: [] });
    expect(by.get('6')).toMatchObject({
      status: 'pending',
      reason: 'Probable basura',
      title: 'Seis',
    });
    expect(by.get('1')?.title).toBe('Curso 1');
  });

  it('rechaza archivos de M1 con otra forma', () => {
    expect(() => buildCourseIndex({}, mapping(), hashes)).toThrow(ImportError);
    expect(() => buildCourseIndex(catalog(), {}, hashes)).toThrow(ImportError);
  });

  it('normaliza títulos sin acentos ni signos', () => {
    expect(normalizeTitle('  Fisiología   renal! ')).toBe('fisiologia renal');
  });
});

describe('generador sintético', () => {
  it('con la misma semilla da exactamente los mismos archivos, y con otra semilla no', () => {
    const a = generateSynthetic(bigIndex());
    const b = generateSynthetic(bigIndex());
    expect(a.studentsText).toBe(b.studentsText);
    expect(a.enrolmentsText).toBe(b.enrolmentsText);
    expect(generateSynthetic(bigIndex(), { seed: 1 }).enrolmentsText).not.toBe(a.enrolmentsText);
  });

  it('trae 236 alumnos y 2114 inscripciones, todos de example.com', () => {
    const gen = generateSynthetic(bigIndex());
    expect(gen.expected.studentRows).toBe(236);
    expect(gen.expected.enrolmentRows).toBe(2114);
    const emails = gen.studentsText.match(/[^\s;,"]+@[^\s;,"]+/g) ?? [];
    expect(emails.length).toBeGreaterThan(200);
    for (const email of emails) expect(email.trim().toLowerCase()).toMatch(/@example\.com$/);
  });

  it.each(['csv', 'json'] as const)(
    'la validación encuentra los casos sucios que se metieron (%s)',
    (format) => {
      const { plan, gen } = synthPlan(format);
      const c = plan.counts;
      expect(c.mismatches).toEqual([]);
      expect(c.students.read).toBe(236);
      expect(c.students.rejectedByReason).toEqual(gen.expected.studentsRejected);
      expect(c.enrolments.read).toBe(2114);
      expect(c.enrolments.rejectedByReason).toEqual(gen.expected.enrolmentsRejected);
      expect(c.enrolments.duplicates).toBe(gen.expected.duplicates);
      expect(c.accounts.toCreate).toBe(229);
      expect(c.accounts.withoutPurchases).toBeGreaterThanOrEqual(
        gen.expected.studentsWithoutPurchases,
      );
      expect(c.enrolments.pending).toBeGreaterThan(0);
      expect(plan.detail.pendingByCourse.map((p) => p.cid).sort()).toEqual(['13', '7']);
      expect(c.grants.byScope.block).toBeGreaterThan(0);
    },
  );

  it('CSV y JSON dan el mismo plan', () => {
    expect(synthPlan('csv').plan.fingerprint).toBe(synthPlan('json').plan.fingerprint);
  });
});

/** Cliente simulado con el comportamiento del servidor. Guarda cuentas y accesos en memoria */
function fakeClient(
  keys: string[],
  options: {
    failCreateAt?: number;
    /** La marca de migración de la cuenta con este id falla */
    failMarkFor?: string;
    blocks?: Record<string, (string | null)[]>;
    short?: boolean;
  } = {},
) {
  const users = new Map<string, string>();
  const status = new Map<string, { confirmed: boolean; deleted: boolean }>();
  const grants = new Set<string>();
  /** Las cuentas con su fila de llegó sola por la migración. Como user_attribution, se escribe una vez */
  const marked = new Set<string>();
  const calls = { create: 0, access: 0, find: 0, mark: 0 };
  let creates = 0;
  const client: ImportClient = {
    findUsers(emails) {
      calls.find += 1;
      const found = new Map<string, ExistingUser>();
      for (const email of emails) {
        const id = users.get(email);
        if (id)
          found.set(email, { id, ...(status.get(email) ?? { confirmed: true, deleted: false }) });
      }
      return Promise.resolve(found);
    },
    blockLessons(blockKeys) {
      const map = new Map<string, (string | null)[]>();
      for (const key of blockKeys) {
        const own = options.blocks?.[key];
        if (own) map.set(key, own);
      }
      return Promise.resolve(map);
    },
    knownKeys(requested) {
      return Promise.resolve(new Set(requested.filter((key) => keys.includes(key))));
    },
    createUser(email) {
      calls.create += 1;
      creates += 1;
      if (options.failCreateAt === creates) {
        return Promise.reject(
          Object.assign(new Error(`falló con ${email}`), { code: 'unexpected_failure' }),
        );
      }
      if (users.has(email)) return Promise.resolve(null);
      users.set(email, `id-${users.size + 1}`);
      return Promise.resolve(users.get(email) ?? null);
    },
    markMigrated(userId) {
      calls.mark += 1;
      if (options.failMarkFor === userId) {
        return Promise.reject(Object.assign(new Error('rpc'), { code: '57014' }));
      }
      if (marked.has(userId)) return Promise.resolve(false);
      marked.add(userId);
      return Promise.resolve(true);
    },
    importAccess(userId, requested) {
      calls.access += 1;
      if (options.short) return Promise.resolve([]);
      return Promise.resolve(
        [...new Set(requested)].sort().map((key) => {
          const id = `${userId}|${key}`;
          const state: GrantState = grants.has(id) ? 'existing' : 'granted';
          grants.add(id);
          return { key, state };
        }),
      );
    },
  };
  return { client, users, grants, calls, status, marked };
}

function planKeys(plan: ImportPlan): string[] {
  return [...new Set(plan.accounts.flatMap((a) => a.grants.map((g) => g.key)))];
}

describe('carga real con un cliente simulado', () => {
  it('es idempotente. La segunda corrida no crea cuentas ni accesos', async () => {
    const plan = fixturePlan();
    const fake = fakeClient(planKeys(plan));
    const first = await loadPlan(plan, fake.client);
    expect(first).toMatchObject({
      accountsCreated: 6,
      accountsExisting: 0,
      grantsGranted: 8,
      grantsExisting: 0,
      failures: [],
    });
    const second = await loadPlan(plan, fake.client);
    expect(second).toMatchObject({
      accountsCreated: 0,
      accountsExisting: 6,
      grantsGranted: 0,
      grantsExisting: 8,
      failures: [],
    });
    expect(fake.users.size).toBe(6);
    expect(fake.grants.size).toBe(8);
  });

  it('marca cada cuenta cargada como llegada por la migración, también las que no traen compras', async () => {
    const plan = fixturePlan();
    expect(plan.accounts.some((account) => account.grants.length === 0)).toBe(true);
    const fake = fakeClient(planKeys(plan));
    await loadPlan(plan, fake.client);
    expect(fake.marked).toEqual(new Set(fake.users.values()));
    expect(fake.marked.size).toBe(plan.accounts.length);
    // Repetir la carga no escribe otra atribución
    const before = new Set(fake.marked);
    const second = await loadPlan(plan, fake.client);
    expect(second.failures).toEqual([]);
    expect(fake.marked).toEqual(before);
  });

  it('si la marca de migración falla, la cuenta no recibe accesos en esa corrida y se repite', async () => {
    const plan = fixturePlan();
    const index = plan.accounts.findIndex((account) => account.grants.length > 0);
    const fake = fakeClient(planKeys(plan), { failMarkFor: `id-${index + 1}` });
    const cut = await loadPlan(plan, fake.client);
    expect(cut.failures).toEqual([{ account: index + 1, step: 'attribution', code: '57014' }]);
    expect([...fake.grants].some((grant) => grant.startsWith(`id-${index + 1}|`))).toBe(false);
    expect(cut.mismatches).toEqual([]);
    const rerun = await loadPlan(plan, {
      ...fake.client,
      markMigrated: (userId) => {
        fake.marked.add(userId);
        return Promise.resolve(true);
      },
    });
    expect(rerun.failures).toEqual([]);
    expect(fake.marked.has(`id-${index + 1}`)).toBe(true);
    expect([...fake.grants].some((grant) => grant.startsWith(`id-${index + 1}|`))).toBe(true);
  });

  it('se puede retomar después de un corte sin duplicar', async () => {
    const plan = fixturePlan();
    const fake = fakeClient(planKeys(plan), { failCreateAt: 3 });
    const cut = await loadPlan(plan, fake.client);
    expect(cut.failures).toEqual([{ account: 3, step: 'create', code: 'unexpected_failure' }]);
    expect(cut.accountsCreated).toBe(5);
    const rerun = await loadPlan(plan, fake.client);
    expect(rerun.failures).toEqual([]);
    expect(rerun.accountsCreated).toBe(1);
    expect(rerun.accountsExisting).toBe(5);
    expect(fake.users.size).toBe(6);
    expect(fake.grants.size).toBe(8);
    // Los fallos no cargan el correo ni el mensaje del servidor
    expect(JSON.stringify(cut)).not.toContain('@');
    expect(JSON.stringify(cut)).not.toContain('falló');
  });

  it('si el alta se cruza con otra corrida, busca la cuenta y sigue', async () => {
    const plan = fixturePlan();
    const fake = fakeClient(planKeys(plan));
    const realFind = fake.client.findUsers.bind(fake.client);
    // La primera búsqueda (la de todas las cuentas) no ve la cuenta que otra corrida acaba de crear
    let first = true;
    fake.users.set('gus@example.com', 'id-previo');
    fake.client.findUsers = (emails) => {
      if (first) {
        first = false;
        return Promise.resolve(new Map<string, ExistingUser>());
      }
      return realFind(emails);
    };
    const result = await loadPlan(plan, fake.client);
    expect(result.failures).toEqual([]);
    expect(fake.users.size).toBe(6);
    expect(result.accountsCreated).toBe(5);
    expect(result.accountsExisting).toBe(1);
  });

  it('se niega sin escribir nada si falta una llave en el catálogo', async () => {
    const plan = fixturePlan();
    const keys = planKeys(plan).filter((key) => key !== 'lesson:c1');
    const fake = fakeClient(keys);
    await expect(loadPlan(plan, fake.client)).rejects.toThrow(/Faltan 1 llaves/);
    expect(fake.calls.create).toBe(0);
    expect(fake.calls.access).toBe(0);
    const comparison = await compareWithServer(plan, fake.client);
    expect(comparison.missingKeys).toEqual(['lesson:c1']);
  });

  it('el en seco contra el servidor solo lee', async () => {
    const plan = fixturePlan();
    const fake = fakeClient(planKeys(plan));
    fake.users.set('ana@example.com', 'id-1');
    const comparison = await compareWithServer(plan, fake.client);
    expect(comparison).toEqual({
      accountsExisting: 1,
      accountsToCreate: 5,
      accountsUnconfirmed: 0,
      accountsDeleted: 0,
      missingKeys: [],
      blockProblems: [],
    });
    expect(fake.calls.create).toBe(0);
    expect(fake.calls.access).toBe(0);
  });

  it('no da accesos a una cuenta existente sin correo confirmar ni a una borrada, y las cuenta aparte', async () => {
    const plan = fixturePlan();
    const fake = fakeClient(planKeys(plan));
    const [a, b, c] = plan.accounts;
    for (const [i, account] of [a, b, c].entries()) {
      fake.users.set(account?.email ?? '', `id-previo-${i}`);
    }
    fake.status.set(a?.email ?? '', { confirmed: false, deleted: false });
    fake.status.set(b?.email ?? '', { confirmed: true, deleted: true });
    const comparison = await compareWithServer(plan, fake.client);
    expect(comparison).toMatchObject({ accountsUnconfirmed: 1, accountsDeleted: 1 });
    const result = await loadPlan(plan, fake.client);
    expect(result.skipped.map((item) => [item.account, item.reason])).toEqual([
      [1, 'sin_confirmar'],
      [2, 'borrada'],
    ]);
    // Ni una sola llamada de accesos para ellas
    expect(fake.calls.access).toBe(
      plan.accounts.slice(2).filter((x) => x.grants.length > 0).length,
    );
    for (const id of ['id-previo-0', 'id-previo-1']) {
      expect([...fake.grants].some((grant) => grant.startsWith(id))).toBe(false);
      // Tampoco se marcan como migradas. Su correo no es de quien compró en el sitio anterior hasta que se confirme
      expect(fake.marked.has(id)).toBe(false);
    }
    expect(fake.marked.has('id-previo-2')).toBe(true);
    expect(result.mismatches.join(' ')).toMatch(/sin accesos/);
    // La cuenta que ya estaba confirmada sí recibe sus accesos
    expect([...fake.grants].some((grant) => grant.startsWith('id-previo-2'))).toBe(
      (c?.grants.length ?? 0) > 0,
    );
    expect(JSON.stringify(result)).not.toContain('@');
  });

  it('si el servidor devuelve menos estados que llaves, es un fallo', async () => {
    const plan = fixturePlan();
    const fake = fakeClient(planKeys(plan), { short: true });
    const result = await loadPlan(plan, fake.client);
    expect(result.failures.length).toBeGreaterThan(0);
    expect(result.failures.every((x) => x.code === 'estados_incompletos')).toBe(true);
  });

  it('al final compara lo hecho contra el plan', async () => {
    const plan = fixturePlan();
    const fake = fakeClient(planKeys(plan));
    const ok = await loadPlan(plan, fake.client);
    expect(ok.mismatches).toEqual([]);
    expect(verifyLoad(plan, { ...ok, grantsGranted: ok.grantsGranted - 1 }).join(' ')).toMatch(
      /no son los del plan/,
    );
  });

  it('un bloque que en el servidor trae clases de otros cursos o sin llave frena la carga', async () => {
    const plan = fixturePlan();
    const [block, owner] = Object.entries(plan.blockOwners)[0] ?? ['', ''];
    expect(block).not.toBe('');
    const clean = fakeClient(planKeys(plan), {
      blocks: { [block]: [`lesson:c${owner}`, `lesson:c${owner}-l2`] },
    });
    expect((await compareWithServer(plan, clean.client)).blockProblems).toEqual([]);
    for (const intruder of ['lesson:c999', null]) {
      const dirty = fakeClient(planKeys(plan), {
        blocks: { [block]: [`lesson:c${owner}`, intruder] },
      });
      const comparison = await compareWithServer(plan, dirty.client);
      expect(comparison.blockProblems).toEqual([{ block, foreignLessons: 1 }]);
      await expect(loadPlan(plan, dirty.client)).rejects.toThrow(/clases de otros cursos/);
      expect(dirty.calls.create).toBe(0);
    }
  });

  it('solo acepta como destino un proyecto de Supabase o esta máquina', () => {
    expect(isAllowedSupabaseUrl('https://abc123.supabase.co')).toBe(true);
    expect(isAllowedSupabaseUrl('http://localhost:54321')).toBe(true);
    for (const bad of [
      'https://evil.example',
      'http://abc.supabase.co',
      'https://u:p@abc.supabase.co',
      'nada',
    ])
      expect(isAllowedSupabaseUrl(bad), bad).toBe(false);
  });
});

describe('línea de comandos', () => {
  const args = (out: string, extra: string[] = []): string[] => [
    '--alumnos',
    fixture('alumnos.csv'),
    '--inscripciones',
    fixture('inscripciones.json'),
    '--indice',
    fixture('indice-cursos.json'),
    '--salida',
    out,
    '--fixture',
    ...extra,
  ];
  /** Copia del fixture fuera del repo, para los comandos que no aceptan --fixture */
  const outsideArgs = (out: string, extra: string[] = []): string[] => {
    const dir = temp();
    for (const name of ['alumnos.csv', 'inscripciones.json', 'indice-cursos.json'])
      copyFileSync(fixture(name), join(dir, name));
    return [
      '--alumnos',
      join(dir, 'alumnos.csv'),
      '--inscripciones',
      join(dir, 'inscripciones.json'),
      '--indice',
      join(dir, 'indice-cursos.json'),
      '--salida',
      out,
      ...extra,
    ];
  };
  const fixtureSecrets = (): string[] => {
    const text = readFileSync(fixture('alumnos.csv'), 'utf8');
    const emails = text.match(/[^\s;,"]+@[^\s;,"]+/g) ?? [];
    return [
      ...emails,
      'Ana Prueba',
      'Beto Prueba',
      'Cleo',
      'Dora Prueba',
      'Gus Prueba',
      'Hugo Prueba',
      '555 0100',
    ];
  };
  const run = async (
    argv: string[],
    env: Record<string, string> = {},
    deps: Parameters<typeof main>[3] = {},
  ) => {
    const lines: string[] = [];
    const code = await main(argv, env, { out: (line) => lines.push(line) }, deps);
    return { code, lines, text: lines.join('\n') };
  };

  it('el en seco escribe los reportes y la pantalla no lleva correos, nombres ni teléfonos', async () => {
    const out = temp();
    const { code, text } = await run(['seco', ...args(out)]);
    expect(code).toBe(0);
    expect(text).toContain('Alumnos leídos 10 = aceptados 6 + rechazados 4');
    expect(text).toContain(
      'Inscripciones leídas 16 = con acceso 6 + duplicadas 1 + rechazadas 8 + pendientes 1',
    );
    expect(text).toContain('Los conteos cuadran');
    expect(text).not.toContain('@');
    for (const secret of fixtureSecrets())
      expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
    // Los reportes con detalle tampoco llevan correos. Solo el plan de carga los trae
    for (const name of ['reporte-alumnos.json', 'reporte-alumnos.md']) {
      const body = readFileSync(join(out, name), 'utf8');
      expect(body).not.toContain('@');
      expect(body).not.toContain('Ana Prueba');
    }
    expect(readFileSync(join(out, 'plan-carga.json'), 'utf8')).toContain('ana@example.com');
    expect(readFileSync(join(out, 'reporte-alumnos.md'), 'utf8')).toMatch(/renglones 6/);
  });

  it('el informe en español no usa dos puntos en la prosa', async () => {
    const out = temp();
    await run(['seco', ...args(out)]);
    const prose = readFileSync(join(out, 'reporte-alumnos.md'), 'utf8')
      .split('\n')
      .filter(
        (line) => !line.startsWith('|') && !line.startsWith('```') && !/^[0-9a-f]{64}$/.test(line),
      );
    for (const line of prose) expect(line, line).not.toContain(':');
  });

  it('un error con datos del archivo no los repite en pantalla', async () => {
    const dir = temp();
    const bad = join(dir, 'alumnos.csv');
    writeFileSync(bad, 'Nombre;Email\r\n"Persona Secreta;persona.secreta@example.com\r\n');
    const { code, text } = await run(
      ['seco'].concat(
        args(join(dir, 'salida')).map((a) => (a === fixture('alumnos.csv') ? bad : a)),
      ),
    );
    expect(code).toBe(1);
    expect(text).toMatch(/^Error/);
    expect(text).not.toContain('ecreta');
    expect(text).not.toContain('@');
  });

  it('un JSON roto de configuración no se cita', async () => {
    const dir = temp();
    const bad = join(dir, 'indice.json');
    writeFileSync(bad, '{"cursos": "dato.privado@example.com" nope}');
    const { code, text } = await run(
      ['seco'].concat(
        args(join(dir, 'o')).map((a) => (a === fixture('indice-cursos.json') ? bad : a)),
      ),
    );
    expect(code).toBe(1);
    expect(text).not.toContain('privado');
  });

  it('se niega a trabajar dentro del repo', async () => {
    expect(() => {
      assertOutsideRepo(join(FIXTURES, 'salida'));
    }).toThrow(ImportError);
    expect(() => {
      assertOutsideRepo(tmpdir());
    }).not.toThrow();
    const insideOut = await run(['seco', ...args(join(FIXTURES, 'salida'))]);
    expect(insideOut.code).toBe(1);
    // Sin --fixture, un archivo de entrada dentro del repo también se rechaza
    const noFlag = await run(['seco', ...args(temp()).filter((a) => a !== '--fixture')]);
    expect(noFlag.code).toBe(1);
    expect(noFlag.text).toMatch(/repositorio de git/);
  });

  it('se niega a una carpeta dentro de cualquier repo de git y a un enlace que apunta al repo', () => {
    const other = temp();
    mkdirSync(join(other, '.git'));
    mkdirSync(join(other, 'datos'));
    expect(() => {
      assertOutsideRepo(join(other, 'datos', 'nueva'));
    }).toThrow(/repositorio de git/);
    const link = join(temp(), 'enlace');
    let linked = true;
    try {
      symlinkSync(FIXTURES, link, 'junction');
    } catch {
      linked = false;
    }
    if (linked)
      expect(() => {
        assertOutsideRepo(join(link, 'salida'));
      }).toThrow(ImportError);
  });

  it('--fixture solo vale en seco', async () => {
    for (const command of ['seco-servidor', 'cargar']) {
      const result = await run([command, ...args(temp())]);
      expect(result.code, command).toBe(1);
      expect(result.text).toMatch(/--fixture solo vale en el comando seco/);
    }
  });

  it('--inicio exige zona horaria y se guarda en UTC', async () => {
    expect(parseStart('2027-01-11T00:00:00-06:00')).toBe('2027-01-11T06:00:00.000Z');
    expect(parseStart('2027-01-11T06:00Z')).toBe('2027-01-11T06:00:00.000Z');
    for (const bad of ['2027-01-11', '2027-01-11T00:00:00', '2027-13-45T00:00:00Z', 'mañana'])
      expect(() => parseStart(bad), bad).toThrow(ImportError);
    const out = temp();
    const bad = await run(['seco', ...args(out, ['--inicio', '2027-01-11T00:00:00'])]);
    expect(bad.code).toBe(1);
    expect(bad.text).toMatch(/zona horaria/);
    const good = await run(['seco', ...args(out, ['--inicio', '2027-02-01T00:00:00-06:00'])]);
    expect(good.code).toBe(0);
    const planFile = JSON.parse(readFileSync(join(out, 'plan-carga.json'), 'utf8')) as {
      startsAt: string;
    };
    expect(planFile.startsAt).toBe('2027-02-01T06:00:00.000Z');
  });

  it('un archivo sin renglón de encabezados no deja nada en pantalla y el detalle va a la carpeta de salida', async () => {
    const dir = temp();
    const noHeader = join(dir, 'alumnos.csv');
    writeFileSync(noHeader, 'Persona Secreta;555 0199;secreto@example.com\r\n');
    const out = join(dir, 'salida');
    const argv = ['seco'].concat(
      args(out).map((a) => (a === fixture('alumnos.csv') ? noHeader : a)),
    );
    const { code, text } = await run(argv);
    expect(code).toBe(1);
    expect(text).toMatch(/3 columnas/);
    for (const secret of ['Secreta', 'secreta', '555', '0199', 'secreto', '@'])
      expect(text, secret).not.toContain(secret);
    expect(readFileSync(join(out, 'detalle-error.txt'), 'utf8')).toContain('persona secreta');
  });

  it('la safeLine bloquea una arroba', () => {
    expect(() => safeLine('a@b')).toThrow();
    expect(() => safeLine('sin arroba')).not.toThrow();
    for (const line of summaryLines(fixturePlan(), { mode: 'seco', inputs: [] }))
      expect(line).not.toContain('@');
  });

  it('la carga real exige bandera, huella, variable de confirmación y entorno, antes de tocar el servidor', async () => {
    const out = temp();
    const plan = fixturePlan();
    const fake = fakeClient(planKeys(plan));
    let created = 0;
    const deps = {
      createClient: () => {
        created += 1;
        return Promise.resolve(fake.client);
      },
    };
    const env = {
      SUPABASE_URL: 'https://abc123.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'llave-de-prueba',
      STUDIARE_CARGA_ALUMNOS: 'SI',
    };
    const base = ['cargar', ...outsideArgs(out)];
    // Las inscripciones pendientes hay que aceptarlas por su número exacto
    const pendingCount = String(plan.counts.enrolments.pending);
    expect((await run(base, env, deps)).text).toMatch(/--carga-real/);
    const noFingerprint = await run([...base, '--carga-real'], env, deps);
    expect(noFingerprint.code).toBe(1);
    expect(noFingerprint.text).toMatch(/huella/);
    const wrong = await run([...base, '--carga-real', '--huella-plan', 'abc'], env, deps);
    expect(wrong.code).toBe(1);
    const good = [
      ...base,
      '--carga-real',
      '--huella-plan',
      plan.fingerprint,
      '--acepto-pendientes',
      pendingCount,
    ];
    const noPending = await run(
      [...base, '--carga-real', '--huella-plan', plan.fingerprint],
      env,
      deps,
    );
    expect(noPending.code).toBe(1);
    expect(noPending.text).toMatch(/--acepto-pendientes 1/);
    const wrongPending = await run(
      [...base, '--carga-real', '--huella-plan', plan.fingerprint, '--acepto-pendientes', '5'],
      env,
      deps,
    );
    expect(wrongPending.code).toBe(1);
    expect(wrongPending.text).toMatch(/--acepto-pendientes 1/);
    const noConfirm = await run(good, { ...env, STUDIARE_CARGA_ALUMNOS: 'no' }, deps);
    expect(noConfirm.text).toMatch(/STUDIARE_CARGA_ALUMNOS/);
    const noKey = await run(good, { STUDIARE_CARGA_ALUMNOS: 'SI' }, deps);
    expect(noKey.text).toMatch(/SUPABASE_URL/);
    expect(created).toBe(0);
    expect(fake.users.size).toBe(0);

    const done = await run(good, env, deps);
    expect(done.code).toBe(0);
    expect(created).toBe(1);
    expect(done.text).toContain('Cuentas creadas 6');
    expect(done.text).not.toContain('@');
    expect(done.text).not.toContain('llave-de-prueba');
    expect(fake.users.size).toBe(6);
    // Repetir la carga no cambia nada
    const again = await run(good, env, deps);
    expect(again.text).toContain('Cuentas creadas 0');
    expect(fake.grants.size).toBe(8);
  });

  it('el en seco contra el servidor lee y no escribe', async () => {
    const plan = fixturePlan();
    const fake = fakeClient(planKeys(plan));
    const result = await run(
      ['seco-servidor', ...outsideArgs(temp())],
      { SUPABASE_URL: 'https://abc123.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' },
      { createClient: () => Promise.resolve(fake.client) },
    );
    expect(result.code).toBe(0);
    expect(result.text).toContain('llaves que faltan en el catálogo 0');
    expect(fake.calls.create).toBe(0);
    expect(fake.calls.access).toBe(0);
  });

  it('el comando sintético y el en seco trabajan fuera del repo', async () => {
    const out = temp();
    writeFileSync(join(out, 'indice-cursos.json'), JSON.stringify(bigIndex()));
    const made = await run([
      'sintetico',
      '--indice',
      join(out, 'indice-cursos.json'),
      '--salida',
      out,
    ]);
    expect(made.code).toBe(0);
    expect(made.text).toContain('236 alumnos');
    expect(made.text).toContain('2114 inscripciones');
    const dry = await run([
      'seco',
      '--alumnos',
      join(out, 'alumnos-sinteticos.csv'),
      '--inscripciones',
      join(out, 'inscripciones-sinteticas.csv'),
      '--indice',
      join(out, 'indice-cursos.json'),
      '--salida',
      join(out, 'reporte'),
    ]);
    expect(dry.code).toBe(0);
    expect(dry.text).toContain('Alumnos leídos 236 = aceptados 229 + rechazados 7');
    expect(dry.text).toContain('Inscripciones leídas 2114');
    expect(dry.text).not.toContain('@');
  });
});
