// Tu instructor, a un mensaje. La sección de Mis cursos con el seguimiento de cada curso que lo tiene prendido y que el
// alumno compró. WhatsApp con el mensaje ya escrito, la sesión semanal en Google Meet con su botón para agregarla a
// Google Calendar, y el grupo de estudio para armarlo, invitar por WhatsApp, entrar con código o salir. El número y los
// enlaces solo los da la base a quien le tocan. Se carga sola para no frenar la lista de cursos si falla
import { CalendarPlus, Copy, MessageCircle, Users, Video } from 'lucide-react';
import { useCallback, useId, useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import type { CourseSupportApi, MySubjectSupport } from '@/data/catalog/courseSupport';
import {
  googleCalendarLink,
  nextSlotLocal,
  normalizeGroupCode,
  pointsToLive,
  validGroupName,
  whatsappChatLink,
  whatsappShareLink,
} from '@/engines/courseSupport';
import { coursePath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { supportLaneText } from '@/i18n/lanes/support';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { defaultCourseSupportApi } from './api';
import { groupErrorText } from './groupErrors';
import { groupInvitePath } from './paths';

const text = supportLaneText.mine;
const errors = text.errors;

export interface MySupportSectionProps {
  api?: CourseSupportApi;
  now?: () => Date;
  /** El origen de la página para armar el enlace de invitación. En pruebas se fija */
  origin?: string;
}

export function MySupportSection({
  api = defaultCourseSupportApi,
  now = () => new Date(),
  origin = typeof window === 'undefined' ? '' : window.location.origin,
}: MySupportSectionProps) {
  const load = useCallback(() => api.loadMine(), [api]);
  const { state, retry } = useLoaded(load);
  if (state.status === 'loading') return null;
  if (state.status === 'error' || !state.value.ok) {
    // Sin sesión o en otro dispositivo, Mis cursos ya lo dice. Aquí solo se avisa un fallo común
    if (state.status === 'ready' && !state.value.ok && state.value.reason !== 'failed') return null;
    return (
      <p role="alert" className="m-0 flex flex-wrap items-center gap-3 text-sm text-fg-muted">
        {errors.failed}
        <Button type="button" variant="ghost" size="sm" onClick={retry}>
          {errors.retry}
        </Button>
      </p>
    );
  }
  const subjects = state.value.subjects;
  if (subjects.length === 0) return null;
  return (
    <section aria-labelledby="tu-instructor" data-my-support="" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2
          id="tu-instructor"
          className="m-0 text-[1.0625rem] leading-[1.625rem] font-extrabold tracking-tight text-heading"
        >
          {text.title}
        </h2>
        <p className="m-0 text-xs text-fg-muted lg:pb-[0.4375rem]">{text.intro}</p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {subjects.map((subject) => (
          <li key={subject.subjectId}>
            <SubjectSupportCard
              support={subject}
              named={subjects.length > 1}
              api={api}
              now={now()}
              origin={origin}
              onChanged={retry}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SubjectSupportCard({
  support,
  named,
  api,
  now,
  origin,
  onChanged,
}: {
  support: MySubjectSupport;
  /** Con varios cursos cada tarjeta dice de cuál es. Con uno solo el título es solo para el lector de pantalla */
  named: boolean;
  api: CourseSupportApi;
  now: Date;
  origin: string;
  onChanged: () => void;
}) {
  const chat = whatsappChatLink(
    support.whatsapp,
    supportLaneText.general.message(support.instructorName, support.subjectTitle),
  );
  const missing = pointsToLive(support.coveragePct, support.liveThresholdPct);
  return (
    <article
      aria-labelledby={`seguimiento-${support.subjectId}`}
      className="flex h-full flex-col gap-3 rounded-[0.875rem] border border-line bg-surface p-4 lg:px-[1.1875rem]"
    >
      {/* Lámina 10. Ya no va la barra de cuánto tienes del curso, eso lo dice la tarjeta del curso */}
      <header className="flex flex-col gap-1">
        <h3
          id={`seguimiento-${support.subjectId}`}
          className={named ? 'm-0 text-base font-extrabold text-heading' : 'sr-only'}
        >
          {support.subjectTitle}
        </h3>
        <p className="m-0 text-xs text-fg">
          {text.doubts} <span className="text-primary-ink">{text.doubtsContact}</span>
        </p>
      </header>

      <div className="flex flex-col">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {chat ? (
            <Button asChild size="sm">
              <a
                href={chat}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={text.whatsappLabel(support.instructorName, support.subjectTitle)}
              >
                <MessageCircle aria-hidden className="size-4" />
                {text.whatsapp}
              </a>
            </Button>
          ) : null}
          <p className="m-0 text-xs text-fg lg:ps-3">
            <span className="font-semibold">
              {text.reply(support.replyHoursMin, support.replyHoursMax)}
            </span>
            {support.serviceHours ? (
              <span className="text-fg-muted"> · {text.hours(support.serviceHours)}</span>
            ) : null}
          </p>
        </div>
      </div>

      {support.tier === 'whatsapp' ? (
        // Sin sesión en vivo en el curso no se invita a completar para llegar a ella
        support.hasLive ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <p className="m-0 text-sm text-fg">{text.upsell(missing)}</p>
            <Button asChild variant="secondary" size="sm" className="self-start">
              <Link to={coursePath(support.subjectSlug)}>{text.upsellLink}</Link>
            </Button>
          </div>
        ) : null
      ) : (
        <>
          <LiveBlock support={support} now={now} />
          <GroupBlock support={support} api={api} origin={origin} onChanged={onChanged} />
        </>
      )}
    </article>
  );
}

function LiveBlock({ support, now }: { support: MySubjectSupport; now: Date }) {
  const url = support.group?.liveUrl ?? support.liveUrl;
  const slot = support.group?.liveSlot ?? support.liveSlot;
  const next = slot ? nextSlotLocal(slot, now) : null;
  const calendar =
    slot && url
      ? googleCalendarLink(slot, now, {
          title: text.live.eventTitle(support.subjectTitle),
          details: `${text.live.eventDetails(support.subjectTitle, support.group?.name ?? null)}\n${url}`,
          location: url,
        })
      : null;
  return (
    <div className="flex flex-col gap-1.5 border-t border-line pt-3">
      <h4 className="m-0 inline-flex items-center gap-2 text-sm font-bold text-heading">
        <Video aria-hidden className="size-4 text-primary-ink" />
        {text.live.title}
      </h4>
      {slot && (url || support.hasLive) ? (
        <p className="m-0 text-sm text-fg">
          {supportLaneText.slot(slot.weekday, slot.time)}
          {next ? (
            <span className="text-fg-muted">
              {' · '}
              {text.live.next(supportLaneText.nextDate(next.dateLabel.day, next.dateLabel.month))}
            </span>
          ) : null}
        </p>
      ) : null}
      {url ? (
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={text.live.joinLabel(support.subjectTitle)}
            >
              {text.live.join}
            </a>
          </Button>
          {calendar ? (
            <Button asChild size="sm" variant="secondary">
              <a
                href={calendar}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={text.live.calendarLabel(support.subjectTitle)}
              >
                <CalendarPlus aria-hidden className="size-4" />
                {text.live.calendar}
              </a>
            </Button>
          ) : null}
        </div>
      ) : (
        // Con la base al día, sin enlace guardado no hay sesión. Una base anterior no lo sabe y sigue prometiéndolo
        <p className="m-0 text-sm text-fg-muted">
          {support.hasLive ? text.live.pending : supportLaneText.staff.status.noLive}
        </p>
      )}
    </div>
  );
}

const groupHeading = (
  <h4 className="m-0 inline-flex items-center gap-2 text-sm font-bold text-heading">
    <Users aria-hidden className="size-4 text-primary-ink" />
    {text.group.title}
  </h4>
);

function GroupBlock({
  support,
  api,
  origin,
  onChanged,
}: {
  support: MySubjectSupport;
  api: CourseSupportApi;
  origin: string;
  onChanged: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      {support.group ? (
        <MyGroup support={support} api={api} origin={origin} onChanged={onChanged} />
      ) : (
        <>
          {groupHeading}
          <NoGroup support={support} api={api} onChanged={onChanged} />
        </>
      )}
    </div>
  );
}

function MyGroup({
  support,
  api,
  origin,
  onChanged,
}: {
  support: MySubjectSupport;
  api: CourseSupportApi;
  origin: string;
  onChanged: () => void;
}) {
  const group = support.group;
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!group) return null;
  const link = `${origin}${groupInvitePath(group.code)}`;
  const share = whatsappShareLink(text.group.invitation(group.name, support.subjectTitle, link));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const leave = async () => {
    setBusy(true);
    setError(null);
    const result = await api.leaveGroup(support.subjectId);
    setBusy(false);
    if (result.ok) onChanged();
    else setError(errors[result.reason]);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Lámina 10. Salir del grupo va arriba a la derecha, frente al título, y los lugares debajo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {groupHeading}
        {confirming ? null : (
          <button
            type="button"
            className="-my-2 inline-flex min-h-11 items-center rounded-md px-1 text-xs font-bold text-fg-muted hover:text-fg"
            onClick={() => {
              setConfirming(true);
            }}
          >
            {text.group.leave}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="m-0 flex flex-wrap items-baseline gap-x-3 text-base text-fg">
          <span className="font-medium">{group.name}</span>
          {group.isMine ? <span className="text-xs text-fg-muted">{text.group.you}</span> : null}
        </p>
        <span className="text-xs text-fg-muted">
          {text.group.members(group.members.length, support.groupMax)}
        </span>
      </div>
      <ul aria-label={text.group.membersLabel} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {group.members.map((name, position) => (
          <li
            // Dos alumnos pueden llamarse igual o salir como Alumno
            key={`${name}-${String(position)}`}
            className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-fg"
          >
            {name}
          </li>
        ))}
      </ul>
      {group.members.length < support.groupMax ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm">
            <a href={share} target="_blank" rel="noopener noreferrer">
              {text.group.invite}
            </a>
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => void copy()}>
            <Copy aria-hidden className="size-4" />
            {copied ? text.group.copied : text.group.copy}
          </Button>
          <span className="font-mono text-xs text-fg-muted">{text.group.code(group.code)}</span>
        </div>
      ) : null}
      <span aria-live="polite" className="sr-only">
        {copied ? text.group.copied : ''}
      </span>
      {confirming ? (
        <div
          role="group"
          aria-label={text.group.leave}
          className="flex flex-col gap-2 rounded-lg bg-muted p-3"
        >
          <p className="m-0 text-sm text-fg">{text.group.leaveConfirm}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => void leave()}
            >
              {text.group.leaveYes}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setConfirming(false);
              }}
            >
              {text.group.leaveNo}
            </Button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="m-0 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function NoGroup({
  support,
  api,
  onChanged,
}: {
  support: MySubjectSupport;
  api: CourseSupportApi;
  onChanged: () => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const formId = useId();

  const create = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!validGroupName(name)) {
      setError(errors.invalid_name);
      return;
    }
    setBusy('create');
    setError(null);
    const result = await api.createGroup(support.subjectId, name.trim());
    setBusy(null);
    if (result.ok) onChanged();
    else setError(groupErrorText(result.reason, support.liveThresholdPct));
  };
  const join = async (event: SyntheticEvent) => {
    event.preventDefault();
    const normalized = normalizeGroupCode(code);
    if (!normalized) {
      setError(errors.invalid_code);
      return;
    }
    setBusy('join');
    setError(null);
    const result = await api.joinGroup(normalized);
    setBusy(null);
    if (result.ok) onChanged();
    else setError(groupErrorText(result.reason, support.liveThresholdPct));
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-sm text-fg-muted">{text.group.none}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <form
          aria-labelledby={`${formId}-crear`}
          onSubmit={(event) => void create(event)}
          className="flex flex-col items-start gap-2 [&>div]:w-full"
        >
          <span id={`${formId}-crear`} className="sr-only">
            {text.group.create}
          </span>
          <TextField
            label={text.group.nameLabel}
            placeholder={text.group.namePlaceholder}
            value={name}
            maxLength={40}
            onChange={(event) => {
              setName(event.target.value);
            }}
            className="flex-1"
          />
          <Button type="submit" size="sm" disabled={busy !== null}>
            {busy === 'create' ? text.group.creating : text.group.create}
          </Button>
        </form>
        <form
          aria-labelledby={`${formId}-entrar`}
          onSubmit={(event) => void join(event)}
          className="flex flex-col items-start gap-2 [&>div]:w-full"
        >
          <span id={`${formId}-entrar`} className="sr-only">
            {text.group.joinTitle}
          </span>
          <TextField
            label={text.group.joinTitle}
            placeholder="ABCD2345"
            value={code}
            maxLength={12}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={(event) => {
              setCode(event.target.value);
            }}
            className={cn('flex-1')}
          />
          <Button type="submit" size="sm" variant="secondary" disabled={busy !== null}>
            {text.group.join}
          </Button>
        </form>
      </div>
      {error ? (
        <p role="alert" className="m-0 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
