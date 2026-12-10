// Editor de materia (D1). Los datos de la materia, sus bloques y clases con publicar, esconder, borrar un borrador y
// cambiar el orden, y los cuestionarios de toda la materia. Una materia ajena o que no existe contesta como no
// encontrada. El precio no se toca aquí, lo pone el admin
import { useState, type SyntheticEvent } from 'react';
import { Link, useParams } from 'react-router';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import type { InstructorResult, SubjectTree, TreeBlock } from '@/data/instructor/instructorApi';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import {
  ActionNote,
  Loaded,
  MoveButtons,
  Panel,
  StatusActions,
  StatusBadge,
} from './InstructorShared';
import { QuizSection } from './QuizSection';
import { failureText, moved, report, text, useActionNote, useInstructorLoad, type Failure } from './instructorState';

const copy = text.subject;

export function SubjectEditorScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const { subjectId = '' } = useParams();
  const tree = useInstructorLoad(() => api.getSubject(subjectId), `subject-${subjectId}`);
  return (
    <div className="flex flex-col gap-4">
      <Button asChild variant="link" size="sm" className="self-start">
        <Link to={text.subjectsPath}>{text.back}</Link>
      </Button>
      <Loaded state={tree.state} reload={tree.reload} label={copy.loadingLabel}>
        {(value) => <SubjectBody api={api} tree={value} reload={tree.refresh} />}
      </Loaded>
    </div>
  );
}

function SubjectBody({
  api,
  tree,
  reload,
}: {
  api: InstructorApi;
  tree: SubjectTree;
  reload: () => void;
}) {
  const { note, setNote } = useActionNote();
  const [busy, setBusy] = useState(false);

  /** Corre una acción con la nota, y recarga si salió bien */
  const act = async (
    run: () => Promise<InstructorResult<unknown>>,
    okText: string,
  ): Promise<boolean> => {
    setBusy(true);
    const result = await run();
    setBusy(false);
    const good = report(setNote, result, okText);
    if (good) reload();
    return good;
  };

  const deleteKind = async (kind: 'subject' | 'block' | 'lesson', id: string): Promise<string | null> => {
    const result = await api.deleteItem(kind, id);
    if (!result.ok) return failureText({ reason: result.reason, hint: result.hint } satisfies Failure);
    setNote({ kind: 'ok', text: text.deleted });
    // Los archivos de lo borrado salen del cubo. Si falla, quedan pendientes y salen en el próximo
    void api.sweepLessonFiles();
    reload();
    return null;
  };

  const blockIds = tree.blocks.map((b) => b.id);

  return (
    <>
      <SubjectData api={api} tree={tree} busy={busy} act={act} deleteKind={deleteKind} />
      <ActionNote note={note} />
      <Panel title={copy.structureTitle}>
        {tree.blocks.length === 0 ? <p className="text-sm text-fg-muted">{copy.structureEmpty}</p> : null}
        <ul className="flex flex-col gap-4">
          {tree.blocks.map((block, index) => (
            <BlockItem
              key={block.id}
              api={api}
              subjectId={tree.id}
              block={block}
              index={index}
              count={tree.blocks.length}
              busy={busy}
              act={act}
              deleteKind={deleteKind}
              onMove={(by) => {
                const next = moved(blockIds, index, by);
                if (next) void act(() => api.reorder('block', tree.id, next), text.moved);
              }}
            />
          ))}
        </ul>
        <NewBlock api={api} subjectId={tree.id} act={act} busy={busy} />
      </Panel>
      <Panel title={copy.quizzesTitle}>
        <QuizSection api={api} scope="subject" scopeId={tree.id} />
      </Panel>
    </>
  );
}

type Act = (run: () => Promise<InstructorResult<unknown>>, okText: string) => Promise<boolean>;
type DeleteKind = (kind: 'subject' | 'block' | 'lesson', id: string) => Promise<string | null>;

function SubjectData({
  api,
  tree,
  busy,
  act,
  deleteKind,
}: {
  api: InstructorApi;
  tree: SubjectTree;
  busy: boolean;
  act: Act;
  deleteKind: DeleteKind;
}) {
  const [title, setTitle] = useState(tree.title);
  const [description, setDescription] = useState(tree.description);
  const save = (event: SyntheticEvent) => {
    event.preventDefault();
    void act(() => api.updateSubject(tree.id, title.trim(), description.trim()), text.saved);
  };
  return (
    <Panel title={copy.dataTitle}>
      <div className="flex items-center gap-2">
        <StatusBadge status={tree.status} />
      </div>
      <form className="flex flex-col gap-3" onSubmit={save}>
        <TextField
          label={text.titleLabel}
          value={title}
          maxLength={120}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <TextAreaField
          label={text.descriptionLabel}
          value={description}
          maxLength={2000}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
        />
        <div>
          <Button type="submit" disabled={busy || title.trim() === ''}>
            {busy ? text.saving : text.save}
          </Button>
        </div>
      </form>
      <StatusActions
        what={tree.title}
        status={tree.status}
        busy={busy}
        onSetStatus={(status) => {
          void act(
            () => api.setStatus('subject', tree.id, status),
            status === 'published' ? text.published : text.hidden,
          );
        }}
        onDelete={() => deleteKind('subject', tree.id)}
      />
    </Panel>
  );
}

