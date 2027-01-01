// El aviso de privacidad de las fechas que ve el instructor. El enlace para leerlo y el bloque que pide aceptar el vigente
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { studentDatesText } from '@/i18n/lanes/studentDates';
import { Button } from '@/ui/components/button';

const text = studentDatesText.calendar;

/** El enlace al aviso de privacidad, en otra pestaña para no perder lo escrito */
export function NoticeLink({ label }: { label: string }) {
  return (
    <Link
      to={screenPath('privacyNotice')}
      target="_blank"
      rel="noopener"
      className="self-start text-sm underline underline-offset-4"
    >
      {label}
      <span className="sr-only"> ({text.notice.newTab})</span>
    </Link>
  );
}

/** Falta aceptar el aviso vigente. Deja leerlo y aceptarlo aquí mismo */
export function NoticeNeeded({
  onAccept,
  onDone,
}: {
  onAccept: () => Promise<boolean>;
  onDone: () => void;
}) {
  const id = useId();
  const [status, setStatus] = useState<'idle' | 'saving' | 'failed'>('idle');
  const accept = async () => {
    setStatus('saving');
    const done = await onAccept();
    setStatus(done ? 'idle' : 'failed');
    if (done) onDone();
  };
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-2 rounded-md border border-line bg-muted p-3"
    >
      <h4 id={id} className="text-sm font-semibold">
        {text.notice.title}
      </h4>
      <p className="text-sm">{text.notice.body}</p>
      <NoticeLink label={text.notice.read} />
      {status === 'failed' ? (
        <p role="alert" className="text-sm text-danger">
          {text.notice.failed}
        </p>
      ) : null}
      <Button
        type="button"
        size="sm"
        className="self-start"
        disabled={status === 'saving'}
        onClick={() => {
          void accept();
        }}
      >
        {status === 'saving' ? text.notice.saving : text.notice.accept}
      </Button>
    </section>
  );
}
