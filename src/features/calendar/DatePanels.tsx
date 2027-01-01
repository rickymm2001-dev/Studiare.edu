// Lo que se abre encima del calendario nuevo. El alta rápida, el cajón de edición y el detalle, y debajo del calendario lo que
// el alumno aceptó que vea su instructor, con el botón para retirarlo. Se baja aparte, cuando ya se sabe que la base guarda
// título, horas, color y pendientes. Cerrar con algo escrito no lo tira, un aviso deja recuperarlo
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import {
  calendarConsentNeeded,
  calendarDateProblem,
  type CalendarDate,
  type StudentDateProblem,
} from '@/data/catalog/studentDates';
import { isExamKind } from '@/data/schemas/studentDates';
import type { DateSpan } from '@/engines/agenda';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { Button } from '@/ui/components/button';
import { dismissToast, showToast } from '@/ui/components/toastStore';
import { CALENDAR_TITLE_ID } from './calendarIds';
import { DateDetail } from './DateDetail';
import { draftInput, draftOf, draftSpan, isDirty, newDraft, type DateDraft } from './dateDraft';
import { DateDrawer } from './DateDrawer';
import { failureText } from './dateFailure';
import { dateTone, nameOf } from './dateMarks';
import { NoticeNeeded } from './DateNotice';
import { DateQuickAdd, type DateFormProps } from './DateQuickAdd';
import { FloatingPanel } from './FloatingPanel';
import type { PanelAnchor } from './panelAnchor';
import type { DraftPiece } from './pieces';
import type { DateActions } from './useDateActions';
import { useDateSubjects } from './useDateSubjects';
import { canSaveDates, type CalendarDatesState } from './useStudentDates';

const text = calendarDatesText;
const consentText = studentDatesText.calendar.consent;

/** Lo que el calendario le pide a esta parte */
export interface DatePanelsHandle {
  /** Abre el alta rápida con ese día y esa hora, junto a lo que se tocó */
  openNew: (span: DateSpan, anchor: PanelAnchor) => void;
  openDetail: (id: string, anchor: PanelAnchor) => void;
  /** Con share en true abre la edición con la casilla del instructor ya marcada, para pedir lo que falta aceptar */
  openEdit: (date: CalendarDate, share?: boolean) => void;
}

type Panel =
  | { kind: 'quick'; draft: DateDraft; anchor: PanelAnchor }
  | { kind: 'drawer'; draft: DateDraft }
  | { kind: 'detail'; id: string; anchor: PanelAnchor }
  | null;

interface Attempt {
  /** Ya intentó guardar, y desde ahí se dice lo que falta */
  checked: boolean;
  count: number;
  /** La casilla de la aceptación. Nunca viene marcada */
  accepted: boolean;
  /** Lo que contestó el servidor */
  problem: StudentDateProblem | null;
  error: string | null;
}
const FRESH: Attempt = { checked: false, count: 0, accepted: false, problem: null, error: null };

/** Los que se dicen junto a su campo. Los demás van al pie del formulario */
const FIELD_PROBLEMS: readonly StudentDateProblem[] = [
  'invalid_kind',
  'subject_required',
  'invalid_subject',
  'invalid_day',
  'invalid_note',
  'invalid_title',
  'title_required',
  'invalid_time',
  'notice_required',
  'consent_required',
];

