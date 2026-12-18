// El aviso de que un curso próximo ya abrió. Manda correos a personas, así que primero cuenta a cuántas les llegaría
// (admin_upcoming_open_preview, que no manda nada) y solo encola después de que el admin confirma leyendo ese número.
// Si no se puede avisar (envío apagado, cupón sin crear, nadie pendiente) lo dice y no ofrece el botón. La base cuida
// que cada registro lo reciba una sola vez (20270122000004_student_emails.sql)
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type {
  UpcomingAdminApi,
  UpcomingOpenPreview,
  UpcomingOpenRefusal,
  UpcomingSurvey,
} from '@/data/admin/upcoming/types';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ConfirmPanel, FailureNotice } from '../CourseAdminShared';
import { failureOf, failureText, useCourseAdminLoad } from '../courseAdminState';

const copy = waitlistLaneText.admin.openNotice;

/** Por qué no se puede avisar ahora, o null si sí se puede */
function blockOf(info: UpcomingOpenPreview): string | null {
  if (info.total === 0) return copy.noneRegistered;
  if (info.pending === 0) return copy.nobody;
  if (info.delivery === 'off') return copy.deliveryOff;
  if (info.withCode > 0 && !info.couponReady) return copy.couponMissing(info.couponCode ?? '');
  if (info.subjects.length === 0) return copy.noSubjects;
  return null;
}

const refusalText = (reason: UpcomingOpenRefusal, info: UpcomingOpenPreview): string => {
  if (reason === 'delivery_off') return copy.deliveryOff;
  if (reason === 'coupon_missing') return copy.couponMissing(info.couponCode ?? '');
  return copy.subjectGone;
};

/** Lo que conviene saber antes de confirmar. Solo conteos, sin nombres ni correos */
function Facts({ info }: { info: UpcomingOpenPreview }) {
  const lines = [
    info.pending > 0 && info.withCode > 0 && info.couponCode !== null
      ? copy.withCode(info.withCode, info.couponCode)
      : null,
    info.already > 0 ? copy.already(info.already) : null,
    info.optedOut > 0 ? copy.optedOut(info.optedOut) : null,
    info.pending > 0 && info.delivery === 'paused' ? copy.paused : null,
  ].filter((line): line is string => line !== null);
  if (lines.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-fg-muted">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** El mismo marco de las otras piezas que abre un renglón, para lo que no es una confirmación */
function Panel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-lg border-[1.5px] border-line-strong bg-panel p-4 outline-none"
    >
      <h3 id={titleId} className="m-0 text-base font-bold">
        {title}
      </h3>
      {children}
      <Button variant="ghost" size="sm" className="self-start" onClick={onClose}>
        {copy.close}
      </Button>
    </section>
  );
}

export function SurveyOpenNotice({
  api,
  survey,
  onSent,
  onClose,
}: {
  api: Pick<UpcomingAdminApi, 'openPreview' | 'notifyOpen'>;
  survey: UpcomingSurvey;
  /** Con el texto de lo que pasó, para anunciarlo */
  onSent: (message: string) => void;
  onClose: () => void;
}) {
  const preview = useCourseAdminLoad(() => api.openPreview(survey.id), `apertura-${survey.id}`);
  // null es que el admin no ha elegido, y entonces vale el curso sugerido
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = copy.title(survey.title);

  if (preview.state.status === 'loading') {
    return (
      <Panel title={title} onClose={onClose}>
        <LoadingState label={copy.loading} />
      </Panel>
    );
  }
  if (preview.state.status === 'failed') {
    return (
      <Panel title={title} onClose={onClose}>
        <FailureNotice failure={preview.state.failure} onRetry={preview.reload} />
      </Panel>
    );
  }

  const info = preview.state.value;
  const blocked = blockOf(info);
  if (blocked !== null) {
    return (
      <Panel title={title} onClose={onClose}>
        <p role="status" className="m-0 text-sm text-fg">
          {blocked}
        </p>
        <Facts info={info} />
      </Panel>
    );
  }

  const known = (slug: string | null) =>
    slug !== null && info.subjects.some((subject) => subject.slug === slug) ? slug : '';
  const chosen = picked ?? known(info.suggested);

  const send = async () => {
    if (chosen === '') {
      setError(copy.needSubject);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await api.notifyOpen(survey.id, chosen);
    setBusy(false);
    if (!result.ok) {
      setError(failureText(failureOf(result)));
      return;
    }
    const notice = result.value;
    if (!notice.sent) {
      setError(refusalText(notice.reason, info));
      preview.refresh();
      return;
    }
    if (notice.queued === 0) onSent(copy.sentNone);
    else if (info.delivery === 'paused') onSent(copy.sentPaused(notice.queued, survey.title));
    else onSent(copy.sent(notice.queued, survey.title));
  };

  return (
    <ConfirmPanel
      tone="primary"
      title={title}
      body={copy.body(info.pending, survey.title)}
      confirmLabel={copy.confirm(info.pending)}
      busy={busy}
      error={error}
      onConfirm={() => void send()}
      onCancel={onClose}
    >
      <SelectField
        label={copy.subject}
        hint={copy.subjectHint}
        value={chosen}
        disabled={busy}
        onChange={(event) => {
          setPicked(event.target.value);
          setError(null);
        }}
        options={[
          { value: '', label: copy.choose },
          ...info.subjects.map((subject) => ({ value: subject.slug, label: subject.title })),
        ]}
      />
      <Facts info={info} />
    </ConfirmPanel>
  );
}
