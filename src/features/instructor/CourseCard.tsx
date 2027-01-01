// La tarjeta de un curso en Mis cursos. Toda la tarjeta abre su página con el enlace del título, y encima van el botón de lo
// que falta y el menú. Lo que trae del servidor la lista sale de una vez, y sus clases y accesos llegan después
import { CircleCheck, Ellipsis, Eye, EyeOff, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import type { InstructorApi } from '@/data/instructor/api';
import type { SubjectSummary } from '@/data/instructor/instructorApi';
import {
  REASON_MAX,
  REASON_MIN,
  type CourseDeletionApi,
  type MyDeletions,
} from '@/data/courses/deletion/types';
import { DeletionBadge } from '@/features/courseDeletion/InstructorDeletions';
import { deletionFailureText, type DeletionState } from '@/features/courseDeletion/useDeletions';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { TextAreaField } from '@/ui/components/field';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { Skeleton } from '@/ui/components/skeleton';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { courseIssues, courseLook, type CourseIssue } from './courseList';
import { fromInstructor } from './courseOrigin';
import type { HomeCourse } from './home/homeData';
import { StatusBadge } from './InstructorShared';
import { failureOf, failureText, text } from './instructorState';

const copy = text.subjects;
const deletionCopy = courseDeletionText.instructor;

type Said = (text: string) => void;

export function CourseCard({
  subject,
  detail,
  students,
  fill,
  api,
  deletion,
  deletions,
  canRequestDeletion,
  onChanged,
  onDeletionChanged,
}: {
  subject: SubjectSummary;
  /** Lo que se leyó de sus clases. undefined mientras llega */
  detail: HomeCourse | undefined;
  /** Sus accesos vigentes. null si no se sabe. more es que la lista llegó topada y son al menos esos */
  students: { count: number; more: boolean } | null;
  /** Es el primero con algo que subir, así que lleva el botón lleno */
  fill: boolean;
  api: InstructorApi;
  deletion: CourseDeletionApi;
  deletions: DeletionState<MyDeletions>;
  /** Solo el instructor lo solicita. El administrador elimina desde Cursos */
  canRequestDeletion: boolean;
  onChanged: Said;
  onDeletionChanged: Said;
}) {
  const { tone, icon: Icon } = courseLook(subject.slug);
  const mine = deletions.status === 'ready' ? deletions.value : null;
  const removed = mine?.removed.some((one) => one.subjectId === subject.id) ?? false;
  const counts = copy.counts(subject.blockCount, subject.lessonCount);
  const issues = detail && !removed ? courseIssues(detail) : [];
  const toFill = issues.find(({ kind }) => kind === 'lessons' || kind === 'material');
  const requestable = canRequestDeletion ? mine : null;
  // Un borrador o uno en espera no tiene menú, lo suyo se hace adentro. Sin menú ni botón el pie no sale
  const withMenu =
    !removed &&
    (subject.status === 'published' ||
      subject.status === 'hidden' ||
      (requestable?.pending.some((one) => one.subjectId === subject.id) ?? false));
  const action = fill ? toFill : undefined;
  return (
    <li className="card-lift relative flex min-w-0 flex-col rounded-lg border border-line bg-surface">
      <span
        aria-hidden
        className={cn(
          'grid h-20 place-items-center rounded-t-[calc(var(--radius-lg)-1px)]',
          SUBJECT_TONE_CLASSES[tone].tile,
        )}
      >
        <Icon strokeWidth={1.5} className="size-8" />
      </span>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-3">
            <Link
              to={text.subjectPath(subject.id)}
              state={fromInstructor}
              className="min-w-0 text-xl font-bold break-words text-heading after:absolute after:inset-0 after:rounded-lg after:content-['']"
            >
              {subject.title}
            </Link>
            <StatusBadge status={subject.status} masculine />
          </div>
          <span className="text-fg-muted">
            {students && students.count > 0
              ? copy.countsWithAccess(counts, students.count, students.more)
              : counts}
          </span>
          <DeletionBadge state={deletions} subjectId={subject.id} />
        </div>
        {detail ? (
          <>
            <Lessons detail={detail} />
            {removed ? null : <Issues detail={detail} issues={issues} />}
          </>
        ) : (
          <span role="status" className="flex flex-col gap-2">
            <Skeleton className="h-1.5 w-full" />
            <Skeleton className="w-2/3" />
            <span className="sr-only">{`${copy.loadingDetails}, ${subject.title}`}</span>
          </span>
        )}
        {action || withMenu ? (
          <div data-actions className="mt-auto flex min-h-touch items-center gap-2">
            {action ? (
              <Button asChild size="sm" className="relative max-lg:min-h-touch">
                <Link
                  to={text.subjectPath(subject.id)}
                  state={fromInstructor}
                  aria-label={
                    action.kind === 'lessons'
                      ? copy.addLessonsFor(subject.title)
                      : copy.addMaterialFor(subject.title)
                  }
                >
                  {action.kind === 'lessons' ? copy.addLessons : copy.addMaterial}
                </Link>
              </Button>
            ) : null}
            {withMenu ? (
              <CourseMenu
                subject={subject}
                api={api}
                deletion={deletion}
                mine={requestable}
                onChanged={onChanged}
                onDeletionChanged={onDeletionChanged}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** Cuántas de sus clases ya ven los alumnos. La barra es adorno, porque las dos cuentas van escritas */
function Lessons({ detail }: { detail: HomeCourse }) {
  const { lessons } = detail;
  if (lessons === null || lessons.total === 0) return null;
  const rest = lessons.total - lessons.published;
  return (
    <div className="flex flex-col gap-1.5">
      <span aria-hidden className="flex h-1.5 gap-0.5">
        {lessons.published > 0 ? (
          <span className="rounded-full bg-indicator" style={{ flexGrow: lessons.published }} />
        ) : null}
        {rest > 0 ? (
          <span className="rounded-full bg-line-strong" style={{ flexGrow: rest }} />
        ) : null}
      </span>
      <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
        {lessons.published > 0 ? (
          <Legend className="bg-indicator">{copy.publishedLessons(lessons.published)}</Legend>
        ) : null}
        {rest > 0 ? (
          <Legend className="bg-line-strong">{copy.unpublishedLessons(rest)}</Legend>
        ) : null}
      </span>
    </div>
  );
}

function Legend({ className, children }: { className: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn('size-2 rounded-full', className)} />
      {children}
    </span>
  );
}

function issueText(issue: CourseIssue): string | null {
  switch (issue.kind) {
    case 'lessons':
      return copy.noLessons;
    case 'material':
      return copy.noMaterial(issue.count);
    case 'waiting':
      return copy.waiting(issue.count);
    case 'price':
      return copy.noPrice;
    case 'unread':
      return copy.unread;
    case 'drafts':
      // Ya lo dice la cuenta de sin publicar
      return null;
  }
}

function Issues({ detail, issues }: { detail: HomeCourse; issues: readonly CourseIssue[] }) {
  const lines = issues.flatMap((issue) => {
    const said = issueText(issue);
    return said === null ? [] : [{ kind: issue.kind, said }];
  });
  // Sin nada que decir, solo se afirma que tiene todo si de verdad se leyó y no está escondido
  if (lines.length === 0) {
    return detail.status === 'hidden' ? null : (
      <p className="m-0 flex items-start gap-2 text-sm text-fg-muted">
        <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
        {copy.complete}
      </p>
    );
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
      {lines.map(({ kind, said }) => (
        <li
          key={kind}
          className={cn(
            'flex items-start gap-2',
            kind === 'waiting' ? 'text-fg-muted' : 'font-semibold text-warning',
          )}
        >
          <TriangleAlert
            aria-hidden
            className={cn('mt-0.5 size-4 shrink-0', kind === 'waiting' && 'invisible')}
          />
          {said}
        </li>
      ))}
    </ul>
  );
}

/** Lo que se puede hacer con el curso sin abrirlo. Esconder y solicitar que se elimine preguntan antes, como en su página */
function CourseMenu({
  subject,
  api,
  deletion,
  mine,
  onChanged,
  onDeletionChanged,
}: {
  subject: SubjectSummary;
  api: InstructorApi;
  deletion: CourseDeletionApi;
  /** null si no se puede solicitar que se elimine */
  mine: MyDeletions | null;
  onChanged: Said;
  onDeletionChanged: Said;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<'hide' | 'publish' | 'delete' | 'withdraw' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = mine?.pending.find((one) => one.subjectId === subject.id);
  const { status, title } = subject;

  const ask = (what: NonNullable<typeof asking>) => {
    setError(null);
    setAsking(what);
  };
  const close = () => {
    setAsking(null);
    // La opción del menú que abrió el diálogo ya no existe, así que el foco vuelve al botón del menú
    requestAnimationFrame(() => trigger.current?.focus());
  };
  /** Corre la acción. Si falla lo dice en el diálogo, que se queda abierto */
  const run = async (action: () => Promise<string | null>, done: () => void) => {
    setBusy(true);
    setError(null);
    const failed = await action().catch(() => failureText({ reason: 'network' }));
    setBusy(false);
    if (failed !== null) {
      setError(failed);
      return;
    }
    close();
    done();
  };
  const setStatus = (next: 'published' | 'hidden') => {
    let now: string = next;
    void run(
      async () => {
        const result = await api.setStatus('subject', subject.id, next);
        if (!result.ok) return failureText(failureOf(result));
        now = result.value;
        return null;
      },
      () => {
        onChanged(
          now === 'pending' ? text.submitted : now === 'hidden' ? text.hidden : text.published,
        );
      },
    );
  };
  const problem = error ? (
    <p role="alert" className="m-0 text-sm text-danger">
      {error}
    </p>
  ) : null;

  return (
    <>
      <Menu
        trigger={
          <Button
            ref={trigger}
            variant="ghost"
            size="icon"
            aria-label={copy.menuFor(title)}
            className="relative -mr-2 ml-auto"
          >
            <Ellipsis aria-hidden />
          </Button>
        }
      >
        {status === 'published' ? (
          <MenuItem
            onSelect={() => {
              ask('hide');
            }}
          >
            <EyeOff aria-hidden />
            {text.hide}
          </MenuItem>
        ) : status === 'hidden' ? (
          <MenuItem
            onSelect={() => {
              ask('publish');
            }}
          >
            <Eye aria-hidden />
            {copy.publishAgain}
          </MenuItem>
        ) : null}
        {mine ? (
          <>
            {status === 'published' || status === 'hidden' ? <MenuSeparator /> : null}
            {request ? (
              <MenuItem
                onSelect={() => {
                  ask('withdraw');
                }}
              >
                <Undo2 aria-hidden />
                {deletionCopy.withdraw}
              </MenuItem>
            ) : (
              <MenuItem
                danger
                onSelect={() => {
                  ask('delete');
                }}
              >
                <Trash2 aria-hidden />
                {deletionCopy.button}
              </MenuItem>
            )}
          </>
        ) : null}
      </Menu>
      <ConfirmDialog
        open={asking === 'hide' || asking === 'publish'}
        title={asking === 'publish' ? copy.publishTitle(title) : text.hideConfirmTitle}
        body={asking === 'publish' ? copy.publishBody : text.hideConfirmBody(title)}
        confirmLabel={
          busy ? copy.working : asking === 'publish' ? copy.publishConfirm : text.hideConfirm
        }
        cancelLabel={copy.createCancel}
        busy={busy}
        onCancel={close}
        onConfirm={() => {
          setStatus(asking === 'publish' ? 'published' : 'hidden');
        }}
      >
        {problem}
      </ConfirmDialog>
      <ConfirmDialog
        open={asking === 'delete'}
        danger
        title={deletionCopy.confirmTitle(title)}
        body={deletionCopy.confirmBody}
        confirmLabel={busy ? deletionCopy.working : deletionCopy.confirm}
        cancelLabel={courseDeletionText.cancel}
        busy={busy}
        onCancel={close}
        onConfirm={() => {
          if (reason.trim().length < REASON_MIN) {
            setError(courseDeletionText.hints.reason_required ?? null);
            return;
          }
          void run(
            async () => {
              const result = await deletion.request(subject.id, reason);
              return result.ok ? null : deletionFailureText(result);
            },
            () => {
              setReason('');
              onDeletionChanged(deletionCopy.sent);
            },
          );
        }}
      >
        <TextAreaField
          label={courseDeletionText.reasonLabel}
          hint={deletionCopy.reasonHint}
          value={reason}
          maxLength={REASON_MAX}
          error={error}
          onChange={(event) => {
            setReason(event.target.value);
            setError(null);
          }}
        />
      </ConfirmDialog>
      <ConfirmDialog
        open={asking === 'withdraw'}
        title={copy.withdrawTitle(title)}
        body={copy.withdrawBody}
        confirmLabel={busy ? copy.working : deletionCopy.withdraw}
        cancelLabel={copy.withdrawKeep}
        busy={busy}
        onCancel={close}
        onConfirm={() => {
          if (!request) return;
          void run(
            async () => {
              const result = await deletion.cancel(request.id);
              return result.ok ? null : deletionFailureText(result);
            },
            () => {
              onDeletionChanged(deletionCopy.withdrawn);
            },
          );
        }}
      >
        {problem}
      </ConfirmDialog>
    </>
  );
}
