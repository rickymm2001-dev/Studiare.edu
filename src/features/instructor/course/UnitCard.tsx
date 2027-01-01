// La tarjeta de una unidad. Su encabezado dice cuántas clases lleva y cuántas están publicadas, y la pliega. Publicada no lleva
// insignia. Adentro van sus clases, agregar otra y subir varios videos de una vez, que tiene su propia pantalla. Editar su
// nombre y su descripción se abre ahí mismo, y lo demás está en su menú
import { ChevronDown, FileVideo, Plus, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { Link, useLocation } from 'react-router';
import type { InstructorApi } from '@/data/instructor/api';
import type { TreeBlock } from '@/data/instructor/instructorApi';
import { afterMenu } from '@/features/admin/prices/afterMenu';
import { MoreButton } from '@/features/admin/prices/MoreButton';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CheckboxInput, TextAreaField, TextField } from '@/ui/components/field';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { StatusBadge } from '../InstructorShared';
import { LESSON_TITLE_MAX } from '../lessonLimits';
import { text } from '../instructorState';
import { useUnsavedChanges } from '../useUnsavedChanges';
import type { ContentAsk } from './ContentDialogs';
import { focusOf, keepFocus, type CourseActions, type Mode } from './courseActions';
import { unitCounts } from './courseProgress';
import { LessonRow, PICK_BOX } from './LessonRow';
import { ReorderList, type OrderControls } from './ReorderList';
import type { Picking } from './useMoveMany';

const copy = text.subject;

/** Los topes que pone la base (instr_create_block e instr_update_block) */
export const UNIT_TITLE_MAX = 120;
export const UNIT_DESCRIPTION_MAX = 4000;

