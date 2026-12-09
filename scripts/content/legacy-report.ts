// Conteos e informe de la corrida en seco de M1 (paso 9 de 8.2). El informe es Markdown y va fuera del repo.
// En la prosa del informe no hay signo de dos puntos. Todo texto que viene de los datos pasa por noColon
import type { ConvertResult, VideoEntry } from './legacy-convert.ts';
import type { LegacyCourse, MappingFile } from './legacy-schema.ts';
import { noColon, shorten } from './legacy-util.ts';

export interface Stats {
  courses: number;
  coursesRejected: number;
  sections: number;
  items: number;
  lessons: number;
  quizzes: number;
  questions: number;
  subjects: number;
  blocks: number;
  classesTotal: number;
  classesPlaced: number;
  classesHeld: number;
  classesExcluded: number;
  oneLessonCourses: number;
  twoLessonCourses: number;
  blockCourses: number;
  lessonsInBlockCourses: number;
  videoLessons: number;
  distinctVideos: number;
  distinctVideosPlaced: number;
  repeatedVideos: number;
  repairedUrls: number;
  normalizedUrls: number;
  pdf: number;
  image: number;
  excludedLessons: number;
  freeSamples: number;
  quizzesPlaced: number;
  quizzesHeld: number;
  quizzesOnBlock: number;
  quizzesEmpty: number;
  questionsSingle: number;
  questionsTrueFalse: number;
  questionsMultiple: number;
  questionsFillBlank: number;
  questionsEmpty: number;
  questionsNoAnswerOrEmpty: number;
  questionsWithIssues: number;
  incompleteQuestions: number;
  instructionHits: number;
  doubtfulCourses: number;
  openQuestions: number;
  doubtfulTotal: number;
  privateCourses: number;
}

export const EXPECTED: Partial<Stats> = {
  courses: 60,
  sections: 94,
  items: 150,
  lessons: 107,
  quizzes: 43,
  questions: 282,
  subjects: 7,
  blocks: 22,
  classesTotal: 98,
  oneLessonCourses: 40,
  twoLessonCourses: 9,
  blockCourses: 11,
  lessonsInBlockCourses: 49,
  videoLessons: 101,
  distinctVideos: 91,
  repairedUrls: 3,
  pdf: 2,
  image: 1,
  excludedLessons: 3,
  questionsSingle: 220,
  questionsTrueFalse: 32,
  questionsMultiple: 12,
  questionsFillBlank: 17,
  questionsEmpty: 1,
  instructionHits: 0,
  doubtfulTotal: 10,
  privateCourses: 16,
};

/** Los cuatro totales que detienen la corrida si no cuadran (paso 2 de 8.2) */
export const STOP_KEYS = ['courses', 'lessons', 'quizzes', 'questions'] as const;

export interface Rejections {
  courses: number;
}

