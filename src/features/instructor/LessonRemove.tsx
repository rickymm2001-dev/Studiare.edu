// Eliminar una clase que ya se publicó o se escondió (lo pidió Ricardo el 17 de diciembre de 2026). Antes de preguntar
// se le pide al servidor qué va a pasar. La clase se archiva. Deja de verse y de venderse, y las compras, los accesos,
// los intentos de cuestionario y el avance de los alumnos se quedan en la base. Si el servidor no deja, dice por qué y
// ofrece esconderla. Lo que nunca se publicó se sigue borrando con StatusActions. Dentro de la clase la pregunta sale ahí
// mismo (LessonRemove), y desde el menú de su renglón sale en un diálogo (LessonRemoveDialog). Las dos preguntan lo mismo
import { useEffect, useEffectEvent, useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { LessonDeleteCheck } from '@/data/instructor/instructorApi';
import { Button } from '@/ui/components/button';
import { ConfirmDialog } from '@/ui/components/dialog';
import { ConfirmPanel } from './InstructorShared';
import { failureOf, failureText, text } from './instructorState';

const copy = text.lesson;

type Step =
  | { at: 'idle' }
  | { at: 'checking' }
  | { at: 'failed'; message: string }
  | { at: 'asking'; check: LessonDeleteCheck };

interface RemoveTarget {
  api: InstructorApi;
  lessonId: string;
  title: string;
  status: 'published' | 'hidden';
  /** Elimina la clase. Devuelve el aviso de la falla, o null si salió bien */
  onDelete: () => Promise<string | null>;
  /** La clase quedó escondida y el renglón de afuera debe leerse otra vez */
  onHidden: () => void;
}

/** La pregunta al servidor y lo que se hace con su respuesta. onSettled corre cuando la pregunta se cierra, por lo que sea */
function useLessonRemove(
  { api, lessonId, title, status, onDelete, onHidden }: RemoveTarget,
  onSettled?: () => void,
) {
  const [step, setStep] = useState<Step>({ at: 'idle' });
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    setStep({ at: 'checking' });
    const result = await api.lessonDeleteCheck(lessonId);
    setStep(
      result.ok
        ? { at: 'asking', check: result.value }
        : { at: 'failed', message: failureText(failureOf(result)) },
    );
  };

  const close = () => {
    setStep({ at: 'idle' });
    setError(null);
    onSettled?.();
  };

  const remove = async () => {
    setWorking(true);
    const message = await onDelete();
    setWorking(false);
    if (message === null) close();
    else setError(message);
  };

  const hide = async () => {
    setWorking(true);
    const result = await api.setStatus('lesson', lessonId, 'hidden');
    setWorking(false);
    if (!result.ok) {
      setError(failureText(failureOf(result)));
      return;
    }
    close();
    onHidden();
  };

  /** Lo que se pregunta según lo que contestó el servidor */
  const questionOf = (check: LessonDeleteCheck) => {
    if (check.blocked === null)
      return {
        danger: true,
        title: copy.removeTitle,
        body: [
          copy.removeBody(title),
          check.students > 0 ? copy.removeStudents(check.students) : '',
          copy.removeKeeps,
        ]
          .filter((part) => part !== '')
          .join(' '),
        confirm: copy.removeConfirm,
        run: () => void remove(),
      };
    // Lo publicado se puede esconder aquí mismo. Con un pago en curso, o ya escondida, solo queda esperar
    const hides = check.blocked === 'has_students' && status === 'published';
    return {
      danger: false,
      title: copy.removeBlockedTitle,
      body: [
        text.hints[check.blocked] ?? text.failed.invalid,
        check.blocked === 'has_students' && check.students > 0
          ? copy.removeStudentsNow(check.students)
          : '',
      ]
        .filter((part) => part !== '')
        .join(' '),
      confirm: hides ? copy.removeHide : copy.removeUnderstood,
      run: hides ? () => void hide() : close,
    };
  };

  return { step, setStep, working, error, start, close, questionOf };
}

export function LessonRemove({
  disabled = false,
  ...target
}: RemoveTarget & {
  /** Hay un video de la clase subiendo. Eliminarla ahora cortaría la subida, así que se espera. El motivo lo dice quien lo monta */
  disabled?: boolean;
}) {
  const { step, setStep, working, error, start, close, questionOf } = useLessonRemove(target);
  // Si la subida empieza con la pregunta ya abierta, la pregunta se cierra. No vuelve sola al terminar, porque su
  // conteo de alumnos ya sería viejo. Se pide otra vez con el botón
  if (disabled && step.at === 'asking') setStep({ at: 'idle' });
  const question = step.at === 'asking' && !disabled ? questionOf(step.check) : null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled || step.at === 'checking' || step.at === 'asking'}
          aria-label={copy.removeFor(target.title)}
          onClick={() => void start()}
        >
          {copy.remove}
        </Button>
        {step.at === 'checking' ? (
          <span role="status" className="text-sm text-fg-muted">
            {copy.removeChecking}
          </span>
        ) : null}
      </div>
      {step.at === 'failed' ? (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {step.message}
        </p>
      ) : null}
      {question ? (
        <ConfirmPanel
          tone={question.danger ? 'danger' : 'primary'}
          title={question.title}
          body={question.body}
          confirmLabel={question.confirm}
          busy={working}
          error={error}
          onConfirm={question.run}
          onCancel={close}
        />
      ) : null}
    </div>
  );
}

/** Lo mismo en un diálogo, que le pregunta al servidor en cuanto se abre. Quien lo usa lo monta al abrirlo */
export function LessonRemoveDialog({ onClose, ...target }: RemoveTarget & { onClose: () => void }) {
  const { step, working, error, start, close, questionOf } = useLessonRemove(target, onClose);
  const ask = useEffectEvent(() => void start());
  useEffect(() => {
    ask();
  }, []);
  const question = step.at === 'asking' ? questionOf(step.check) : null;
  const failed = step.at === 'failed';
  return (
    <ConfirmDialog
      open
      danger={question?.danger ?? !failed}
      title={question?.title ?? copy.removeTitle}
      body={question?.body ?? (failed ? step.message : copy.removeChecking)}
      confirmLabel={question?.confirm ?? (failed ? text.retry : copy.removeConfirm)}
      cancelLabel={text.cancel}
      busy={working}
      onCancel={close}
      // Mientras el servidor contesta se puede cancelar, pero todavía no hay nada que aceptar
      onConfirm={() => {
        if (question) question.run();
        else if (failed) void start();
      }}
    >
      {error ? (
        <p role="alert" className="m-0 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