function BlockItem({
  api,
  subjectId,
  block,
  index,
  count,
  busy,
  act,
  deleteKind,
  onMove,
}: {
  api: InstructorApi;
  subjectId: string;
  block: TreeBlock;
  index: number;
  count: number;
  busy: boolean;
  act: Act;
  deleteKind: DeleteKind;
  onMove: (by: -1 | 1) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(block.title);
  const [lessonTitle, setLessonTitle] = useState('');
  const lessonIds = block.lessons.map((l) => l.id);

  const saveBlock = (event: SyntheticEvent) => {
    event.preventDefault();
    void act(() => api.updateBlock(block.id, title.trim(), block.description), text.saved).then((good) => {
      if (good) setEditing(false);
    });
  };
  const addLesson = (event: SyntheticEvent) => {
    event.preventDefault();
    void act(() => api.createLesson(block.id, lessonTitle.trim(), '', null), copy.lessonAdded).then((good) => {
      if (good) setLessonTitle('');
    });
  };

  return (
    <li className="flex flex-col gap-3 rounded-lg border-[1.5px] border-line-strong p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">{copy.blockHeading(block.title)}</h3>
        <div className="flex items-center gap-2">
          <StatusBadge status={block.status} />
          <MoveButtons what={block.title} index={index} count={count} busy={busy} onMove={onMove} />
        </div>
      </div>
      {editing ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={saveBlock}>
          <TextField
            label={copy.blockTitle}
            value={title}
            maxLength={120}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
          <Button type="submit" size="sm" disabled={busy || title.trim() === ''}>
            {text.save}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setEditing(false);
              setTitle(block.title);
            }}
          >
            {text.cancel}
          </Button>
        </form>
      ) : (
        <div>
          <Button
            variant="ghost"
            size="sm"
            aria-label={copy.blockEdit(block.title)}
            onClick={() => {
              setEditing(true);
            }}
          >
            {text.edit}
          </Button>
        </div>
      )}
      <StatusActions
        what={block.title}
        status={block.status}
        busy={busy}
        onSetStatus={(status) => {
          void act(
            () => api.setStatus('block', block.id, status),
            status === 'published' ? text.published : text.hidden,
          );
        }}
        onDelete={() => deleteKind('block', block.id)}
      />
      {block.lessons.length === 0 ? <p className="text-sm text-fg-muted">{copy.lessonsEmpty}</p> : null}
      <ul aria-label={copy.lessonsLabel(block.title)} className="flex flex-col gap-2">
        {block.lessons.map((lesson, lessonIndex) => (
          <li key={lesson.id} className="flex flex-col gap-2 rounded-lg bg-muted p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col">
                <Link
                  className="font-semibold underline"
                  to={text.lessonPath(subjectId, lesson.id)}
                  aria-label={copy.openLesson(lesson.title)}
                >
                  {lesson.title}
                </Link>
                <span className="text-sm text-fg-muted">
                  {copy.lessonMeta(lesson.assetCount, lesson.quizCount)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={lesson.status} />
                <MoveButtons
                  what={lesson.title}
                  index={lessonIndex}
                  count={block.lessons.length}
                  busy={busy}
                  onMove={(by) => {
                    const next = moved(lessonIds, lessonIndex, by);
                    if (next) void act(() => api.reorder('lesson', block.id, next), text.moved);
                  }}
                />
              </div>
            </div>
            <StatusActions
              what={lesson.title}
              status={lesson.status}
              busy={busy}
              onSetStatus={(status) => {
                void act(
                  () => api.setStatus('lesson', lesson.id, status),
                  status === 'published' ? text.published : text.hidden,
                );
              }}
              onDelete={() => deleteKind('lesson', lesson.id)}
            />
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap items-end gap-2" onSubmit={addLesson}>
        <TextField
          label={copy.newLessonLabel(block.title)}
          value={lessonTitle}
          maxLength={120}
          onChange={(event) => {
            setLessonTitle(event.target.value);
          }}
        />
        <Button type="submit" variant="secondary" size="sm" disabled={busy || lessonTitle.trim() === ''}>
          {copy.newLessonButton}
        </Button>
      </form>
      <details>
        <summary className="cursor-pointer font-semibold">{copy.blockQuizzes(block.title)}</summary>
        <div className="mt-2">
          <QuizSection api={api} scope="block" scopeId={block.id} />
        </div>
      </details>
    </li>
  );
}

function NewBlock({
  api,
  subjectId,
  act,
  busy,
}: {
  api: InstructorApi;
  subjectId: string;
  act: Act;
  busy: boolean;
}) {
  const [title, setTitle] = useState('');
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    void act(() => api.createBlock(subjectId, title.trim(), ''), copy.blockAdded).then((good) => {
      if (good) setTitle('');
    });
  };
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
      <TextField
        label={copy.newBlockTitle}
        value={title}
        maxLength={120}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <Button type="submit" disabled={busy || title.trim() === ''}>
        {copy.newBlockButton}
      </Button>
    </form>
  );
}
