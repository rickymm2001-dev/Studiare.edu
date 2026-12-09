// Conversión del panel viejo al catálogo nuevo de tres niveles (pasos 2 a 4, 7 y 8 de 8.2 del plan).
// Función pura. Recibe los datos ya leídos y el mapeo, y devuelve las tablas, los avisos y la lista de videos.
//
// Reglas de clase (8.1). Un curso de una o dos lecciones da una sola clase, la de dos va en dos partes
// con una pieza por parte. Un curso de tres lecciones o más da una clase por lección. Las clases entran al
// bloque que dice el mapeo, en el orden del mapeo.
// Reglas de cuestionario (7). Va a la clase si el curso es una sola clase o si su sección tiene una sola
// lección. Si la sección tiene varias, va al bloque y anota qué clases cubre.
import {
  LegacyAdminFileSchema,
  LegacyCatalogCourseSchema,
  LegacyCatalogSchema,
  LegacyCourseSchema,
  emptyTables,
  type ContentState,
  type InstructorRow,
  type LegacyCatalogCourse,
  type LegacyCourse,
  type LegacyInstructor,
  type LegacyLesson,
  type LegacyQuestion,
  type LegacyQuiz,
  type LessonAssetRow,
  type LessonRow,
  type MappingFile,
  type QuestionIssue,
  type QuestionKind,
  type QuizQuestionRow,
  type QuizRow,
  type Tables,
} from './legacy-schema.ts';
import {
  cleanBody,
  cleanTitle,
  extractYoutubeId,
  parseDuration,
  scanIncomplete,
  scanInstructionShape,
  shorten,
  slugify,
  type TextFinding,
} from './legacy-util.ts';

export type IssueLevel = 'error' | 'aviso' | 'info';

export interface Issue {
  level: IssueLevel;
  code: string;
  cid: string | null;
  ref: string | null;
  message: string;
}

export interface Exclusion {
  kind: 'leccion' | 'clase' | 'curso';
  cid: string;
  ref: string;
  title: string;
  reason: string;
}

export interface TextHit extends TextFinding {
  cid: string;
  ref: string;
  where: string;
  excerpt: string;
}

export interface VideoUse {
  cid: string;
  lessonId: string;
  courseTitle: string;
  lessonTitle: string;
  lessonKey: string;
  part: number;
  /** Cierto si la clase ya tiene bloque. Falso si está en pendientes */
  placed: boolean;
}

export interface VideoEntry {
  youtubeId: string;
  durationSeconds: number | null;
  repaired: boolean;
  normalized: boolean;
  uses: VideoUse[];
}

export interface CourseSummary {
  cid: string;
  title: string;
  status: string;
  lessons: number;
  quizzes: number;
  questions: number;
  sections: number;
  /** Clases del curso antes de quitar basura */
  classes: number;
  placement: 'colocado' | 'pendiente' | 'excluido';
  subject: string | null;
  block: string | null;
  doubtful: boolean;
  private: boolean;
}

export interface ConvertInput {
  courses: LegacyCourse[];
  catalog: LegacyCatalogCourse[];
  instructors: LegacyInstructor[];
  mapping: MappingFile;
  /** Slugs de la lista de categorías viejas, para avisar de las que no existen. Opcional */
  categorySlugs?: string[];
}

export interface ConvertResult {
  instructors: InstructorRow[];
  placed: Tables;
  held: Tables;
  exclusions: Exclusion[];
  issues: Issue[];
  textHits: TextHit[];
  videos: VideoEntry[];
  courses: CourseSummary[];
}

// ---------------------------------------------------------------------------------------------------
// Lectura y validación de los archivos
// ---------------------------------------------------------------------------------------------------

export interface ParsedAdmin {
  courses: LegacyCourse[];
  rejected: { index: number; cid: string | null; message: string }[];
}