export function DatePanels({
  ref,
  state,
  actions,
  today,
  wide,
  ghost,
  onDraft,
}: {
  ref?: Ref<DatePanelsHandle>;
  state: CalendarDatesState;
  actions: DateActions;
  today: string;
  /** Hay lugar para una burbuja junto a la fecha */
  wide: boolean;
  /** La pieza punteada que ya pintó el calendario, para que la burbuja la siga */
  ghost: DraftPiece | null;
  /** Dice al calendario dónde va la fecha nueva mientras se escribe */
  onDraft: (piece: DraftPiece | null) => void;
}) {
  const { entries, consentedAt, noticeAccepted, acceptNotice, online } = state;
  const [panel, setPanel] = useState<Panel>(null);
  const [attempt, setAttempt] = useState(FRESH);
  const [busy, setBusy] = useState(false);
  const recovery = useRef<number | null>(null);
  /** Lo abierto tiene algo escrito. Tocar el calendario lo cierra con su aviso, y no abre otra cosa encima */
  const unsaved = useRef(false);
  /** Se acaba de cerrar así, y falta el clic de ese mismo toque */
  const held = useRef(false);
  const withdrawButton = useRef<HTMLButtonElement>(null);
  const subjects = useDateSubjects(online);
  const canSave = canSaveDates(state);

  const show = useCallback((next: Panel) => {
    if (recovery.current !== null) dismissToast(recovery.current);
    recovery.current = null;
    setAttempt(FRESH);
    setPanel(next);
  }, []);
  const openEdit = useCallback(
    (date: CalendarDate, share = false) => {
      const next = draftOf(date);
      show({ kind: 'drawer', draft: share ? { ...next, share: true } : next });
    },
    [show],
  );
  useImperativeHandle(
    ref,
    () => ({
      openNew: (span, anchor) => {
        if (unsaved.current || held.current) return;
        show({ kind: 'quick', draft: newDraft(span), anchor });
      },
      openDetail: (id, anchor) => {
        if (unsaved.current || held.current) return;
        show({ kind: 'detail', id, anchor });
      },
      openEdit,
    }),
    [show, openEdit],
  );
  useEffect(
    () => () => {
      if (recovery.current !== null) dismissToast(recovery.current);
    },
    [],
  );

  const draft = panel === null || panel.kind === 'detail' ? null : panel.draft;
  const entryOf = (id: string | null) => entries.find((entry) => entry.id === id) ?? null;
  const before = draft === null ? null : entryOf(draft.id);
  const subjectId = draft?.subjectId ?? null;
  const subjectTitle =
    subjectId === null
      ? null
      : (subjects.subjects?.find((subject) => subject.id === subjectId)?.title ??
        (before?.subjectId === subjectId ? before.subjectTitle : null));

  // La pieza punteada. Solo para una nueva, porque al editar la fecha ya está a la vista. Quien la recibe no cambia nada si
  // es la misma
  useEffect(() => {
    if (draft?.id !== null || draft.day === '') {
      onDraft(null);
      return;
    }
    const { title, kind, color } = draft;
    const shape = { title, kind, color, subjectTitle };
    onDraft({ ...draftSpan(draft), title: nameOf(shape), tone: dateTone(shape), kind });
  }, [onDraft, draft, subjectTitle]);

  const dirty = draft !== null && isDirty(draft, before);
  useEffect(() => {
    unsaved.current = dirty;
  }, [dirty]);

  const close = (byPress = false) => {
    if (busy) return;
    if (panel && panel.kind !== 'detail' && dirty) {
      const kept = panel;
      if (byPress) {
        held.current = true;
        const release = () => {
          held.current = false;
        };
        window.addEventListener('pointerdown', release, { capture: true, once: true });
        window.addEventListener('click', () => setTimeout(release, 0), {
          capture: true,
          once: true,
        });
      }
      recovery.current = showToast({
        text: text.toast.draft,
        action: {
          label: text.toast.recover,
          onSelect: () => {
            show({ kind: 'drawer', draft: kept.draft });
          },
        },
      });
    }
    setPanel(null);
  };

  const editor = ((): DateFormProps | null => {
    if (draft === null) return null;
    const input = draftInput(draft, attempt.accepted);
    const needs = calendarConsentNeeded(input, before, {
      notice: noticeAccepted,
      name: consentedAt !== null,
    });
    const missing =
      calendarDateProblem(input, today) ??
      (needs.notice
        ? 'notice_required'
        : needs.name && !attempt.accepted
          ? 'consent_required'
          : null);
    const save = async () => {
      if (!canSave || busy) return;
      if (missing !== null) {
        setAttempt((old) => ({ ...old, checked: true, count: old.count + 1, error: null }));
        return;
      }
      setBusy(true);
      const result = await actions.save(
        { ...input, acceptName: needs.name && attempt.accepted },
        subjectTitle,
        before,
      );
      setBusy(false);
      if (result.ok) {
        setPanel(null);
        return;
      }
      const problem = result.problem ?? null;
      const inField = problem !== null && FIELD_PROBLEMS.includes(problem);
      setAttempt((old) => ({
        ...old,
        checked: true,
        count: old.count + 1,
        problem,
        error: inField ? null : failureText(result, input.kind),
      }));
    };
    return {
      fields: {
        draft,
        before,
        onChange: (next) => {
          // Al corregir, lo que contestó el servidor ya no vale
          setAttempt((old) => ({ ...old, problem: null, error: null }));
          setPanel((old) => (old && old.kind !== 'detail' ? { ...old, draft: next } : old));
        },
        problem: attempt.problem ?? (attempt.checked ? missing : null),
        subjects,
        needs: isExamKind(draft.kind) && draft.share ? needs : { notice: false, name: false },
        seesName: consentedAt !== null || needs.name,
        accepted: attempt.accepted,
        onAccepted: (accepted) => {
          setAttempt((old) => ({ ...old, accepted }));
        },
        onAcceptNotice: acceptNotice,
        today,
      },
      attempts: attempt.count,
      error: attempt.error,
      busy,
      canSave,
      onSave: () => {
        void save();
      },
    };
  })();

  const detail = panel?.kind === 'detail' ? entryOf(panel.id) : null;

  return (
    <>
      {panel?.kind === 'quick' && editor ? (
        <FloatingPanel
          open
          onClose={close}
          label={studentDatesText.calendar.form.newTitle}
          wide={wide}
          anchor={panel.anchor}
          follow="[data-draft]"
          place={ghost}
        >
          <DateQuickAdd
            {...editor}
            onMore={() => {
              setPanel({ kind: 'drawer', draft: panel.draft });
            }}
          />
        </FloatingPanel>
      ) : null}
      {panel?.kind === 'drawer' && editor ? (
        <DateDrawer
          {...editor}
          isNew={panel.draft.id === null}
          onClose={() => {
            close();
          }}
        />
      ) : null}
      {panel?.kind === 'detail' && detail ? (
        <FloatingPanel
          open
          onClose={close}
          label={text.detail.label}
          wide={wide}
          anchor={panel.anchor}
          place={detail}
        >
          <DateDetail
            date={detail}
            today={today}
            editable={canSave}
            onEdit={() => {
              openEdit(detail);
            }}
            onRemove={() => {
              setPanel(null);
              actions.remove(detail);
            }}
            onColor={(color) => {
              actions.change(detail, { color }, text.toast.painted(nameOf(detail)));
            }}
            onDone={(done) => {
              actions.setDone(detail, done);
            }}
            onShare={(share) => {
              const needs = calendarConsentNeeded(
                { kind: detail.kind, subjectId: detail.subjectId, share },
                detail,
                { notice: noticeAccepted, name: consentedAt !== null },
              );
              // Falta aceptar algo, y eso se lee y se acepta en el formulario
              if (needs.notice || needs.name) {
                openEdit(detail, true);
                return;
              }
              const name = nameOf(detail);
              actions.change(
                detail,
                { isPrivate: !share },
                share ? text.toast.shared(name) : text.toast.unshared(name),
              );
            }}
          />
        </FloatingPanel>
      ) : null}

      {consentedAt === null ? null : (
        <section
          aria-label={text.consentLabel}
          className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
        >
          {/* Con el permiso dado y sin el aviso vigente, el instructor ve el alias. Se dice y se puede aceptar aquí */}
          {!noticeAccepted && canSave ? (
            <NoticeNeeded
              onAccept={acceptNotice}
              onDone={() => {
                showToast({ text: studentDatesText.calendar.notice.done });
                withdrawButton.current?.focus();
              }}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 basis-56 text-sm text-fg-muted">
              {consentText.accepted(consentedAt)}
            </p>
            <Button
              ref={withdrawButton}
              type="button"
              variant="ghost"
              size="sm"
              disabled={!canSave}
              onClick={() => {
                void actions.withdraw().then((done) => {
                  // El renglón se va con el permiso, y el foco pasa al calendario
                  if (done) document.getElementById(CALENDAR_TITLE_ID)?.focus();
                });
              }}
            >
              {consentText.withdraw}
            </Button>
          </div>
        </section>
      )}
    </>
  );
}
