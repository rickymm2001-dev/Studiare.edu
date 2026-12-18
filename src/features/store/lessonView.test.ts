// La siguiente clase del temario a la que el alumno tiene acceso. La usa el botón que sale al final del video
import { describe, expect, it } from 'vitest';
import {
  nextOpenLesson,
  resolveLesson,
  type LessonSources,
  type SyllabusEntry,
} from './lessonView';
import { accessEntry, CATALOG, IDS, myCourses, NOW } from './testFixtures';

const entry = (id: string, patch: Partial<SyllabusEntry> = {}): SyllabusEntry => ({
  id,
  title: `Clase ${id}`,
  durationSeconds: 600,
  watchedPercent: null,
  seenMarked: false,
  current: false,
  locked: false,
  ...patch,
});

const sourcesWith = (...access: ReturnType<typeof accessEntry>[]): LessonSources => ({
  catalog: { ok: true, catalog: CATALOG },
  courses: { ok: true, courses: myCourses() },
  access: { ok: true, access },
});

describe('nextOpenLesson', () => {
  it('da la clase que sigue a la actual', () => {
    const syllabus = [entry('a'), entry('b', { current: true }), entry('c'), entry('d')];
    expect(nextOpenLesson(syllabus)).toEqual({ id: 'c', title: 'Clase c' });
  });

  it('se salta las clases con candado', () => {
    const syllabus = [
      entry('a', { current: true }),
      entry('b', { locked: true }),
      entry('c', { locked: true }),
      entry('d'),
    ];
    expect(nextOpenLesson(syllabus)).toEqual({ id: 'd', title: 'Clase d' });
  });

  it('no regresa a una clase anterior, aunque sea la única abierta', () => {
    const syllabus = [entry('a'), entry('b', { current: true }), entry('c', { locked: true })];
    expect(nextOpenLesson(syllabus)).toBeNull();
  });

  it('en la última clase, sin temario o sin clase actual no hay siguiente', () => {
    expect(nextOpenLesson([entry('a'), entry('b', { current: true })])).toBeNull();
    expect(nextOpenLesson([])).toBeNull();
    expect(nextOpenLesson([entry('a'), entry('b')])).toBeNull();
  });

  it('con el temario real, quien solo tiene dos clases no recibe la tercera', () => {
    const sources = sourcesWith();
    const first = resolveLesson(IDS.lesson1, sources, NOW);
    expect(first.kind).toBe('ready');
    if (first.kind !== 'ready') return;
    expect(nextOpenLesson(first.page.syllabus)).toEqual({ id: IDS.lesson2, title: 'Clase dos' });
    const second = resolveLesson(IDS.lesson2, sources, NOW);
    if (second.kind !== 'ready') throw new Error('la clase dos debería resolverse');
    // La tres existe en la vitrina, pero el alumno no la tiene
    expect(second.page.next).toEqual({ id: IDS.lesson3, title: 'Clase tres' });
    expect(nextOpenLesson(second.page.syllabus)).toBeNull();
  });

  it('con acceso a toda la materia sí ofrece la tercera', () => {
    const sources = sourcesWith(accessEntry());
    const second = resolveLesson(IDS.lesson2, sources, NOW);
    if (second.kind !== 'ready') throw new Error('la clase dos debería resolverse');
    expect(nextOpenLesson(second.page.syllabus)).toEqual({ id: IDS.lesson3, title: 'Clase tres' });
  });
});

// Un curso con tres unidades. La de en medio no tiene clases publicadas y se salta
const UNIT2 = {
  first: '33333333-3333-4333-8333-333333333341',
  second: '33333333-3333-4333-8333-333333333342',
  empty: '22222222-2222-4222-8222-222222222223',
} as const;

function threeUnits(sampleInLast = false): LessonSources['catalog'] {
  const subject = CATALOG.subjects[0];
  const first = subject?.blocks[0];
  const last = subject?.blocks[1];
  if (!subject || !first || !last) throw new Error('Falta la materia de prueba');
  const lesson = (id: string, title: string, position: number, isFreeSample: boolean) => ({
    id,
    blockId: last.id,
    title,
    description: '',
    durationSeconds: 600,
    position,
    isFreeSample,
    offer: null,
  });
  return {
    ok: true,
    catalog: {
      subjects: [
        {
          ...subject,
          blocks: [
            first,
            { ...last, id: UNIT2.empty, slug: 'bloque-vacio', title: 'Bloque vacío', position: 1 },
            {
              ...last,
              position: 2,
              lessons: [
                lesson(UNIT2.first, 'Clase cuatro', 0, false),
                lesson(UNIT2.second, 'Clase cinco', 1, sampleInLast),
              ],
            },
          ],
        },
      ],
    },
  };
}