export function UnitCard({
  api,
  subjectId,
  courseOnSale,
  block,
  course,
  unitCount,
  mode,
  order,
  picking,
  open,
  foundId,
  uploading,
  onToggle,
  onAsk,
}: {
  api: InstructorApi;
  subjectId: string;
  /** El curso está publicado, así que sus unidades publicadas se venden */
  courseOnSale: boolean;
  block: TreeBlock;
  course: CourseActions;
  /** Cuántas unidades tiene el curso. Con una sola no hay a dónde moverla */
  unitCount: number;
  mode: Mode;
  order: OrderControls;
  picking: Picking;
  open: boolean;
  /** La clase a la que se acaba de llegar desde el resumen */
  foundId: string | null;
  /** Las que están subiendo un video */
  uploading: ReadonlySet<string>;
  onToggle: () => void;
  onAsk: (ask: ContentAsk) => void;
}) {
  const navState: unknown = useLocation().state;
  const [editing, setEditing] = useState(false);
  const { id, title, status } = block;
  const { busy, needsApproval } = course;
  const bodyId = `unidad-${id}-clases`;
  const counts = unitCounts(block);
  const idle = mode === '';
  const chosen = picking.unit(block);
  const ask = (what: 'hide' | 'delete' | 'move' | 'quizzes') => {
    afterMenu(() => {
      onAsk({ what, kind: 'block', id });
    });
  };
  // Enviar o publicar la unidad no se lleva sus clases en borrador, y el menú lo dice
  const drafts = block.lessons.filter((lesson) => lesson.status === 'draft').length;
  const onSaleEmpty = courseOnSale && status === 'published' && counts.published === 0;

  return (
    <div className="rounded-lg border border-line bg-surface">
      <div className="relative flex min-h-12 items-center gap-2 rounded-lg px-3 py-1.5 hover:bg-muted max-sm:min-h-14">
        {order.handle}
        {mode === 'move' ? (
          <UnitCheckbox
            label={text.moveMany.allOf(title)}
            able={chosen.able > 0 && picking.progress === null}
            chosen={chosen.chosen}
            total={chosen.able}
            onPick={(on) => {
              picking.pickUnit(block, on);
            }}
          />
        ) : null}
        <ChevronDown
          aria-hidden
          className={cn(
            'size-5 shrink-0 text-fg-muted transition-transform duration-(--enarm-t-base) ease-(--enarm-ease)',
            open ? '' : '-rotate-90',
          )}
        />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
          <h3
            id={`unidad-${id}`}
            tabIndex={-1}
            className="m-0 min-w-0 scroll-mt-24 text-lg leading-snug font-bold tracking-tight text-heading outline-none"
          >
            {/* El botón cubre el encabezado entero. Lo demás que se toca va encima */}
            <button
              type="button"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={onToggle}
              className="max-w-full cursor-pointer text-left wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-lg after:outline-offset-1 after:outline-focus focus-visible:after:outline-2"
            >
              {title}
            </button>
          </h3>
          <span className="text-sm text-fg-muted">
            {copy.unitLessons(counts.lessons, counts.published)}
          </span>
          {/* Va con el nombre y no junto a los botones, para que en el teléfono baje a otro renglón y no lo apriete */}
          {status === 'published' ? (
            <span className="sr-only">{text.statuses.published}</span>
          ) : (
            <span className="flex sm:ml-auto">
              <StatusBadge status={status} />
            </span>
          )}
        </div>
        {order.arrows}
        {idle ? (
          <Menu
            trigger={
              <MoreButton
                label={copy.blockMenuFor(title)}
                busy={busy}
                className="relative z-1 shrink-0 max-sm:-mr-2 pointer-coarse:size-touch"
              />
            }
          >
            <MenuItem
              onSelect={() => {
                afterMenu(() => {
                  setEditing(true);
                });
              }}
            >
              {text.edit}
            </MenuItem>
            {needsApproval && status === 'pending' ? (
              <MenuItem
                onSelect={() => {
                  course.withdraw('block', id);
                }}
              >
                {text.withdraw}
              </MenuItem>
            ) : status === 'published' ? (
              <MenuItem
                onSelect={() => {
                  ask('hide');
                }}
              >
                {text.hide}
              </MenuItem>
            ) : (
              <MenuItem
                onSelect={() => {
                  void course.setStatus('block', id, 'published');
                }}
              >
                <span className="flex flex-col">
                  {needsApproval && status === 'draft'
                    ? text.sendOne.block.send
                    : text.sendOne.block.publish}{' '}
                  {drafts > 0 ? (
                    <span className="text-sm font-normal text-fg-muted">
                      {text.sendOne.blockLeaves(drafts)}
                    </span>
                  ) : null}
                </span>
              </MenuItem>
            )}
            {unitCount > 1 ? (
              <MenuItem
                onSelect={() => {
                  ask('move');
                }}
              >
                {copy.blockMove}
              </MenuItem>
            ) : null}
            <MenuItem
              onSelect={() => {
                ask('quizzes');
              }}
            >
              {copy.blockQuizzes}
            </MenuItem>
            {/* Lo que ya se publicó no se borra, se esconde */}
            {status === 'draft' || status === 'pending' ? (
              <>
                <MenuSeparator />
                <MenuItem
                  danger
                  onSelect={() => {
                    ask('delete');
                  }}
                >
                  {copy.blockDelete}
                </MenuItem>
              </>
            ) : null}
          </Menu>
        ) : null}
      </div>
      {editing ? (
        <UnitForm
          api={api}
          block={block}
          course={course}
          onClose={() => {
            setEditing(false);
            requestAnimationFrame(() => focusOf('block', id)?.focus({ preventScroll: true }));
          }}
        />
      ) : null}
      {onSaleEmpty ? (
        <p className="m-0 flex gap-2 px-4 pb-3 text-sm text-danger">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {copy.unitOnSaleEmpty}
        </p>
      ) : null}
      <div id={bodyId} hidden={!open} className="animate-rise flex flex-col gap-1.5 px-3 pb-3">
        {block.lessons.length === 0 ? (
          <p className="m-0 px-2 py-1 text-sm text-fg-muted">{copy.lessonsEmpty}</p>
        ) : (
          <ReorderList
            items={block.lessons}
            label={copy.lessonsLabel(title)}
            mark="data-lesson"
            active={mode === 'order'}
            busy={busy}
            className="flex flex-col gap-1"
            itemClassName="scroll-mt-20 rounded-md lg:scroll-mt-24"
            onReorder={(ids, said) => course.act(() => api.reorder('lesson', id, ids), said)}
          >
            {(lesson, controls) => (
              <LessonRow
                subjectId={subjectId}
                lesson={lesson}
                course={course}
                order={{ ...controls, active: mode === 'order' }}
                picking={
                  mode === 'move'
                    ? {
                        able: picking.choosable(lesson) && picking.progress === null,
                        picked: picking.isPicked(lesson),
                        onPick: (on) => {
                          picking.pick(lesson.id, on);
                        },
                      }
                    : null
                }
                found={foundId === lesson.id}
                uploading={uploading.has(lesson.id)}
                movable={block.lessons.length > 1 || unitCount > 1}
                onAsk={(what) => {
                  onAsk({ what, kind: 'lesson', id: lesson.id });
                }}
              />
            )}
          </ReorderList>
        )}
        {/* Al ordenar o mover se esconde y no se quita, para que lo escrito siga ahí al tocar Listo */}
        <div hidden={!idle}>
          <AddLesson
            unitTitle={title}
            startOpen={block.lessons.length === 0}
            busy={busy}
            onAdd={(name) =>
              course.act(() => api.createLesson(id, name, '', null), copy.lessonAdded)
            }
          >
            <Button asChild variant="link" className="px-2">
              <Link
                to={text.bulkUpload.path(subjectId, id)}
                state={navState}
                aria-label={text.bulkUpload.buttonFor(title)}
              >
                <FileVideo aria-hidden />
                {text.bulkUpload.button}
              </Link>
            </Button>
          </AddLesson>
        </div>
      </div>
    </div>
  );
}

