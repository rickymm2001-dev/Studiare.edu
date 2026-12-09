// Esquemas del catálogo de pregrado (F1). Las listas cerradas son las mismas que acepta la base, y las
// filas de ejemplo tienen la forma que devuelve Supabase
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BlockRowSchema,
  CATALOG_STATUSES,
  CatalogSlugSchema,
  LESSON_ASSET_KINDS,
  LessonAssetRowSchema,
  LessonRowSchema,
  StoragePathSchema,
  SubjectRowSchema,
} from './catalog';

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261210000001_course_catalog_access.sql', import.meta.url),
  'utf8',
);

/** Los valores de "check (<columna> in (...))" dentro del create table de una tabla */
function checkedValues(table: string, column: string): string[] {
  const start = migration.indexOf(`create table if not exists public.${table} (`);
  const end = migration.indexOf('\n);', start);
  if (start < 0 || end < 0) throw new Error(`La migración no crea la tabla ${table}`);
  const match = new RegExp(`check \\(${column} in \\(([^)]*)\\)\\)`).exec(
    migration.slice(start, end),
  );
  if (!match?.[1]) throw new Error(`La tabla ${table} no restringe ${column} con una lista`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1] ?? '');
}

const at = '2026-12-10T15:30:00.123456+00:00';
const subject = {
  id: '6f1c2a54-7b1e-4d0a-9a51-3c2b1a0f9e01',
  slug: 'anatomia-i',
  title: 'Anatomía I',
  description: '',
  instructor_id: null,
  status: 'published',
  position: 1,
  legacy_key: null,
  created_at: at,
  updated_at: at,
};
const lesson = {
  id: '6f1c2a54-7b1e-4d0a-9a51-3c2b1a0f9e03',
  block_id: '6f1c2a54-7b1e-4d0a-9a51-3c2b1a0f9e02',
  title: 'Mediastino',
  description: '',
  duration_seconds: 1200,
  position: 1,
  is_free_sample: false,
  status: 'draft',
  legacy_key: 'c53-l1',
  created_at: at,
  updated_at: at,
};
const video = {
  id: '6f1c2a54-7b1e-4d0a-9a51-3c2b1a0f9e04',
  lesson_id: lesson.id,
  kind: 'video',
  part: 1,
  title: '',
  duration_seconds: null,
  bunny_video_id: '0b8f6a2e-1c3d-4e5f-8a9b-0c1d2e3f4a5b',
  youtube_id: null,
  storage_path: null,
  legacy_key: null,
  created_at: at,
  updated_at: at,
};

describe('listas cerradas iguales a la base', () => {
  it('el estado de materia, bloque y clase', () => {
    for (const table of ['subjects', 'blocks', 'lessons']) {
      expect(checkedValues(table, 'status')).toEqual([...CATALOG_STATUSES]);
    }
  });

  it('el tipo de recurso de una clase', () => {
    expect(checkedValues('lesson_assets', 'kind')).toEqual([...LESSON_ASSET_KINDS]);
  });
});

describe('filas del catálogo', () => {
  it('acepta materia, bloque y clase como las devuelve Supabase', () => {
    expect(SubjectRowSchema.safeParse(subject).success).toBe(true);
    const { instructor_id: _owner, ...block } = subject;
    expect(
      BlockRowSchema.safeParse({
        ...block,
        id: lesson.block_id,
        subject_id: subject.id,
        slug: 'torax',
      }).success,
    ).toBe(true);
    expect(LessonRowSchema.safeParse(lesson).success).toBe(true);
  });

  it('rechaza un estado, un título vacío o una columna que la base no tiene', () => {
    expect(SubjectRowSchema.safeParse({ ...subject, status: 'archived' }).success).toBe(false);
    expect(SubjectRowSchema.safeParse({ ...subject, title: '   ' }).success).toBe(false);
    expect(LessonRowSchema.safeParse({ ...lesson, video_url: 'https://x' }).success).toBe(false);
  });

  it('el título cuenta sin los espacios de los lados, como char_length(btrim(title)) de la base', () => {
    expect(
      SubjectRowSchema.safeParse({ ...subject, title: `  ${'a'.repeat(120)}  ` }).success,
    ).toBe(true);
    expect(SubjectRowSchema.safeParse({ ...subject, title: 'a'.repeat(121) }).success).toBe(false);
    expect(SubjectRowSchema.safeParse({ ...subject, title: ' a ' }).success).toBe(true);
    expect(SubjectRowSchema.safeParse({ ...subject, title: '' }).success).toBe(false);
    // Un carácter fuera del plano básico cuenta como uno, como en la base
    expect(SubjectRowSchema.safeParse({ ...subject, title: '😀'.repeat(120) }).success).toBe(true);
    expect(LessonRowSchema.safeParse({ ...lesson, title: 'a'.repeat(161) }).success).toBe(false);
    expect(LessonRowSchema.safeParse({ ...lesson, title: ` ${'a'.repeat(160)} ` }).success).toBe(
      true,
    );
  });

  it('la clave de una materia es la misma regla que la base', () => {
    expect(CatalogSlugSchema.safeParse('biologia-celular').success).toBe(true);
    for (const bad of [
      'Biologia',
      'biologia--celular',
      '-biologia',
      'biologia_celular',
      'a'.repeat(81),
    ]) {
      expect(CatalogSlugSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('lo protegido de una clase', () => {
  it('un video lleva id de Bunny o de YouTube y no lleva ruta de Storage', () => {
    expect(LessonAssetRowSchema.safeParse(video).success).toBe(true);
    expect(
      LessonAssetRowSchema.safeParse({ ...video, bunny_video_id: null, youtube_id: 'dQw4w9WgXcQ' })
        .success,
    ).toBe(true);
    expect(LessonAssetRowSchema.safeParse({ ...video, storage_path: 'f1/s1/a.pdf' }).success).toBe(
      false,
    );
  });

  it('un video sin ninguna fuente no pasa', () => {
    expect(
      LessonAssetRowSchema.safeParse({ ...video, bunny_video_id: null, youtube_id: null }).success,
    ).toBe(false);
  });

  it('un PDF o una imagen sin ruta de Storage no pasan', () => {
    const noPath = { ...video, kind: 'pdf', bunny_video_id: null, storage_path: null };
    expect(LessonAssetRowSchema.safeParse(noPath).success).toBe(false);
    expect(LessonAssetRowSchema.safeParse({ ...noPath, kind: 'image' }).success).toBe(false);
    expect(
      LessonAssetRowSchema.safeParse({ ...noPath, kind: 'image', storage_path: 'a/b.png' }).success,
    ).toBe(true);
  });

  it('un PDF lleva ruta de Storage y no lleva id de video', () => {
    const pdf = {
      ...video,
      kind: 'pdf',
      bunny_video_id: null,
      storage_path: 'anatomia/torax/mediastino.pdf',
    };
    expect(LessonAssetRowSchema.safeParse(pdf).success).toBe(true);
    expect(LessonAssetRowSchema.safeParse({ ...pdf, youtube_id: 'dQw4w9WgXcQ' }).success).toBe(
      false,
    );
  });

  it('la ruta de Storage no sube de carpeta ni empieza en la raíz', () => {
    for (const bad of ['../otro/a.pdf', '/a.pdf', 'a/../../b.pdf', 'a b.pdf']) {
      expect(StoragePathSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('rechaza un id de Bunny que no es GUID', () => {
    expect(LessonAssetRowSchema.safeParse({ ...video, bunny_video_id: 'abc' }).success).toBe(false);
  });
});
