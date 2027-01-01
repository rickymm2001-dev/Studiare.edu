// El nombre y la descripción del curso, y a un lado cómo los lee el alumno antes de comprar mientras se escriben. El precio no
// está aquí, lo pone el administrador
import { useRef, useState, type SyntheticEvent } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { SubjectTree } from '@/data/instructor/instructorApi';
import { subjectLook } from '@/features/catalog/next/subjectLook';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import { SubjectTile } from '@/ui/components/subject-tile';
import { text } from '../instructorState';
import { useUnsavedChanges } from '../useUnsavedChanges';
import type { CourseActions } from './courseActions';
import { unitCounts } from './courseProgress';

const copy = text.subject;

/** Los topes que pone la base */
const TITLE_MAX = 120;
const DESCRIPTION_MAX = 2000;

export function CourseDataTab({
  api,
  tree,
  course,
  slug,
  leaving,
}: {
  api: InstructorApi;
  tree: SubjectTree;
  course: CourseActions;
  /** Para la portada, o null si todavía no se sabe */
  slug: string | null;
  /** Se está borrando el curso, y ahí ya no hay nada que perder */
  leaving: boolean;
}) {
  const [title, setTitle] = useState(tree.title);
  const [description, setDescription] = useState(tree.description);
  const changed = title.trim() !== tree.title || description.trim() !== tree.description;
  useUnsavedChanges(!leaving && changed);
  // Sin nada que guardar el botón se queda en la página con aria-disabled, en vez de apagarse. Apagado perdería el foco justo al
  // guardar, y quien usa teclado volvería al inicio
  const saveButton = useRef<HTMLButtonElement>(null);
  const idle = course.busy || !changed || title.trim() === '';
  const save = (event: SyntheticEvent) => {
    event.preventDefault();
    if (idle) return;
    void course.act(() => api.updateSubject(tree.id, title.trim(), description.trim()), text.saved);
  };
  // El alumno solo ve lo publicado, así que es lo único que se cuenta
  const units = tree.blocks.filter((block) => block.status === 'published');
  const lessons = units.reduce((sum, block) => sum + unitCounts(block).published, 0);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18.25rem]">
      <form
        aria-labelledby="curso-datos"
        onSubmit={save}
        className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5"
      >
        <div className="flex flex-col gap-0.5">
          <h2 id="curso-datos" className="m-0 text-lg font-bold text-heading">
            {copy.data.title}
          </h2>
          <p className="m-0 text-sm text-fg-muted">{copy.data.hint}</p>
        </div>
        <TextField
          label={copy.titleLabel}
          value={title}
          maxLength={TITLE_MAX}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <TextAreaField
          label={text.descriptionLabel}
          value={description}
          rows={6}
          maxLength={DESCRIPTION_MAX}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className="m-0 mr-auto text-sm text-fg-muted">{copy.data.price}</p>
          {changed ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setTitle(tree.title);
                setDescription(tree.description);
                // Este botón se va al no quedar cambios
                saveButton.current?.focus({ preventScroll: true });
              }}
            >
              {copy.data.discard}
            </Button>
          ) : null}
          <Button
            ref={saveButton}
            type="submit"
            aria-disabled={idle || undefined}
            className="aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-primary"
          >
            {copy.data.save}
          </Button>
        </div>
      </form>
      <section aria-labelledby="curso-vista" className="flex flex-col gap-2">
        <h2 id="curso-vista" className="m-0 text-sm font-semibold text-fg-muted">
          {copy.data.preview}
        </h2>
        <div className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
          {slug === null ? null : (
            <SubjectTile {...subjectLook(slug)} size="cover" className="w-full rounded-none" />
          )}
          <div className="flex flex-col gap-1.5 p-4">
            <p className="m-0 text-lg leading-snug font-bold break-words text-heading">
              {title.trim() === '' ? tree.title : title}
            </p>
            <p className="m-0 text-sm leading-relaxed break-words whitespace-pre-line text-fg-muted">
              {description.trim() === '' ? copy.data.noDescription : description}
            </p>
            <p className="m-0 text-sm text-fg-muted">
              {lessons === 0 ? text.subjects.noneYet : text.subjects.counts(units.length, lessons)}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
