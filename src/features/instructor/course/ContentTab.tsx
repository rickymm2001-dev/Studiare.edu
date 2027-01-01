// El contenido de un curso. Sus unidades en tarjetas que se pliegan, con sus clases, y a un lado cómo va. Aquí se ordena y se
// mueven varias clases juntas, según lo que se eligió en Organizar. Al volver de una clase, o al tocarla en el
// resumen, su unidad se abre y su renglón sube a la vista. Al volver del cuestionario de una unidad se abren los de esa unidad
import { useContext, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ViewBarSlotContext } from '@/app/layout/viewBarSlot';
import type { InstructorApi } from '@/data/instructor/api';
import type { SubjectTree } from '@/data/instructor/instructorApi';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import type { MoveUnit } from '../MovePanel';
import { movedTo, text } from '../instructorState';
import { useUnsavedChanges } from '../useUnsavedChanges';
import { ContentDialogs, type ContentAsk } from './ContentDialogs';
import {
  afterDialog,
  focusOf,
  keepFocus,
  lessonButton,
  type CourseActions,
  type Mode,
} from './courseActions';
import { courseProgress, unitsToOpen } from './courseProgress';
import { CourseSummaryAside } from './CourseSummaryAside';
import { MoveManyBar, MoveManyNotes } from './MoveManyBar';
import { lessonInState, unitInSearch, withoutUnit } from './lessonReturn';
import { ReorderList } from './ReorderList';
import { UNIT_DESCRIPTION_MAX, UNIT_TITLE_MAX, UnitCard } from './UnitCard';
import type { CourseExtras } from './useCourseExtras';
import { useMoveMany } from './useMoveMany';
import { useUploadingLessons } from './useUploadingLessons';

const copy = text.subject;

/** El botón de arriba que abre una unidad nueva. Al cancelarla, el foco vuelve a él */
export const ADD_UNIT_ID = 'curso-agregar-unidad';

/** Cuánto se queda resaltado el renglón al que se llega desde el resumen */
const FOUND_MS = 1600;