export function parseAdmin(json: unknown): ParsedAdmin {
  const file = LegacyAdminFileSchema.parse(json);
  const courses: LegacyCourse[] = [];
  const rejected: ParsedAdmin['rejected'] = [];
  const seen = new Set<string>();
  file.cursos.forEach((raw, index) => {
    const result = LegacyCourseSchema.safeParse(raw);
    const cid = typeof raw === 'object' && raw !== null && 'cid' in raw ? String(raw.cid) : null;
    if (!result.success) {
      rejected.push({ index, cid, message: result.error.issues[0]?.message ?? 'inválido' });
      return;
    }
    if (seen.has(result.data.cid)) {
      rejected.push({ index, cid: result.data.cid, message: 'Curso repetido en el archivo' });
      return;
    }
    seen.add(result.data.cid);
    courses.push(result.data);
  });
  return { courses, rejected };
}

export function parseCatalog(json: unknown): {
  catalog: LegacyCatalogCourse[];
  rejected: number;
} {
  const raw = LegacyCatalogSchema.parse(json);
  const catalog: LegacyCatalogCourse[] = [];
  let rejected = 0;
  for (const item of raw) {
    const result = LegacyCatalogCourseSchema.safeParse(item);
    if (result.success) catalog.push(result.data);
    else rejected += 1;
  }
  return { catalog, rejected };
}

// ---------------------------------------------------------------------------------------------------
// Preguntas
// ---------------------------------------------------------------------------------------------------

const TRUE_FALSE = new Set(['verdadero', 'falso']);

export function convertQuestion(
  q: LegacyQuestion,
  quizKey: string,
  order: number,
): QuizQuestionRow {
  const issues: QuestionIssue[] = [];
  const options = q.opts.map(cleanTitle);
  let kind: QuestionKind;
  if (q.type === 'single_choice') {
    const normalized = options.map(slugify);
    kind =
      options.length === 2 &&
      normalized.every((o) => TRUE_FALSE.has(o)) &&
      new Set(normalized).size === 2
        ? 'true_false'
        : 'single';
  } else if (q.type === 'multiple_choice') kind = 'multiple';
  else if (q.type === 'fill_in_the_blank') kind = 'fill_blank';
  else {
    kind = 'single';
    issues.push('tipo_desconocido');
  }

  const correct: number[] = [];
  for (const number of q.correct) {
    const position = number - 1;
    if (position < 0 || position >= options.length) {
      if (!issues.includes('correcta_fuera_de_rango')) issues.push('correcta_fuera_de_rango');
    } else if (!correct.includes(position)) correct.push(position);
  }
  correct.sort((a, b) => a - b);

  if (options.some((option) => option === '')) issues.push('opcion_vacia');
  const distinct = new Set(options.map((option) => slugify(option) || option));
  if (distinct.size < options.length) issues.push('opciones_repetidas');

  let acceptedAnswers: string[] = [];
  if (kind === 'fill_blank') {
    acceptedAnswers = correct.map((position) => options[position] ?? '').filter(Boolean);
    if (acceptedAnswers.length === 0) issues.push('sin_respuesta');
  } else if (options.length === 0) {
    issues.push('vacia');
  } else if (kind === 'multiple') {
    if (correct.length < 2) issues.push('varias_con_menos_de_dos');
  } else if (correct.length !== 1) {
    issues.push('una_correcta_invalida');
  }

  return {
    key: `question:q${q.id}`,
    quizKey,
    order,
    kind,
    prompt: cleanBody(q.q) ?? '',
    options: kind === 'fill_blank' ? [] : options,
    correct: kind === 'fill_blank' ? [] : correct,
    acceptedAnswers,
    explanation: null,
    biasTags: [],
    issues,
    legacyId: q.id,
  };
}

// ---------------------------------------------------------------------------------------------------
// Conversión
// ---------------------------------------------------------------------------------------------------

interface Placement {
  subjectKey: string;
  blockKey: string;
  subjectIndex: number;
}