export function computeStats(
  courses: readonly LegacyCourse[],
  result: ConvertResult,
  mapping: MappingFile,
  rejected: Rejections = { courses: 0 },
): Stats {
  const all = [...result.placed.lesson_assets, ...result.held.lesson_assets];
  const questions = [...result.placed.quiz_questions, ...result.held.quiz_questions];
  const sizes = result.courses;
  const count = (predicate: (n: number) => boolean) =>
    sizes.filter((c) => predicate(c.lessons)).length;
  const big = sizes.filter((c) => c.lessons >= 3);
  const incomplete = new Set(
    result.textHits.filter((h) => h.kind === 'incompleto').map((h) => h.ref),
  );
  return {
    courses: courses.length,
    coursesRejected: rejected.courses,
    sections: sizes.reduce((n, c) => n + c.sections, 0),
    items: sizes.reduce((n, c) => n + c.lessons + c.quizzes, 0),
    lessons: sizes.reduce((n, c) => n + c.lessons, 0),
    quizzes: sizes.reduce((n, c) => n + c.quizzes, 0),
    questions: sizes.reduce((n, c) => n + c.questions, 0),
    subjects: result.placed.subjects.length,
    blocks: result.placed.blocks.length,
    classesTotal: sizes.reduce((n, c) => n + c.classes, 0),
    classesPlaced: result.placed.lessons.length,
    classesHeld: result.held.lessons.length,
    classesExcluded: result.exclusions.filter((e) => e.kind === 'clase').length,
    oneLessonCourses: count((n) => n === 1),
    twoLessonCourses: count((n) => n === 2),
    blockCourses: big.length,
    lessonsInBlockCourses: big.reduce((n, c) => n + c.lessons, 0),
    videoLessons: all.filter((a) => a.kind === 'video').length,
    distinctVideos: result.videos.length,
    distinctVideosPlaced: result.videos.filter((v) => v.uses.some((u) => u.placed)).length,
    repeatedVideos: result.videos.filter((v) => v.uses.length > 1).length,
    repairedUrls: result.videos.filter((v) => v.repaired).length,
    normalizedUrls: result.videos.filter((v) => v.normalized).length,
    pdf: all.filter((a) => a.kind === 'pdf').length,
    image: all.filter((a) => a.kind === 'image').length,
    excludedLessons: result.exclusions.filter((e) => e.kind === 'leccion').length,
    freeSamples: [...result.placed.lessons, ...result.held.lessons].filter((l) => l.isFreeSample)
      .length,
    quizzesPlaced: result.placed.quizzes.length,
    quizzesHeld: result.held.quizzes.length,
    quizzesOnBlock: [...result.placed.quizzes, ...result.held.quizzes].filter(
      (q) => q.scope === 'block',
    ).length,
    quizzesEmpty: result.issues.filter((i) => i.code === 'cuestionario_sin_preguntas').length,
    questionsSingle: questions.filter((q) => q.kind === 'single' && !q.issues.includes('vacia'))
      .length,
    questionsTrueFalse: questions.filter((q) => q.kind === 'true_false').length,
    questionsMultiple: questions.filter((q) => q.kind === 'multiple').length,
    questionsFillBlank: questions.filter((q) => q.kind === 'fill_blank').length,
    questionsEmpty: questions.filter((q) => q.issues.includes('vacia')).length,
    questionsNoAnswerOrEmpty: questions.filter(
      (q) => q.issues.includes('sin_respuesta') || q.issues.includes('vacia'),
    ).length,
    questionsWithIssues: questions.filter((q) => q.issues.length > 0).length,
    incompleteQuestions: questions.filter((q) => incomplete.has(q.key)).length,
    instructionHits: result.textHits.filter((h) => h.kind === 'instruccion').length,
    doubtfulCourses: mapping.doubtful.length,
    openQuestions: mapping.openQuestions.filter((q) => q.answer === null).length,
    doubtfulTotal:
      mapping.doubtful.filter((d) => d.decision === 'pendiente').length +
      mapping.openQuestions.filter((q) => q.answer === null).length,
    privateCourses: sizes.filter((c) => c.private).length,
  };
}