export function ContentTab({
  api,
  tree,
  units,
  course,
  mode,
  adding,
  students,
  studentsPath,
  onMode,
  onAdding,
}: {
  api: InstructorApi;
  tree: SubjectTree;
  /** Las unidades del curso, para pasar una clase a otra */
  units: readonly MoveUnit[];
  course: CourseActions;
  mode: Mode;
  /** Se está escribiendo una unidad nueva */
  adding: boolean;
  students: CourseExtras['students'];
  studentsPath: string;
  onMode: (mode: Mode) => void;
  onAdding: (now: boolean) => void;
}) {
  const inBar = useContext(ViewBarSlotContext) !== null;
  const unitOf = (lessonId: string | null) =>
    tree.blocks.find((block) => block.lessons.some((lesson) => lesson.id === lessonId))?.id;
  const navigate = useNavigate();
  const location = useLocation();
  const navState: unknown = location.state;
  // La unidad del cuestionario del que se viene. Una que ya no está no abre nada
  const [unitArrival] = useState(
    () => tree.blocks.find((block) => block.id === unitInSearch(location.search))?.id ?? null,
  );
  const [arrival] = useState(() => (unitArrival === null ? lessonInState(navState) : null));
  const folds = useFolds(tree, unitArrival ?? unitOf(arrival));
  const [asking, setAsking] = useState<ContentAsk | null>(
    unitArrival === null ? null : { what: 'quizzes', kind: 'block', id: unitArrival },
  );
  // Solo cuenta al llegar. Se quita de la dirección para que recargar o volver a esta pestaña no los abra otra vez
  useEffect(() => {
    if (unitInSearch(location.search) === null) return;
    void navigate(
      { search: withoutUnit(location.search), hash: location.hash },
      { replace: true, state: navState },
    );
  }, [location.search, location.hash, navState, navigate]);

  const uploading = useUploadingLessons(tree, course.reload);

  const picking = useMoveMany({
    tree,
    units,
    needsApproval: course.needsApproval,
    busyLessons: uploading,
    moveLessons: course.moveLessons,
  });
  // Al empezar a mover se abren las unidades que tienen algo que elegir, y lo elegido la vez pasada se olvida
  const [wasMode, setWasMode] = useState<Mode>('');
  if (wasMode !== mode) {
    setWasMode(mode);
    if (mode === 'move') folds.openAll(picking.unitsWithChoices);
    if (wasMode === 'move') picking.clear();
  }
  // Y el foco pasa a la primera casilla que se puede marcar. Sin ninguna, a lo que dice la barra
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode !== 'move') return;
    const box = list.current?.querySelector<HTMLElement>(
      '[data-lesson] input[type="checkbox"]:not(:disabled)',
    );
    (box ?? document.getElementById('mover-estado'))?.focus({ preventScroll: true });
  }, [mode]);

  const [foundId, setFoundId] = useState<string | null>(null);
  useEffect(() => {
    if (foundId === null) return;
    const timer = setTimeout(() => {
      setFoundId(null);
    }, FOUND_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [foundId]);

  // Al volver de una clase, su renglón queda a la vista. Solo al llegar
  useEffect(() => {
    if (!arrival) return;
    const frame = requestAnimationFrame(() => {
      showLesson(arrival, 'center');
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [arrival]);

  // Las unidades que había al agregar una. La que no estaba es la nueva
  const justAdded = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    const before = justAdded.current;
    const fresh = before && tree.blocks.find((block) => !before.has(block.id));
    if (!fresh) return;
    justAdded.current = null;
    const frame = requestAnimationFrame(() => {
      const title = focusOf('block', fresh.id);
      title?.focus({ preventScroll: true });
      if (title && typeof title.scrollIntoView === 'function')
        title.scrollIntoView({ block: 'center' });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [tree]);

  const onPlace = (kind: 'block' | 'lesson', id: string, to: number) => {
    const parent =
      kind === 'block'
        ? { id: tree.id, items: tree.blocks }
        : tree.blocks
            .filter((block) => block.lessons.some((lesson) => lesson.id === id))
            .map((block) => ({ id: block.id, items: block.lessons }))[0];
    const from = parent?.items.findIndex((item) => item.id === id) ?? -1;
    const ids = movedTo(parent?.items.map((item) => item.id) ?? [], from, to);
    if (!parent || !ids) return Promise.resolve(null);
    return course.attempt(
      () => api.reorder(kind, parent.id, ids),
      copy.placed(parent.items[from]?.title ?? '', to + 1, ids.length),
    );
  };

  return (
    <div className="grid grid-cols-1 items-start gap-5 min-[70rem]:grid-cols-[minmax(0,1fr)_16.25rem] xl:grid-cols-[minmax(0,1fr)_18.25rem]">
      <section aria-labelledby="curso-contenido" className="flex min-w-0 flex-col gap-3">
        <h2 id="curso-contenido" tabIndex={-1} className="sr-only">
          {copy.structureTitle}
        </h2>
        {mode === 'move' ? (
          <>
            {/* Pegada arriba, porque lo que se elige puede estar muy abajo. Con poca altura, como en un teléfono acostado, no se
                pega porque taparía casi toda la lista */}
            <div
              className={cn(
                'sticky z-10 [@media(max-height:34rem)]:static',
                inBar ? 'top-4' : 'top-30',
              )}
            >
              <MoveManyBar
                picking={picking}
                units={units}
                busy={course.busy}
                onDone={() => {
                  onMode('');
                }}
              />
            </div>
            <MoveManyNotes picking={picking} />
          </>
        ) : null}
        {tree.blocks.length === 0 ? (
          <p className="m-0 text-fg-muted">{copy.structureEmpty}</p>
        ) : null}
        {/* Al pasar con el teclado, una casilla se detiene debajo de la barra pegada y no atrás de ella. Alcanza para la barra más
            alta, la que dice por qué algo no se movió */}
        <div
          ref={list}
          className={mode === 'move' ? '[&_input]:scroll-mt-48 [&_li]:scroll-mt-48' : undefined}
        >
          <ReorderList
            items={tree.blocks}
            label={copy.unitsLabel}
            mark="data-unit"
            active={mode === 'order'}
            busy={course.busy}
            className="flex flex-col gap-3"
            itemClassName="rounded-lg"
            onReorder={(ids, said) => course.act(() => api.reorder('block', tree.id, ids), said)}
          >
            {(block, controls) => (
              <UnitCard
                api={api}
                subjectId={tree.id}
                courseOnSale={tree.status === 'published'}
                block={block}
                course={course}
                unitCount={tree.blocks.length}
                mode={mode}
                order={controls}
                picking={picking}
                open={folds.isOpen(block.id)}
                foundId={foundId}
                uploading={uploading}
                onToggle={() => {
                  folds.toggle(block.id);
                }}
                onAsk={setAsking}
              />
            )}
          </ReorderList>
        </div>
        {adding || tree.blocks.length === 0 ? (
          // Al ordenar o mover se esconde y no se quita, para que lo escrito siga ahí al tocar Listo
          <div hidden={mode !== ''}>
            <AddUnit
              api={api}
              subjectId={tree.id}
              course={course}
              asked={adding}
              onAdded={() => {
                // El formulario se cierra y la unidad creada queda a la vista, con el foco en ella
                justAdded.current = new Set(tree.blocks.map((block) => block.id));
                onAdding(false);
              }}
              onCancel={
                tree.blocks.length > 0
                  ? () => {
                      onAdding(false);
                      requestAnimationFrame(() => document.getElementById(ADD_UNIT_ID)?.focus());
                    }
                  : null
              }
            />
          </div>
        ) : null}
      </section>
      <CourseSummaryAside
        progress={courseProgress(tree, uploading)}
        needsApproval={course.needsApproval}
        students={students}
        studentsPath={studentsPath}
        onGo={(lessonId, unitId) => {
          onMode('');
          folds.openAll([unitId]);
          setFoundId(lessonId);
          requestAnimationFrame(() => {
            showLesson(lessonId, 'center');
          });
        }}
      />
      <ContentDialogs
        api={api}
        tree={tree}
        units={units}
        course={course}
        asking={asking}
        busyLessons={uploading}
        onPlace={onPlace}
        onClose={() => {
          // Los que se abrieron solos al llegar no tienen un botón al cual regresar el foco
          if (asking?.what === 'quizzes' && asking.id === unitArrival)
            afterDialog(() => {
              const now = document.activeElement;
              if (!now || now === document.body) focusOf('block', asking.id)?.focus();
            });
          setAsking(null);
        }}
      />
    </div>
  );
}

/** Sube a la vista el renglón de una clase y le da el foco */
function showLesson(lessonId: string, block: 'start' | 'center') {
  lessonButton(lessonId)?.focus({ preventScroll: true });
  const row = document.querySelector<HTMLElement>(`[data-lesson="${CSS.escape(lessonId)}"]`);
  if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block });
}

/**
 * Qué unidades están abiertas. Se decide la primera vez que se ve cada una (unitsToOpen), así que publicar lo último que
 * faltaba no la cierra sola
 */
function useFolds(tree: SubjectTree, arrivalUnit: string | undefined) {
  const [folds, setFolds] = useState<{ seen: readonly string[]; open: readonly string[] }>({
    seen: [],
    open: arrivalUnit ? [arrivalUnit] : [],
  });
  const fresh = tree.blocks.map((block) => block.id).filter((id) => !folds.seen.includes(id));
  if (fresh.length > 0) {
    const opens = unitsToOpen(tree).filter((id) => fresh.includes(id));
    setFolds({
      seen: [...folds.seen, ...fresh],
      open: [...new Set([...folds.open, ...opens])],
    });
  }
  return {
    isOpen: (id: string) => folds.open.includes(id),
    toggle: (id: string) => {
      setFolds((now) => ({
        ...now,
        open: now.open.includes(id) ? now.open.filter((one) => one !== id) : [...now.open, id],
      }));
    },
    openAll: (ids: readonly string[]) => {
      setFolds((now) => ({ ...now, open: [...new Set([...now.open, ...ids])] }));
    },
  };
}

/** Una unidad nueva, al final de la lista. Al agregarla se cierra */
function AddUnit({
  api,
  subjectId,
  course,
  asked,
  onAdded,
  onCancel,
}: {
  api: InstructorApi;
  subjectId: string;
  course: CourseActions;
  /** Se pidió con el botón, así que el foco pasa aquí */
  asked: boolean;
  /** Quedó agregada */
  onAdded: () => void;
  /** null cuando el curso no tiene ninguna. Entonces no se puede cancelar y agregarla es lo principal */
  onCancel: (() => void) | null;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  // Una descripción a medio escribir es lo que duele perder. El nombre solo no pregunta al salir
  useUnsavedChanges(description.trim() !== '');
  const field = useRef<HTMLInputElement>(null);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (title.trim() === '') return;
    void course
      .act(() => api.createBlock(subjectId, title.trim(), description.trim()), copy.blockAdded)
      .then((good) => {
        if (good) {
          setTitle('');
          setDescription('');
          onAdded();
        } else keepFocus(field.current);
      });
  };
  return (
    <form
      aria-label={copy.newBlockForm}
      onSubmit={submit}
      className="animate-rise flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 sm:px-5"
    >
      <TextField
        ref={field}
        label={copy.newBlockTitle}
        value={title}
        maxLength={UNIT_TITLE_MAX}
        autoFocus={asked}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <TextAreaField
        label={copy.newBlockDescription}
        hint={copy.blockDescriptionHint}
        value={description}
        rows={1}
        compact
        maxLength={UNIT_DESCRIPTION_MAX}
        onChange={(event) => {
          setDescription(event.target.value);
        }}
      />
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {text.cancel}
          </Button>
        ) : null}
        <Button
          type="submit"
          variant={onCancel ? 'tint' : 'primary'}
          disabled={course.busy || title.trim() === ''}
        >
          {copy.newBlockButton}
        </Button>
      </div>
    </form>
  );
}
