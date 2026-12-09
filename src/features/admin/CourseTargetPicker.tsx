// Elige una clase, un bloque o una materia con selectores en cascada, para dar un acceso o crear un producto.
// Las materias salen de admin_list_subjects y los bloques y clases se piden al elegir su padre. Con las
// herramientas o todos los cursos no pide nada
import { useState } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { CatalogOption, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { SelectField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { FailureNotice } from './CourseAdminShared';
import { text, useCourseAdminLoad } from './courseAdminState';

export type TargetKind = 'lesson' | 'block' | 'subject';

const copy = text.access;

export function CourseTargetPicker({
  api,
  kind,
  onChange,
  error,
}: {
  api: CourseAdminApi;
  /** Qué se elige. null en herramientas y todos los cursos, que no piden destino */
  kind: TargetKind | null;
  /** El id elegido, o null mientras falte alguno de los pasos. Quien lo usa lo pone en null al cambiar kind y le da key={kind} */
  onChange: (id: string | null) => void;
  error?: string | null;
}) {
  const [subjectId, setSubjectId] = useState('');
  const [blockId, setBlockId] = useState('');
  const [lessonId, setLessonId] = useState('');
  const subjects = useCourseAdminLoad(
    () => (kind ? api.listSubjects() : Promise.resolve({ ok: true as const, value: [] })),
    kind ? 'on' : 'off',
  );
  const needsBlock = kind === 'block' || kind === 'lesson';
  const none = (): Promise<CourseAdminResult<CatalogOption[]>> =>
    Promise.resolve({ ok: true, value: [] });
  const blocks = useCourseAdminLoad(
    () => (needsBlock && subjectId ? api.listBlocks(subjectId) : none()),
    `b-${subjectId}-${needsBlock ? '1' : '0'}`,
  );
  const lessons = useCourseAdminLoad(
    () => (kind === 'lesson' && blockId ? api.listLessons(blockId) : none()),
    `l-${blockId}`,
  );

  if (kind === null) return null;
  if (subjects.state.status === 'loading') return <LoadingState label={copy.loadingOptions} />;
  if (subjects.state.status === 'failed') {
    return <FailureNotice failure={subjects.state.failure} onRetry={subjects.reload} />;
  }

  const pick = (rows: CatalogOption[]) => [
    { value: '', label: copy.choosePlaceholder },
    ...rows.map((row) => ({ value: row.id, label: row.title })),
  ];
  const subjectOptions = pick(subjects.state.value.map((s) => ({ id: s.id, title: s.title, status: s.status })));

  return (
    <div className="flex flex-col gap-3">
      <SelectField
        label={copy.subjectLabel}
        value={subjectId}
        options={subjectOptions}
        error={kind === 'subject' ? (error ?? null) : null}
        onChange={(event) => {
          const next = event.target.value;
          setSubjectId(next);
          setBlockId('');
          setLessonId('');
          onChange(kind === 'subject' && next ? next : null);
        }}
      />
      {needsBlock && subjectId ? (
        blocks.state.status === 'ready' ? (
          <SelectField
            label={copy.blockLabel}
            value={blockId}
            options={pick(blocks.state.value)}
            hint={blocks.state.value.length === 0 ? copy.noOptions : undefined}
            error={kind === 'block' ? (error ?? null) : null}
            onChange={(event) => {
              const next = event.target.value;
              setBlockId(next);
              setLessonId('');
              onChange(kind === 'block' && next ? next : null);
            }}
          />
        ) : blocks.state.status === 'failed' ? (
          <p role="alert" className="text-sm text-danger">
            {text.failed.unknown}
          </p>
        ) : (
          <LoadingState label={copy.loadingOptions} />
        )
      ) : null}
      {kind === 'lesson' && blockId ? (
        lessons.state.status === 'ready' ? (
          <SelectField
            label={copy.lessonLabel}
            value={lessonId}
            options={pick(lessons.state.value)}
            hint={lessons.state.value.length === 0 ? copy.noOptions : undefined}
            error={error ?? null}
            onChange={(event) => {
              const next = event.target.value;
              setLessonId(next);
              onChange(next || null);
            }}
          />
        ) : lessons.state.status === 'failed' ? (
          <p role="alert" className="text-sm text-danger">
            {text.failed.unknown}
          </p>
        ) : (
          <LoadingState label={copy.loadingOptions} />
        )
      ) : null}
    </div>
  );
}