const ready = (lessonId: string, sources: LessonSources) => {
  const resolved = resolveLesson(lessonId, sources, NOW);
  if (resolved.kind !== 'ready') throw new Error('la clase debería resolverse');
  return resolved.page;
};

describe('cruce entre unidades del mismo curso', () => {
  it('con acceso al curso, la última clase de la unidad sigue con la primera de la siguiente', () => {
    const sources = { ...sourcesWith(accessEntry()), catalog: threeUnits() };
    const page = ready(IDS.lesson3, sources);
    expect(page.next).toEqual({ id: UNIT2.first, title: 'Clase cuatro' });
    expect(page.nextUnit).toEqual({
      title: 'Bloque dos',
      slug: 'bloque-dos',
      firstOpen: { id: UNIT2.first, title: 'Clase cuatro' },
    });
    // El temario sigue siendo el de la unidad
    expect(page.syllabus.map((entry) => entry.id)).toEqual([IDS.lesson1, IDS.lesson2, IDS.lesson3]);
  });

  it('la primera clase de una unidad regresa a la última abierta de la anterior', () => {
    const sources = { ...sourcesWith(accessEntry()), catalog: threeUnits() };
    const page = ready(UNIT2.first, sources);
    expect(page.previous).toEqual({ id: IDS.lesson3, title: 'Clase tres' });
    expect(page.next).toEqual({ id: UNIT2.second, title: 'Clase cinco' });
    expect(page.nextUnit).toBeNull();
  });

  it('dentro de la unidad las vecinas son las de siempre', () => {
    const sources = { ...sourcesWith(accessEntry()), catalog: threeUnits() };
    const page = ready(IDS.lesson2, sources);
    expect(page.previous).toEqual({ id: IDS.lesson1, title: 'Clase uno' });
    expect(page.next).toEqual({ id: IDS.lesson3, title: 'Clase tres' });
    expect(page.nextUnit?.slug).toBe('bloque-dos');
  });

  it('sin acceso a la unidad siguiente no cruza a una clase con candado, pero dice que hay otra unidad', () => {
    // El alumno tiene solo las dos primeras clases de la unidad uno
    const sources = { ...sourcesWith(), catalog: threeUnits() };
    const page = ready(IDS.lesson3, sources);
    expect(page.next).toBeNull();
    expect(page.nextUnit).toEqual({ title: 'Bloque dos', slug: 'bloque-dos', firstOpen: null });
  });

  it('cruza a la primera clase abierta, aunque no sea la primera de la unidad', () => {
    const sources = { ...sourcesWith(), catalog: threeUnits(true) };
    const page = ready(IDS.lesson3, sources);
    expect(page.next).toEqual({ id: UNIT2.second, title: 'Clase cinco' });
    expect(page.nextUnit?.firstOpen).toEqual({ id: UNIT2.second, title: 'Clase cinco' });
  });

  it('hacia atrás se salta las clases con candado de la unidad anterior', () => {
    // Acceso solo a la unidad dos. De la uno el alumno tiene las clases uno y dos, no la tres
    const sources = {
      ...sourcesWith(accessEntry({ scope: 'block', blockId: IDS.block2 })),
      catalog: threeUnits(),
    };
    const page = ready(UNIT2.first, sources);
    expect(page.previous).toEqual({ id: IDS.lesson2, title: 'Clase dos' });
  });

  it('una unidad sin clases después no cuenta como siguiente unidad', () => {
    // La vitrina de siempre. El Bloque dos no tiene clases
    const page = ready(IDS.lesson3, sourcesWith(accessEntry()));
    expect(page.next).toBeNull();
    expect(page.nextUnit).toBeNull();
  });

  it('sin vitrina usa las unidades de Mis cursos', () => {
    const courses = myCourses();
    const subject = courses.subjects[0];
    if (!subject) throw new Error('Falta la materia de prueba');
    subject.blocks.push({
      id: IDS.block2,
      slug: 'bloque-dos',
      title: 'Bloque dos',
      position: 1,
      lessons: [
        {
          id: UNIT2.first,
          title: 'Clase cuatro',
          description: '',
          position: 0,
          durationSeconds: 600,
          endsAt: '2027-12-09T12:00:00Z',
          watchedSeconds: 0,
          watchedPercent: null,
        },
      ],
    });
    const sources: LessonSources = {
      catalog: { ok: false, reason: 'failed' },
      courses: { ok: true, courses },
      access: { ok: true, access: [] },
    };
    const page = ready(IDS.lesson2, sources);
    expect(page.next).toEqual({ id: UNIT2.first, title: 'Clase cuatro' });
    expect(page.nextUnit?.firstOpen).toEqual({ id: UNIT2.first, title: 'Clase cuatro' });
  });
});