type LessonVerdict =
  | { ok: true; kind: 'video'; youtubeId: string; repaired: boolean; normalized: boolean }
  | { ok: true; kind: 'pdf' | 'image' }
  | { ok: false; reason: string };

export function classifyLesson(lesson: LegacyLesson): LessonVerdict {
  const type = lesson.lesson_type ?? '';
  if (type === 'video-url') {
    if ((lesson.lesson_provider ?? 'youtube') !== 'youtube') {
      return { ok: false, reason: `Proveedor de video ${lesson.lesson_provider} no admitido` };
    }
    const ref = extractYoutubeId(lesson.video_url ?? '');
    if (!ref) return { ok: false, reason: 'La dirección del video no trae un id de YouTube' };
    return {
      ok: true,
      kind: 'video',
      youtubeId: ref.id,
      repaired: ref.repaired,
      normalized: ref.normalized,
    };
  }
  if (type.startsWith('other-pdf')) return { ok: true, kind: 'pdf' };
  if (type.startsWith('other-img')) return { ok: true, kind: 'image' };
  if (type === '' && !lesson.video_url) return { ok: false, reason: 'Lección sin tipo ni video' };
  return { ok: false, reason: `Tipo de lección ${type || 'vacío'} no admitido` };
}

function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function mostCommon(values: number[]): number | null {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: number | null = null;
  let bestCount = 0;
  for (const [value, count] of [...counts].sort((a, b) => a[0] - b[0])) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

export function convertCatalog(input: ConvertInput): ConvertResult {
  const { mapping } = input;
  const issues: Issue[] = [];
  const exclusions: Exclusion[] = [];
  const textHits: TextHit[] = [];
  const videoMap = new Map<string, VideoEntry>();
  const summaries: CourseSummary[] = [];
  const placed = emptyTables();
  const held = emptyTables();
  const catalogById = new Map(input.catalog.map((course) => [String(course.id), course]));
  const instructorById = new Map(
    input.instructors.map((instructor) => [instructor.id, instructor]),
  );
  const categorySlugs = input.categorySlugs ? new Set(input.categorySlugs) : null;

  const issue = (
    level: IssueLevel,
    code: string,
    cid: string | null,
    ref: string | null,
    message: string,
  ) => issues.push({ level, code, cid, ref, message });
  const hit = (cid: string, ref: string, where: string, text: string, findings: TextFinding[]) => {
    for (const finding of findings) {
      textHits.push({ ...finding, cid, ref, where, excerpt: shorten(text, 70) });
    }
  };

  // Ubicación de cada curso
  const placements = new Map<string, Placement>();
  mapping.subjects.forEach((subject, subjectIndex) => {
    const subjectKey = `subject:${subject.slug}`;
    subject.blocks.forEach((block) => {
      const blockKey = `block:${subject.slug}/${block.slug}`;
      for (const cid of block.courses) placements.set(cid, { subjectKey, blockKey, subjectIndex });
    });
  });
  const doubtById = new Map(mapping.doubtful.map((item) => [item.cid, item]));
  const courseById = new Map(input.courses.map((course) => [course.cid, course]));

  // Orden de proceso. Primero lo ubicado en el orden del mapeo, después el resto por id
  const ordered: string[] = [];
  for (const subject of mapping.subjects)
    for (const block of subject.blocks) for (const cid of block.courses) ordered.push(cid);
  const orderedSet = new Set(ordered);
  for (const course of [...input.courses].sort((a, b) => Number(a.cid) - Number(b.cid))) {
    if (!orderedSet.has(course.cid)) ordered.push(course.cid);
  }

  const lessonOrderByBlock = new Map<string, number>();
  const heldOrder = { lessons: 0 };
  const quizOrderByScope = new Map<string, number>();
  const blockStates = new Map<string, ContentState[]>();
  const subjectStates = new Map<string, ContentState[]>();
  const subjectOwners = new Map<string, number[]>();

  for (const cid of ordered) {
    const course = courseById.get(cid);
    if (!course) continue;
    const title = cleanTitle(course.course.title);
    const doubt = doubtById.get(cid);
    const isPrivate = course.course.status === 'private';
    const sections = course.secs;
    const lessonCount = sections.reduce(
      (n, s) => n + s.items.filter((i) => i.k === 'lesson').length,
      0,
    );
    const quizCount = sections.reduce(
      (n, s) => n + s.items.filter((i) => i.k === 'quiz').length,
      0,
    );
    const questionCount = sections.reduce(
      (n, s) => n + s.items.reduce((m, i) => m + (i.k === 'quiz' ? i.questions.length : 0), 0),
      0,
    );
    const placement = doubt?.decision === 'excluir' ? undefined : placements.get(cid);
    const summary: CourseSummary = {
      cid,
      title,
      status: course.course.status,
      lessons: lessonCount,
      quizzes: quizCount,
      questions: questionCount,
      sections: sections.length,
      classes: lessonCount <= 2 ? (lessonCount === 0 ? 0 : 1) : lessonCount,
      placement: doubt?.decision === 'excluir' ? 'excluido' : placement ? 'colocado' : 'pendiente',
      subject: placement ? placement.subjectKey : null,
      block: placement ? placement.blockKey : null,
      doubtful: doubt !== undefined,
      private: isPrivate,
    };
    summaries.push(summary);

    if (summary.placement === 'excluido') {
      exclusions.push({
        kind: 'curso',
        cid,
        ref: `course:${cid}`,
        title,
        reason: 'Excluido por decisión en el mapeo',
      });
      continue;
    }

    const target = placement ? placed : held;
    const blockKey = placement ? placement.blockKey : null;
    const state: ContentState =
      isPrivate && mapping.privateCourses !== 'publicar' ? 'hidden' : 'draft';
    if (placement) {
      pushTo(blockStates, placement.blockKey, state);
      pushTo(subjectStates, placement.subjectKey, state);
    }

    // Catálogo y su cruce con el panel
    const catalog = catalogById.get(cid);
    const freeInCatalog = new Set<string>();
    if (!catalog) {
      issue('aviso', 'curso_sin_catalogo', cid, null, 'El curso no aparece en catalogo.json');
    } else {
      for (const section of catalog.temario)
        for (const lesson of section.lecciones)
          if (lesson.vista_previa_gratuita) freeInCatalog.add(String(lesson.id));
      const instructorId = catalog.instructores[0]?.id;
      if (instructorId !== undefined) {
        if (!instructorById.has(instructorId)) {
          issue(
            'aviso',
            'instructor_desconocido',
            cid,
            null,
            `El instructor ${instructorId} no está en instructores.json`,
          );
        }
        if (placement) {
          const list = subjectOwners.get(placement.subjectKey) ?? [];
          list.push(instructorId);
          subjectOwners.set(placement.subjectKey, list);
        }
      }
      const category = catalog.categoria ?? null;
      if (category && categorySlugs && !categorySlugs.has(category)) {
        issue(
          'info',
          'categoria_desconocida',
          cid,
          null,
          `La categoría ${category} no está en categorias.json`,
        );
      }
      if (category && placement) {
        const subjectSlug = placement.subjectKey.replace('subject:', '');
        if (!slugify(category).startsWith(subjectSlug.split('-')[0] ?? subjectSlug)) {
          issue(
            'info',
            'categoria_distinta',
            cid,
            null,
            `El curso venía en ${category} y queda en ${subjectSlug}`,
          );
        }
      }
    }

    hit(cid, `course:${cid}`, 'título del curso', title, scanInstructionShape(title));
    const description = cleanBody(course.course.description);
    if (description)
      hit(
        cid,
        `course:${cid}`,
        'descripción del curso',
        description,
        scanInstructionShape(description),
      );

    if (lessonCount === 0)
      issue('aviso', 'curso_sin_lecciones', cid, null, 'El curso no trae lecciones');

    // Lecciones en bruto con su sección
    const rawLessons: { lesson: LegacyLesson; section: (typeof sections)[number] }[] = [];
    for (const section of sections)
      for (const item of section.items)
        if (item.k === 'lesson') rawLessons.push({ lesson: item, section });
    const single = rawLessons.length <= 2;
    const groups = single
      ? rawLessons.length
        ? [rawLessons]
        : []
      : rawLessons.map((raw) => [raw]);

    const classKeyByLessonId = new Map<string, string>();
    const aliveClassKeys = new Set<string>();
    const classKeysInOrder: string[] = [];

    for (const group of groups) {
      const first = group[0];
      if (!first) continue;
      const classKey = single ? `lesson:c${cid}` : `lesson:c${cid}-l${first.lesson.id}`;
      for (const raw of group) classKeyByLessonId.set(raw.lesson.id, classKey);
      classKeysInOrder.push(classKey);

      const assets: LessonAssetRow[] = [];
      let part = 0;
      for (const { lesson } of group) {
        const lessonTitle = cleanTitle(lesson.title);
        const verdict = classifyLesson(lesson);
        if (!verdict.ok) {
          exclusions.push({
            kind: 'leccion',
            cid,
            ref: `lesson:${lesson.id}`,
            title: lessonTitle,
            reason: verdict.reason,
          });
          issue(
            'aviso',
            'leccion_excluida',
            cid,
            `lesson:${lesson.id}`,
            `${lessonTitle || 'Sin título'}. ${verdict.reason}`,
          );
          continue;
        }
        part += 1;
        const free = lesson.free_lesson === '1' || freeInCatalog.has(lesson.id);
        const duration = parseDuration(lesson.duration);
        if (lesson.duration !== undefined && duration === null) {
          issue(
            'aviso',
            'duracion_invalida',
            cid,
            `lesson:${lesson.id}`,
            'La duración no tiene la forma HH:MM:SS',
          );
        }
        if (duration !== null && duration > 5 * 3600) {
          issue(
            'aviso',
            'duracion_sospechosa',
            cid,
            `lesson:${lesson.id}`,
            `La duración dice ${lesson.duration}, parece un error de captura`,
          );
        }
        const row: LessonAssetRow = {
          key: `asset:l${lesson.id}`,
          lessonKey: classKey,
          kind: verdict.kind,
          part,
          title: lessonTitle || title,
          durationSeconds: duration,
          legacyFreePreview: free,
          youtubeId: verdict.kind === 'video' ? verdict.youtubeId : null,
          bunnyVideoId: null,
          storagePath: null,
          sourceMissing: verdict.kind !== 'video',
          legacyLessonId: lesson.id,
        };
        assets.push(row);
        if (verdict.kind === 'video') {
          const entry =
            videoMap.get(verdict.youtubeId) ??
            ({
              youtubeId: verdict.youtubeId,
              durationSeconds: duration,
              repaired: false,
              normalized: false,
              uses: [],
            } satisfies VideoEntry);
          entry.repaired ||= verdict.repaired;
          entry.normalized ||= verdict.normalized;
          entry.uses.push({
            cid,
            lessonId: lesson.id,
            courseTitle: title,
            lessonTitle,
            lessonKey: classKey,
            part,
            placed: placement !== undefined,
          });
          videoMap.set(verdict.youtubeId, entry);
        } else {
          issue(
            'info',
            'archivo_faltante',
            cid,
            `lesson:${lesson.id}`,
            `${verdict.kind === 'pdf' ? 'PDF' : 'Imagen'} sin archivo, lo da Paco`,
          );
        }
        const summaryText = cleanBody(lesson.summary);
        if (summaryText)
          hit(
            cid,
            `lesson:${lesson.id}`,
            'resumen de la lección',
            summaryText,
            scanInstructionShape(summaryText),
          );
        hit(
          cid,
          `lesson:${lesson.id}`,
          'título de la lección',
          lessonTitle,
          scanInstructionShape(lessonTitle),
        );
      }

      if (assets.length === 0) {
        exclusions.push({
          kind: 'clase',
          cid,
          ref: classKey,
          title: single ? title : cleanTitle(first.lesson.title),
          reason: 'Ninguna pieza de la clase se pudo convertir',
        });
        continue;
      }
      aliveClassKeys.add(classKey);

      const classTitle = single ? title : cleanTitle(first.lesson.title) || title;
      if (classTitle === '')
        issue('aviso', 'titulo_vacio', cid, classKey, 'La clase quedó sin título');
      const durations = assets.map((asset) => asset.durationSeconds);
      const allFree = assets.every((asset) => asset.legacyFreePreview);
      const someFree = assets.some((asset) => asset.legacyFreePreview);
      if (someFree && !allFree) {
        issue(
          'aviso',
          'muestra_gratis_parcial',
          cid,
          classKey,
          'Solo una parte de la clase era vista previa gratuita. La clase no se marcó como muestra',
        );
      }
      const blockKeyForOrder = blockKey ?? 'held';
      const nextOrder = blockKey
        ? (lessonOrderByBlock.get(blockKeyForOrder) ?? 0) + 1
        : ++heldOrder.lessons;
      if (blockKey) lessonOrderByBlock.set(blockKeyForOrder, nextOrder);
      const row: LessonRow = {
        key: classKey,
        blockKey,
        title: classTitle,
        description: single
          ? (description ?? cleanBody(course.course.short_description))
          : cleanBody(first.lesson.summary),
        order: nextOrder,
        durationSeconds: durations.some((d) => d !== null)
          ? durations.reduce<number>((sum, d) => sum + (d ?? 0), 0)
          : null,
        isFreeSample: allFree,
        state,
        legacy: {
          cid,
          lessonIds: group.map((raw) => raw.lesson.id),
          section: single ? null : cleanTitle(first.section.title) || null,
          courseTitle: title,
        },
      };
      target.lessons.push(row);
      target.lesson_assets.push(...assets);
    }

    // Cuestionarios
    for (const section of sections) {
      const lessonsInSection = section.items.filter((i): i is LegacyLesson => i.k === 'lesson');
      for (const item of section.items) {
        if (item.k !== 'quiz') continue;
        const quiz: LegacyQuiz = item;
        const sectionClassKeys = [
          ...new Set(
            lessonsInSection
              .map((l) => classKeyByLessonId.get(l.id))
              .filter((k): k is string => !!k),
          ),
        ].filter((k) => aliveClassKeys.has(k));
        const onlyAlive = aliveClassKeys.size === 1 ? [...aliveClassKeys][0] : undefined;
        const onClass =
          (single ? onlyAlive : undefined) ??
          (!single && lessonsInSection.length === 1 && sectionClassKeys.length === 1
            ? sectionClassKeys[0]
            : undefined) ??
          null;
        const scope = onClass ? 'lesson' : 'block';
        const scopeKey = onClass ?? blockKey ?? `course:${cid}`;
        const order = (quizOrderByScope.get(scopeKey) ?? 0) + 1;
        quizOrderByScope.set(scopeKey, order);
        const quizKey = `quiz:q${quiz.id}`;
        const marks = quiz.total_marks === undefined ? null : Number.parseInt(quiz.total_marks, 10);
        if (scope === 'block') {
          issue(
            'info',
            'cuestionario_a_bloque',
            cid,
            quizKey,
            'La sección tiene varias clases, el cuestionario va al bloque',
          );
        }
        if (quiz.questions.length === 0) {
          issue(
            'aviso',
            'cuestionario_sin_preguntas',
            cid,
            quizKey,
            `El cuestionario ${cleanTitle(quiz.title)} no trae preguntas`,
          );
        }
        if (marks !== null && !Number.isNaN(marks) && marks !== quiz.questions.length) {
          issue(
            'info',
            'puntos_distintos',
            cid,
            quizKey,
            `Puntos ${marks} y preguntas ${quiz.questions.length}`,
          );
        }
        const seconds = parseDuration(quiz.quiz_duration);
        const retakes =
          quiz.number_of_quiz_retakes === undefined
            ? null
            : Number.parseInt(quiz.number_of_quiz_retakes, 10);
        const instructions = cleanBody(quiz.summary);
        const quizTitle = cleanTitle(quiz.title);
        hit(cid, quizKey, 'título del cuestionario', quizTitle, scanInstructionShape(quizTitle));
        if (instructions)
          hit(
            cid,
            quizKey,
            'indicaciones del cuestionario',
            instructions,
            scanInstructionShape(instructions),
          );
        const row: QuizRow = {
          key: quizKey,
          scope,
          lessonKey: onClass,
          blockKey: scope === 'block' ? blockKey : null,
          title: quizTitle,
          instructions,
          timeLimitSeconds: seconds && seconds > 0 ? seconds : null,
          legacyRetakes: retakes !== null && !Number.isNaN(retakes) ? retakes : null,
          legacyTotalMarks: marks !== null && !Number.isNaN(marks) ? marks : null,
          order,
          state,
          coversLessonKeys: scope === 'block' ? sectionClassKeys : [],
          legacy: { cid, quizId: quiz.id },
        };
        target.quizzes.push(row);
        quiz.questions.forEach((q, index) => {
          const question = convertQuestion(q, quizKey, index + 1);
          target.quiz_questions.push(question);
          const ref = question.key;
          hit(cid, ref, 'enunciado', q.q, [
            ...scanInstructionShape(q.q),
            ...scanIncomplete(q.q, { fillBlank: question.kind === 'fill_blank' }),
          ]);
          q.opts.forEach((option, i) => {
            hit(cid, ref, `opción ${i + 1}`, option, scanInstructionShape(option));
          });
        });
      }
    }
  }

  // Materias y bloques, solo con lo que tiene clases o está en el mapeo
  const instructorsUsed = new Set<number>();
  mapping.subjects.forEach((subject, subjectIndex) => {
    const key = `subject:${subject.slug}`;
    const owners = subjectOwners.get(key) ?? [];
    const distinctOwners = new Set(owners);
    if (distinctOwners.size > 1) {
      issue(
        'aviso',
        'instructores_varios',
        null,
        key,
        `La materia ${subject.title} trae varios instructores`,
      );
    }
    const owner = mostCommon(owners);
    if (owner !== null) instructorsUsed.add(owner);
    const states = subjectStates.get(key) ?? [];
    placed.subjects.push({
      key,
      title: subject.title,
      order: subjectIndex + 1,
      state: states.length > 0 && states.every((s) => s === 'hidden') ? 'hidden' : 'draft',
      ownerLegacyInstructorId: owner,
    });
    subject.blocks.forEach((block, blockIndex) => {
      const blockKey = `block:${subject.slug}/${block.slug}`;
      const blockStatesList = blockStates.get(blockKey) ?? [];
      placed.blocks.push({
        key: blockKey,
        subjectKey: key,
        title: block.title,
        order: blockIndex + 1,
        state:
          blockStatesList.length > 0 && blockStatesList.every((s) => s === 'hidden')
            ? 'hidden'
            : 'draft',
      });
    });
  });

  const instructors: InstructorRow[] = [...instructorsUsed]
    .sort((a, b) => a - b)
    .flatMap((id) => {
      const instructor = instructorById.get(id);
      return instructor
        ? [
            {
              legacyId: id,
              name: cleanTitle(instructor.nombre),
              bioShort: cleanBody(instructor.biografia_corta ?? undefined),
              bio: cleanBody(instructor.biografia ?? undefined),
            },
          ]
        : [];
    });

  // Cuestionarios sin clase viva y sin bloque que quedaron en pendientes mantienen su forma
  return {
    instructors,
    placed,
    held,
    exclusions,
    issues,
    textHits,
    videos: [...videoMap.values()],
    courses: summaries,
  };
}
