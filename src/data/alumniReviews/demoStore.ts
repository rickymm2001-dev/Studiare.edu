// La encuesta de exalumnos en el prototipo. Sin la nube configurada y fuera de producción (desarrollo y vistas previas),
// las respuestas se guardan solo en este navegador, para recorrer todo el camino sin tocar la base real ni mandar
// correos. Todo lo que trae de inicio es inventado y las pantallas lo dicen con su etiqueta
import { z } from 'zod';
import {
  ALUMNI_ADMIN_PAGE_SIZE,
  ALUMNI_STATUSES,
  ALUMNI_TEACHERS,
  type AlumniOptions,
  type AlumniReviewsApi,
  type AlumniTeacher,
} from './alumniReviews';

export const ALUMNI_DEMO_KEY = 'studiare.demo.alumni-reviews.v1';

const subject = (n: number, title: string, teacher: AlumniTeacher | null = null) => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  title,
  teacher,
});

/** Los cursos publicados hoy en el catálogo, con identificadores inventados */
export const ALUMNI_DEMO_OPTIONS: AlumniOptions = {
  subjects: [
    subject(1, 'Anatomía I'),
    subject(2, 'Anatomía II'),
    subject(3, 'Biología celular y molecular'),
    subject(4, 'Bioquímica'),
    subject(5, 'Estudios de laboratorio'),
    subject(6, 'Fisiología'),
    subject(7, 'Inmunología'),
    // El curso de Noé, que solo sale en su encuesta (/resena/noe)
    subject(8, 'Fisiología Médica', 'noe_ceballos'),
  ],
  researchOpen: true,
  researchDiscountPct: 15,
  researchQuestions: true,
};

const StoredSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    email: z.string().nullable(),
    teachers: z.array(z.enum(ALUMNI_TEACHERS)),
    subjectIds: z.array(z.string()),
    rating: z.number(),
    body: z.string(),
    research: z.boolean(),
    status: z.enum(ALUMNI_STATUSES),
    createdAt: z.string(),
  }),
);
type Stored = z.infer<typeof StoredSchema>;

const id = (n: number) => ALUMNI_DEMO_OPTIONS.subjects[n - 1]?.id ?? '';

const SEED: Stored = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Alumna de ejemplo',
    email: null,
    teachers: ['paco_aviles'],
    subjectIds: [id(3), id(4)],
    rating: 5,
    body: 'Texto de ejemplo. Aquí se lee la reseña de una persona que tomó Bioquímica y Biología celular.',
    research: false,
    status: 'published',
    createdAt: '2026-12-10T18:00:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    name: 'Alumno de ejemplo',
    email: 'ejemplo@correo.test',
    teachers: ['joss_millet'],
    subjectIds: [id(1)],
    rating: 4,
    body: 'Texto de ejemplo. Esta reseña espera tu aprobación y todavía no sale en ningún curso.',
    research: true,
    status: 'pending',
    createdAt: '2026-12-11T18:00:00Z',
  },
];

let memory: Stored | null = null;

function read(): Stored {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(ALUMNI_DEMO_KEY);
    const parsed = raw ? StoredSchema.safeParse(JSON.parse(raw)) : null;
    memory = parsed?.success ? parsed.data : SEED;
  } catch {
    memory = SEED;
  }
  return memory;
}

function write(next: Stored): void {
  memory = next;
  try {
    localStorage.setItem(ALUMNI_DEMO_KEY, JSON.stringify(next));
  } catch {
    // Sin almacenamiento, dura lo que dure la pestaña
  }
}

/** Deja el prototipo como al principio */
export function resetAlumniDemo(): void {
  memory = null;
  try {
    localStorage.removeItem(ALUMNI_DEMO_KEY);
  } catch {
    // No había nada guardado
  }
}

const titleOf = (subjectId: string) =>
  ALUMNI_DEMO_OPTIONS.subjects.find((item) => item.id === subjectId)?.title ?? '';

export const alumniDemoApi: AlumniReviewsApi = {
  options: () => Promise.resolve(ALUMNI_DEMO_OPTIONS),
  submit: (input) => {
    write([
      {
        id: crypto.randomUUID(),
        name: input.name,
        email: input.email === '' ? null : input.email,
        teachers: input.teachers,
        subjectIds: input.subjectIds,
        rating: input.rating,
        body: input.body,
        research: input.research,
        status: 'pending',
        createdAt: new Date().toISOString(),
      },
      ...read(),
    ]);
    return Promise.resolve({ ok: true, research: input.research ? 'joined' : 'none' });
  },
  forSubject: (subjectId) =>
    Promise.resolve(
      read().filter((row) => row.status === 'published' && row.subjectIds.includes(subjectId)),
    ),
  adminList: (status, page) => {
    const rows = read().filter((row) => row.status === status);
    const start = page * ALUMNI_ADMIN_PAGE_SIZE;
    return Promise.resolve({
      ok: true,
      value: {
        total: rows.length,
        rows: rows
          .slice(start, start + ALUMNI_ADMIN_PAGE_SIZE)
          .map((row) => ({ ...row, subjects: row.subjectIds.map(titleOf) })),
      },
    });
  },
  setStatus: (reviewId, status) => {
    write(read().map((row) => (row.id === reviewId ? { ...row, status } : row)));
    return Promise.resolve({ ok: true, value: true });
  },
  remove: (reviewId) => {
    write(read().filter((row) => row.id !== reviewId));
    return Promise.resolve({ ok: true, value: true });
  },
};
