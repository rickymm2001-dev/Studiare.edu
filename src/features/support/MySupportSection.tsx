// La columna del instructor en Mis cursos, con el seguimiento de cada curso que lo tiene prendido y que el alumno compró.
// Son tarjetas aparte. Tu instructor, a un mensaje, con el WhatsApp y el mensaje ya escrito. La sesión semanal en vivo en
// pastel claro (LiveSessionCard). Y el grupo de estudio, que se pliega y sin grupo dice que ahí se arma, para crearlo,
// invitar por WhatsApp, entrar con código o salir. El número y los enlaces solo los da la base a quien le tocan. Se carga sola para no frenar la lista de
// cursos si falla
import { Copy, MessageCircle } from 'lucide-react';
import { Fragment, useCallback, useId, useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import type { CourseSupportApi, MySubjectSupport } from '@/data/catalog/courseSupport';
import {
  normalizeGroupCode,
  pointsToLive,
  validGroupName,
  whatsappChatLink,
  whatsappShareLink,
} from '@/engines/courseSupport';
import { coursePath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { myCoursesText } from '@/i18n/lanes/myCourses';
import { supportLaneText } from '@/i18n/lanes/support';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { TextField } from '@/ui/components/field';
import { Skeleton } from '@/ui/components/skeleton';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { defaultCourseSupportApi } from './api';
import { groupErrorText } from './groupErrors';
import { LiveSessionCard } from './LiveSessionCard';
import { groupInvitePath } from './paths';

const text = supportLaneText.mine;
const errors = text.errors;
/** El ancho desde el que esta columna sube junto a los resúmenes. Ahí el grupo de estudio cabe abierto */
const SIDE_QUERY = '(min-width: 90rem)';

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
  const wide = useMediaQuery(SIDE_QUERY);
  // Crear, entrar o salir vuelve a cargar la columna. El grupo que se acaba de mover queda abierto, con su resultado
  const [touched, setTouched] = useState<string | null>(null);
  if (state.status === 'loading') return <SupportPlaceholder />;
  if (state.status === 'error' || !state.value.ok) {
    // Sin sesión o en otro dispositivo, Mis cursos ya lo dice. Aquí solo se avisa un fallo común
    if (state.status === 'ready' && !state.value.ok && state.value.reason !== 'failed') return null;
    return (
      <p
        role="alert"
        // Con la marca el aviso conserva su columna, junto a los cursos y no debajo de toda la tabla
        data-my-support=""
        className="m-0 flex flex-wrap items-center gap-3 text-sm text-fg-muted"
      >
        {errors.failed}
        <Button type="button" variant="ghost" size="sm" onClick={retry}>
          {errors.retry}
        </Button>
      </p>
    );
  }
  const subjects = state.value.subjects;
  if (subjects.length === 0) return null;
  const changed = (subjectId: string) => () => {
    setTouched(subjectId);
    retry();
  };
  return (
    <section aria-labelledby="tu-instructor" data-my-support="" className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4">
        <CardTitle id="tu-instructor" className="m-0">
          {text.title}
        </CardTitle>
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {subjects.map((subject) => (
            <li
              key={subject.subjectId}
              className="border-t border-line pt-4 first:border-t-0 first:pt-0"
            >
              <InstructorContact support={subject} />
            </li>
          ))}
        </ul>
      </Card>
      {subjects.map((subject) =>
        subject.tier === 'group' ? (
          <Fragment key={subject.subjectId}>
            <LiveSessionCard support={subject} now={now()} as="h3" />
            <Disclosure
              title={subject.group ? text.group.title : text.group.titleNone}
              // Con varios cursos cada grupo dice de cuál es
              summary={subjects.length > 1 ? subject.subjectTitle : undefined}
              defaultOpen={wide || touched === subject.subjectId}
              bodyClassName="p-4"
            >
              {subject.group ? (
                <MyGroup
                  support={subject}
                  api={api}
                  origin={origin}
                  onChanged={changed(subject.subjectId)}
                />
              ) : (
                <NoGroup support={subject} api={api} onChanged={changed(subject.subjectId)} />
              )}
            </Disclosure>
          </Fragment>
        ) : null,
      )}
    </section>
  );
}

/** Guarda el lugar de la columna mientras carga, para que la tabla y los resúmenes no se encojan al llegar */
function SupportPlaceholder() {
  return (
    <div aria-hidden data-my-support="">
      <Card lift={false} className="flex flex-col gap-4">
        <Skeleton className="h-5 w-1/2" />
        <div className="flex items-center gap-3">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="w-3/4" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
        <Skeleton className="h-11 rounded-full" />
      </Card>
    </div>
  );
}

/** Quién resuelve las dudas de un curso, en cuánto contesta y el botón que abre el chat */
function InstructorContact({ support }: { support: MySubjectSupport }) {
  const chat = whatsappChatLink(
    support.whatsapp,
    supportLaneText.general.message(support.instructorName, support.subjectTitle),
  );
  const missing = pointsToLive(support.coveragePct, support.liveThresholdPct);
  const noLive =
    support.tier === 'group' && !support.hasLive && !support.liveUrl && !support.group?.liveUrl;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Avatar name={support.instructorName} className="size-12 shrink-0 text-base" />
        <div className="flex min-w-0 flex-col">
          <h3 className="m-0 text-base font-bold text-fg">{support.instructorName}</h3>
          <p className="m-0 text-sm text-fg-muted">
            {myCoursesText.instructorDoubts(support.subjectTitle)}
          </p>
          <p className="m-0 text-sm text-fg-muted">
            {text.reply(support.replyHoursMin, support.replyHoursMax)}
            {support.serviceHours ? <> · {text.hours(support.serviceHours)}</> : null}
          </p>
        </div>
      </div>
      {chat ? (
        <Button asChild variant="tint" className="w-full">
          <a
            href={chat}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={text.whatsappLabel(support.instructorName, support.subjectTitle)}
          >
            <MessageCircle aria-hidden />
            {text.whatsapp}
          </a>
        </Button>
      ) : null}
      {support.tier === 'whatsapp' && support.hasLive ? (
        // Sin sesión en vivo en el curso no se invita a completar para llegar a ella
        <div className="flex flex-col items-start gap-1">
          <p className="m-0 text-sm text-fg">{text.upsell(missing)}</p>
          <Link
            to={coursePath(support.subjectSlug)}
            className="inline-flex min-h-touch items-center text-sm font-semibold text-primary-ink underline underline-offset-4 sm:min-h-9"
          >
            {text.upsellLink}
          </Link>
        </div>
      ) : null}
      {noLive ? (
        <p className="m-0 text-sm text-fg-muted">{supportLaneText.staff.status.noLive}</p>
      ) : null}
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 flex min-w-0 flex-col text-base text-fg">
          <span className="font-semibold break-words">{group.name}</span>
          {group.isMine ? <span className="text-sm text-fg-muted">{text.group.you}</span> : null}
        </p>
        <span className="text-sm text-fg-muted tabular-nums">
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
      {confirming ? null : (
        <button
          type="button"
          className="-my-1 inline-flex min-h-touch items-center self-start rounded-md text-sm font-semibold text-fg-muted underline-offset-4 hover:text-fg hover:underline"
          onClick={() => {
            setConfirming(true);
          }}
        >
          {text.group.leave}
        </button>
      )}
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
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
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
          <Button type="submit" size="sm" variant="secondary" disabled={busy !== null}>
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
            className="flex-1"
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