export const LABELS: Record<keyof Stats, string> = {
  courses: 'Cursos',
  coursesRejected: 'Cursos rechazados por forma',
  sections: 'Secciones',
  items: 'Elementos',
  lessons: 'Lecciones',
  quizzes: 'Cuestionarios',
  questions: 'Preguntas',
  subjects: 'Materias',
  blocks: 'Bloques',
  classesTotal: 'Clases antes de quitar basura',
  classesPlaced: 'Clases con bloque',
  classesHeld: 'Clases pendientes de ubicar',
  classesExcluded: 'Clases excluidas',
  oneLessonCourses: 'Cursos de una lección',
  twoLessonCourses: 'Cursos de dos lecciones',
  blockCourses: 'Cursos de tres lecciones o más',
  lessonsInBlockCourses: 'Lecciones de esos cursos',
  videoLessons: 'Lecciones de video',
  distinctVideos: 'Videos distintos',
  distinctVideosPlaced: 'Videos distintos en clases con bloque',
  repeatedVideos: 'Videos que se usan en más de una lección',
  repairedUrls: 'Direcciones de video corregidas',
  normalizedUrls: 'Direcciones de video en otra forma, normalizadas',
  pdf: 'PDF',
  image: 'Imágenes',
  excludedLessons: 'Lecciones excluidas por no tener tipo',
  freeSamples: 'Clases de muestra gratis',
  quizzesPlaced: 'Cuestionarios en clases con bloque',
  quizzesHeld: 'Cuestionarios pendientes',
  quizzesOnBlock: 'Cuestionarios que van al bloque',
  quizzesEmpty: 'Cuestionarios sin preguntas',
  questionsSingle: 'Preguntas de una correcta',
  questionsTrueFalse: 'Preguntas de verdadero o falso',
  questionsMultiple: 'Preguntas de varias correctas',
  questionsFillBlank: 'Preguntas de completar sin respuesta',
  questionsEmpty: 'Preguntas vacías',
  questionsNoAnswerOrEmpty: 'Preguntas sin respuesta o vacías',
  questionsWithIssues: 'Preguntas con algún problema',
  incompleteQuestions: 'Enunciados que parecen incompletos',
  instructionHits: 'Textos con forma de instrucción',
  doubtfulCourses: 'Cursos dudosos en el mapeo',
  openQuestions: 'Preguntas abiertas sin respuesta',
  doubtfulTotal: 'Dudosos que decide Paco',
  privateCourses: 'Cursos privados',
};

export interface Comparison {
  key: keyof Stats;
  label: string;
  expected: number;
  obtained: number;
  equal: boolean;
}

export function compareToExpected(stats: Stats, expected: Partial<Stats> = EXPECTED): Comparison[] {
  return (Object.keys(expected) as (keyof Stats)[]).map((key) => ({
    key,
    label: LABELS[key],
    expected: expected[key] ?? 0,
    obtained: stats[key],
    equal: stats[key] === (expected[key] ?? 0),
  }));
}

export function stopReasons(comparisons: Comparison[]): string[] {
  return comparisons
    .filter((c) => !c.equal && (STOP_KEYS as readonly string[]).includes(c.key))
    .map((c) => `${c.label} esperados ${c.expected} y obtenidos ${c.obtained}`);
}

// ---------------------------------------------------------------------------------------------------
// Informe
// ---------------------------------------------------------------------------------------------------

export interface ReportInput {
  date: string;
  inputs: { name: string; sha256: string }[];
  result: ConvertResult;
  stats: Stats;
  comparisons: Comparison[];
  mapping: MappingFile;
  stopped: string[];
  rejectedCourses: { index: number; cid: string | null; message: string }[];
}

const cell = (text: string | number | null | undefined): string =>
  noColon(String(text ?? ''))
    .replace(/\|/g, '/')
    .replace(/\s+/g, ' ')
    .trim();

