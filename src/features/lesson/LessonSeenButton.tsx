// «Marcar como vista» y su contrario, en el encabezado de la clase (docs/REPLANTEO_ESTRUCTURA.md). La marca es del
// alumno y va aparte de lo reproducido. Sirve para dar por terminada una clase en el temario, en Mis cursos y en
// Inicio, y no cuenta como video visto para nada más (docs/VIDEO.md, sección 6).
//
// El cambio se pinta de inmediato y, si el servidor no lo guarda, regresa a como estaba y lo dice. Solo se monta
// cuando el servidor ya guarda marcas, así que con un servidor sin la migración el botón ni aparece
import { Check, CircleCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SetLessonSeenFailure, SetLessonSeenResult } from '@/data/catalog/lessonProgress';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';

const text = lessonLaneText.seenMark;

export type SetLessonSeen = (lessonId: string, seen: boolean) => Promise<SetLessonSeenResult>;

const FAILURE_TEXT: Record<SetLessonSeenFailure, string> = {
  unavailable: text.errorUnavailable,
  no_access: text.errorNoAccess,
  staff: text.errorStaff,
  device: text.errorDevice,
  unauthorized: text.errorSession,
  failed: text.errorFailed,
};

export function LessonSeenButton({
  lessonId,
  seen,
  onChange,
  setSeen,
  className,
}: {
  lessonId: string;
  /** Cómo está la marca ahora */
  seen: boolean;
  /** Avisa el cambio para que el temario lo pinte. También avisa cuando el cambio se deshace */
  onChange: (seen: boolean) => void;
  setSeen: SetLessonSeen;
  className?: string;
}) {
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<SetLessonSeenFailure | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const toggle = () => {
    if (saving) return;
    const before = seen;
    const next = !before;
    setSaving(true);
    setFailure(null);
    onChange(next);
    const settle = (result: SetLessonSeenResult) => {
      if (!alive.current) return;
      setSaving(false);
      if (result.ok) {
        if (result.seen !== next) onChange(result.seen);
        return;
      }
      onChange(before);
      setFailure(result.reason);
    };
    setSeen(lessonId, next).then(settle, () => {
      settle({ ok: false, reason: 'failed' });
    });
  };

  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <Button
        type="button"
        size="sm"
        variant="light"
        // Mientras guarda no se apaga con disabled, para que el foco no se pierda. Solo ignora el segundo toque
        aria-disabled={saving || undefined}
        aria-label={seen ? text.unmark : text.mark}
        title={seen ? text.unmarkHint : text.markHint}
        onClick={toggle}
        className="min-h-11 self-start max-sm:gap-1 max-sm:px-2.5 max-[22rem]:px-2 [&_svg]:size-4"
      >
        {seen ? <Check aria-hidden /> : <CircleCheck aria-hidden className="max-sm:hidden" />}
        {/* En el teléfono va más corto y sin icono, para que quepa junto a Siguiente y al reloj. El nombre completo sigue en
            aria-label */}
        <span className="max-sm:hidden">{seen ? text.unmark : text.mark}</span>
        <span className="sm:hidden">{seen ? text.unmarkShort : text.markShort}</span>
      </Button>
      <p role="status" className="m-0 max-w-xs text-xs text-danger empty:hidden">
        {failure ? FAILURE_TEXT[failure] : null}
      </p>
    </div>
  );
}
