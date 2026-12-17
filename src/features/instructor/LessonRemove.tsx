// Eliminar una clase que ya se publicó o se escondió (lo pidió Ricardo el 17 de diciembre de 2026). Antes de preguntar
// se le pide al servidor qué va a pasar. La clase se archiva. Deja de verse y de venderse, y las compras, los accesos,
// los intentos de cuestionario y el avance de los alumnos se quedan en la base. Si el servidor no deja, dice por qué y
// ofrece esconderla. Lo que nunca se publicó se sigue borrando con StatusActions
import { useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import type { LessonDeleteCheck } from '@/data/instructor/instructorApi';
import { Button } from '@/ui/components/button';
import { ConfirmPanel } from './InstructorShared';
import { failureOf, failureText, text } from './instructorState';

const copy = text.lesson;

type Step =
  | { at: 'idle' }
  | { at: 'checking' }
  | { at: 'failed'; message: string }
  | { at: 'asking'; check: LessonDeleteCheck };

export function LessonRemove({
  api,
  lessonId,
  title,
  status,
  disabled = false,
  onDelete,
  onHidden,
}: {
  api: InstructorApi;
  lessonId: string;
  title: string;
  status: 'published' | 'hidden';
  /** Hay un video de la clase subiendo. Eliminarla ahora cortaría la subida, así que se espera. El motivo lo dice quien lo monta */
  disabled?: boolean;
  /** Elimina la clase. Devuelve el aviso de la falla, o null si salió bien */
  onDelete: () => Promise<string | null>;
  /** La clase quedó escondida y el renglón de afuera debe leerse otra vez */
  onHidden: () => void;
}) {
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

  // Si la subida empieza con la pregunta ya abierta, la pregunta se cierra. No vuelve sola al terminar, porque su
  // conteo de alumnos ya sería viejo. Se pide otra vez con el botón
  if (disabled && step.at === 'asking') setStep({ at: 'idle' });
  const check = step.at === 'asking' && !disabled ? step.check : null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled || step.at === 'checking' || step.at === 'asking'}
          aria-label={copy.removeFor(title)}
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
      {check && check.blocked !== null ? (
        <ConfirmPanel
          tone="primary"
          title={copy.removeBlockedTitle}
          body={[
            text.hints[check.blocked] ?? text.failed.invalid,
            check.blocked === 'has_students' && check.students > 0
              ? copy.removeStudentsNow(check.students)
              : '',
          ]
            .filter((part) => part !== '')
            .join(' ')}
          // Lo publicado se puede esconder aquí mismo. Con un pago en curso, o ya escondida, solo queda esperar
          confirmLabel={
            check.blocked === 'has_students' && status === 'published'
              ? copy.removeHide
              : copy.removeUnderstood
          }
          busy={working}
          error={error}
          onConfirm={() => {
            if (check.blocked === 'has_students' && status === 'published') void hide();
            else close();
          }}
          onCancel={close}
        />
      ) : null}
      {check?.blocked === null ? (
        <ConfirmPanel
          title={copy.removeTitle}
          body={[
            copy.removeBody(title),
            check.students > 0 ? copy.removeStudents(check.students) : '',
            copy.removeKeeps,
          ]
            .filter((part) => part !== '')
            .join(' ')}
          confirmLabel={copy.removeConfirm}
          busy={working}
          error={error}
          onConfirm={() => void remove()}
          onCancel={close}
        />
      ) : null}
    </div>
  );
}