function table(headers: string[], rows: (string | number | null | undefined)[][]): string {
  if (rows.length === 0) return 'Ninguno.\n';
  const lines = [`| ${headers.join(' | ')} |`, `|${headers.map(() => '---').join('|')}|`];
  for (const row of rows) lines.push(`| ${row.map(cell).join(' | ')} |`);
  return `${lines.join('\n')}\n`;
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return 'sin dato';
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export function videoListForUpload(videos: VideoEntry[]): object[] {
  return videos.map((video) => ({
    youtubeId: video.youtubeId,
    url: `https://youtu.be/${video.youtubeId}`,
    durationSeconds: video.durationSeconds,
    addressRepaired: video.repaired,
    usedBy: video.uses.map((use) => ({
      cid: use.cid,
      lessonId: use.lessonId,
      lessonKey: use.lessonKey,
      part: use.part,
      placed: use.placed,
      courseTitle: use.courseTitle,
      lessonTitle: use.lessonTitle,
    })),
    bunnyVideoId: null,
  }));
}

export function buildReport(input: ReportInput): string {
  const { result, stats, comparisons, mapping } = input;
  const out: string[] = [];
  const push = (text: string) => out.push(text);
  const differing = comparisons.filter((c) => !c.equal);

  push('# Informe de la corrida en seco de M1\n');
  push(
    `Fecha ${input.date}. Todo lo de esta carpeta está fuera del repo. No se subió nada a Bunny ni a ninguna base.\n`,
  );
  push(
    input.stopped.length > 0
      ? `## Resultado\n\nCORRIDA DETENIDA. Los totales de lectura no cuadran, así que no se escribió el catálogo. ${input.stopped.map(noColon).join('. ')}.\n`
      : `## Resultado\n\nLa lectura cuadra con los cuatro totales del paso 2. ${differing.length === 0 ? 'Todos los conteos son iguales a los esperados.' : `${differing.length} conteos son distintos de los esperados y se explican abajo.`}\n`,
  );

  push('## Entradas con su huella sha256\n');
  push(
    table(
      ['Archivo', 'sha256'],
      input.inputs.map((i) => [i.name, i.sha256]),
    ),
  );

  push('## Conteos contra los esperados de la sección 8\n');
  push(
    table(
      ['Concepto', 'Esperado', 'Obtenido', 'Resultado'],
      comparisons.map((c) => [c.label, c.expected, c.obtained, c.equal ? 'igual' : 'distinto']),
    ),
  );
  push('Otros conteos\n');
  const extra: (keyof typeof LABELS)[] = [
    'coursesRejected',
    'classesPlaced',
    'classesHeld',
    'classesExcluded',
    'distinctVideosPlaced',
    'repeatedVideos',
    'normalizedUrls',
    'freeSamples',
    'quizzesPlaced',
    'quizzesHeld',
    'quizzesOnBlock',
    'quizzesEmpty',
    'questionsNoAnswerOrEmpty',
    'questionsWithIssues',
    'incompleteQuestions',
    'doubtfulCourses',
    'openQuestions',
  ];
  push(
    table(
      ['Concepto', 'Valor'],
      extra.map((k) => [LABELS[k], stats[k]]),
    ),
  );
  push(
    `Las clases suman ${stats.classesTotal}, de las cuales ${stats.classesPlaced} tienen bloque, ${stats.classesHeld} esperan ubicación y ${stats.classesExcluded} se excluyeron.\n`,
  );

  push('## Mapeo resultante\n');
  const rows: (string | number)[][] = [];
  for (const subject of result.placed.subjects) {
    for (const block of result.placed.blocks.filter((b) => b.subjectKey === subject.key)) {
      const lessons = result.placed.lessons.filter((l) => l.blockKey === block.key);
      const quizzes = result.placed.quizzes.filter(
        (q) => q.blockKey === block.key || lessons.some((l) => l.key === q.lessonKey),
      );
      rows.push([subject.title, block.title, lessons.length, quizzes.length, block.state]);
    }
  }
  push(table(['Materia', 'Bloque', 'Clases', 'Cuestionarios', 'Estado'], rows));

  push('## Dudosos y privados para que decida Paco\n');
  push('Cursos dudosos\n');
  const byCid = new Map(result.courses.map((c) => [c.cid, c]));
  push(
    table(
      ['Curso', 'Título', 'Motivo', 'Estado viejo', 'Lugar propuesto', 'Clases', 'Decisión'],
      mapping.doubtful.map((d) => {
        const c = byCid.get(d.cid);
        return [
          d.cid,
          d.title,
          d.reason,
          c?.status,
          c?.block ? c.block.replace('block:', '') : 'sin lugar, queda pendiente',
          c?.classes,
          d.decision,
        ];
      }),
    ),
  );
  push('Preguntas abiertas\n');
  push(
    table(
      ['Pregunta', 'Respuesta'],
      mapping.openQuestions.map((q) => [q.question, q.answer ?? 'sin respuesta']),
    ),
  );
  push(
    `Política para los privados en el archivo de mapeo ${mapping.privateCourses}. Mientras no sea publicar, quedan escondidos.\n`,
  );
  push('Cursos privados\n');
  push(
    table(
      ['Curso', 'Título', 'Lugar'],
      result.courses
        .filter((c) => c.private)
        .map((c) => [c.cid, c.title, c.block ? c.block.replace('block:', '') : 'pendiente']),
    ),
  );

  push('## Preguntas\n');
  push(
    table(
      ['Tipo', 'Cantidad'],
      [
        ['Una correcta', stats.questionsSingle],
        ['Verdadero o falso', stats.questionsTrueFalse],
        ['Varias correctas', stats.questionsMultiple],
        ['Completar sin respuesta', stats.questionsFillBlank],
        ['Vacías', stats.questionsEmpty],
      ],
    ),
  );
  push('Preguntas sin respuesta, vacías o con otro problema\n');
  const all = [...result.placed.quiz_questions, ...result.held.quiz_questions];
  const quizCourse = new Map(
    [...result.placed.quizzes, ...result.held.quizzes].map((q) => [q.key, q.legacy.cid]),
  );
  push(
    table(
      ['Curso', 'Pregunta', 'Tipo', 'Problemas', 'Enunciado'],
      all
        .filter((q) => q.issues.length > 0)
        .map((q) => [
          quizCourse.get(q.quizKey),
          q.legacyId,
          q.kind,
          q.issues.join(' y '),
          shorten(q.prompt, 60),
        ]),
    ),
  );

  push('## Revisión de texto\n');
  push(
    `Textos con forma de instrucción dirigida a una IA o a un sistema ${stats.instructionHits}. Enunciados que parecen incompletos ${stats.incompleteQuestions}.\n`,
  );
  push(
    table(
      ['Curso', 'Elemento', 'Dónde', 'Tipo', 'Motivo', 'Extracto'],
      result.textHits.map((h) => [h.cid, h.ref, h.where, h.kind, h.reason, h.excerpt]),
    ),
  );

  push('## Exclusiones\n');
  push(
    table(
      ['Curso', 'Nivel', 'Elemento', 'Título', 'Motivo'],
      result.exclusions.map((e) => [e.cid, e.kind, e.ref, e.title, e.reason]),
    ),
  );

  const lessonCourse = new Map(
    [...result.placed.lessons, ...result.held.lessons].map((l) => [l.key, l.legacy.cid]),
  );
  push('## PDF e imagen que faltan\n');
  push(
    table(
      ['Curso', 'Clase', 'Tipo', 'Título'],
      [...result.placed.lesson_assets, ...result.held.lesson_assets]
        .filter((a) => a.kind !== 'video')
        .map((a) => [lessonCourse.get(a.lessonKey), a.lessonKey, a.kind, a.title]),
    ),
  );

  push('## Avisos\n');
  const grouped = new Map<string, number>();
  for (const issue of result.issues)
    grouped.set(
      `${issue.level} ${issue.code}`,
      (grouped.get(`${issue.level} ${issue.code}`) ?? 0) + 1,
    );
  push(
    table(
      ['Nivel y código', 'Cantidad'],
      [...grouped].sort().map(([k, v]) => [k, v]),
    ),
  );
  push(
    table(
      ['Nivel', 'Código', 'Curso', 'Elemento', 'Mensaje'],
      result.issues
        .filter((i) => i.level !== 'info')
        .map((i) => [i.level, i.code, i.cid, i.ref, i.message]),
    ),
  );
  if (input.rejectedCourses.length > 0) {
    push('Cursos rechazados por forma\n');
    push(
      table(
        ['Posición', 'Curso', 'Motivo'],
        input.rejectedCourses.map((r) => [r.index, r.cid, r.message]),
      ),
    );
  }

  push('## Videos distintos para la subida a Bunny\n');
  push(
    table(
      ['Video de YouTube', 'Duración', 'Usos', 'Dónde se usa', 'Con bloque', 'Nota'],
      result.videos.map((v) => [
        `youtu.be/${v.youtubeId}`,
        formatDuration(v.durationSeconds),
        v.uses.length,
        v.uses.map((u) => `curso ${u.cid} lección ${u.lessonId}`).join(' y '),
        v.uses.some((u) => u.placed) ? 'sí' : 'no',
        [
          v.repaired ? 'dirección corregida' : '',
          v.normalized ? 'dirección normalizada' : '',
          v.uses.length > 1 ? 'repetido' : '',
        ]
          .filter(Boolean)
          .join(' y '),
      ]),
    ),
  );
  return out.join('\n');
}