/** Elige todas las clases de la unidad. Con solo algunas elegidas queda a medias, y tocarla elige las demás */
function UnitCheckbox({
  label,
  able,
  chosen,
  total,
  onPick,
}: {
  label: string;
  able: boolean;
  chosen: number;
  total: number;
  onPick: (on: boolean) => void;
}) {
  const box = useRef<HTMLLabelElement>(null);
  const some = chosen > 0 && chosen < total;
  useEffect(() => {
    const input = box.current?.querySelector('input');
    if (input) input.indeterminate = some;
  }, [some]);
  return (
    <label ref={box} className={PICK_BOX}>
      <CheckboxInput
        checked={total > 0 && chosen === total}
        disabled={!able}
        aria-label={label}
        onChange={(event) => {
          onPick(event.target.checked || some);
        }}
      />
      {some ? (
        <span
          aria-hidden
          className="pointer-events-none absolute h-0.5 w-2.5 rounded-full bg-indicator"
        />
      ) : null}
    </label>
  );
}

function UnitForm({
  api,
  block,
  course,
  onClose,
}: {
  api: InstructorApi;
  block: TreeBlock;
  course: CourseActions;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(block.title);
  const [description, setDescription] = useState(block.description);
  // Al editar ya había algo guardado, así que cambiar solo el nombre también pregunta al salir
  useUnsavedChanges(
    title.trim() !== block.title || description.trim() !== block.description.trim(),
  );
  const save = (event: SyntheticEvent) => {
    event.preventDefault();
    void course
      .act(() => api.updateBlock(block.id, title.trim(), description.trim()), text.saved)
      .then((good) => {
        if (good) onClose();
      });
  };
  return (
    <form
      aria-label={copy.blockEdit(block.title)}
      onSubmit={save}
      className="animate-rise flex flex-col gap-3 border-t border-line px-4 pt-3 pb-4"
    >
      <TextField
        label={copy.blockTitle}
        value={title}
        maxLength={UNIT_TITLE_MAX}
        autoFocus
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <TextAreaField
        label={copy.blockDescription}
        hint={copy.blockDescriptionHint}
        value={description}
        rows={3}
        maxLength={UNIT_DESCRIPTION_MAX}
        onChange={(event) => {
          setDescription(event.target.value);
        }}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          {text.cancel}
        </Button>
        <Button type="submit" variant="tint" disabled={course.busy || title.trim() === ''}>
          {text.save}
        </Button>
      </div>
    </form>
  );
}

/**
 * Agregar una clase sin salir de la unidad. Pide el nombre al tocarlo, y en una unidad vacía ya sale pedido. Después de
 * agregar sigue abierto, para la siguiente
 */
function AddLesson({
  unitTitle,
  startOpen,
  busy,
  onAdd,
  children,
}: {
  unitTitle: string;
  startOpen: boolean;
  busy: boolean;
  onAdd: (title: string) => Promise<boolean>;
  /** Lo que va junto al botón */
  children: ReactNode;
}) {
  const [title, setTitle] = useState('');
  const [pressed, setPressed] = useState(false);
  // Se abre sola también en una unidad que se queda vacía, por ejemplo al mover sus clases a otra
  const open = pressed || startOpen;
  const opener = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const name = title.trim();
    if (name === '' || busy) return;
    void onAdd(name).then((good) => {
      if (good) {
        setTitle('');
        // La unidad ya no está vacía y sigue abierto
        setPressed(true);
      }
      // El botón se apaga al quedar vacío el nombre. El foco pasa al nombre de la siguiente
      keepFocus(field.current);
    });
  };
  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button
          ref={opener}
          type="button"
          aria-label={copy.newLessonFor(unitTitle)}
          onClick={() => {
            setPressed(true);
          }}
          className="press inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-dashed border-line-strong px-3.5 text-sm font-semibold text-primary-ink hover:border-indicator hover:bg-primary-soft pointer-coarse:min-h-touch"
        >
          <Plus aria-hidden className="size-4" />
          {copy.newLessonButton}
        </button>
        {children}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <form onSubmit={submit} className="flex min-w-0 flex-1 basis-96 flex-wrap items-center gap-2">
        <TextField
          ref={field}
          className="min-w-0 flex-1 basis-56"
          label={copy.newLessonLabel(unitTitle)}
          labelHidden
          placeholder={copy.newLessonTitle}
          autoFocus={pressed}
          value={title}
          maxLength={LESSON_TITLE_MAX}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <Button type="submit" variant="tint" disabled={busy || title.trim() === ''}>
          {copy.newLessonButton}
        </Button>
        {startOpen ? null : (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setPressed(false);
              setTitle('');
              requestAnimationFrame(() => opener.current?.focus());
            }}
          >
            {text.cancel}
          </Button>
        )}
      </form>
      {children}
    </div>
  );
}
