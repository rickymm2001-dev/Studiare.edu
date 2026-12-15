// Elige un curso, una de sus unidades o una de sus clases con selectores en cascada, para dar un acceso. Con solo el curso
// abre todo, y cada selector que sigue lo acorta. Las unidades y las clases se piden al elegir lo de antes
import { useState } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { CatalogOption, CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { SelectField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { FailureNotice } from './CourseAdminShared';
import { text, useCourseAdminLoad } from './courseAdminState';

export interface CourseTarget {
  kind: 'subject' | 'block' | 'lesson';
  id: string;
}

const copy = text.access;

const optionsOf = (first: string, rows: readonly { id: string; title: string }[]) => [
  { value: '', label: first },
  ...rows.map((row) => ({ value: row.id, label: row.title })),
];

const nothing = (): Promise<CourseAdminResult<CatalogOption[]>> =>
  Promise.resolve({ ok: true, value: [] });

export function CourseTargetPicker({
  api,
  onChange,
  error,
}: {
  api: CourseAdminApi;
  /** Lo elegido, o null mientras no se elija un curso */
  onChange: (target: CourseTarget | null) => void;
  error?: string | null;
}) {
  const [subjectId, setSubjectId] = useState('');
  const [blockId, setBlockId] = useState('');
  const [lessonId, setLessonId] = useState('');
  const subjects = useCourseAdminLoad(() => api.listSubjects(), 'cursos');
  const blocks = useCourseAdminLoad(
    () => (subjectId ? api.listBlocks(subjectId) : nothing()),
    `b-${subjectId}`,
  );
  const lessons = useCourseAdminLoad(
    () => (blockId ? api.listLessons(blockId) : nothing()),
    `l-${blockId}`,
  );

  if (subjects.state.status === 'loading') return <LoadingState label={copy.loadingOptions} />;
  if (subjects.state.status === 'failed') {
    return <FailureNotice failure={subjects.state.failure} onRetry={subjects.reload} />;
  }

  return (
    <div className="flex flex-wrap gap-x-3 gap-y-4">
      <SelectField
        className="min-w-0 flex-1 basis-56"
        label={copy.subjectLabel}
        value={subjectId}
        options={optionsOf(copy.choosePlaceholder, subjects.state.value)}
        error={error ?? null}
        onChange={(event) => {
          const id = event.target.value;
          setSubjectId(id);
          setBlockId('');
          setLessonId('');
          onChange(id ? { kind: 'subject', id } : null);
        }}
      />
      {subjectId ? (
        <NextStep
          load={blocks}
          label={copy.blockLabel}
          whole={copy.wholeSubject}
          value={blockId}
          onPick={(id) => {
            setBlockId(id);
            setLessonId('');
            onChange(id ? { kind: 'block', id } : { kind: 'subject', id: subjectId });
          }}
        />
      ) : null}
      {blockId ? (
        <NextStep
          load={lessons}
          label={copy.lessonLabel}
          whole={copy.wholeBlock}
          value={lessonId}
          onPick={(id) => {
            setLessonId(id);
            onChange(id ? { kind: 'lesson', id } : { kind: 'block', id: blockId });
          }}
        />
      ) : null}
    </div>
  );
}

/** Las unidades de un curso o las clases de una unidad. La primera opción es no acortar */
function NextStep({
  load,
  label,
  whole,
  value,
  onPick,
}: {
  load: ReturnType<typeof useCourseAdminLoad<CatalogOption[]>>;
  label: string;
  whole: string;
  value: string;
  onPick: (id: string) => void;
}) {
  if (load.state.status === 'loading') return <LoadingState label={copy.loadingOptions} />;
  if (load.state.status === 'failed') {
    return <FailureNotice failure={load.state.failure} onRetry={load.reload} />;
  }
  return (
    <SelectField
      className="min-w-0 flex-1 basis-48"
      label={label}
      value={value}
      options={optionsOf(whole, load.state.value)}
      onChange={(event) => {
        onPick(event.target.value);
      }}
    />
  );
}
