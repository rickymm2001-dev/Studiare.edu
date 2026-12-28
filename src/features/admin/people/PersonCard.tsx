// La ficha de una persona en Personas, debajo de la tabla. La de un alumno lleva sus cursos abiertos, sus dispositivos y su
// historial (lámina 4). La de un instructor empieza con su semblanza y su foto, y lo demás queda cerrado abajo (lámina 5).
// Un administrador también puede dar cursos, así que la suya lleva esa misma ficha de instructor en un apartado cerrado
import { useEffect, useRef, useState } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { DirectoryApi, DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { InstructorFileApi } from '@/data/admin/people/instructorFileTypes';
import { openingToolsApi, type OpeningToolsApi } from '@/data/admin/openingTools';
import type { PeopleApi, PeopleResult, SanctionState } from '@/data/admin/people/peopleApi';
import type { AppRole } from '@/engines/roles';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { StudentAccess } from '../StudentAccess';
import { showDate } from '../courseAdminDates';
import { InstructorFilePanel } from './InstructorFilePanel';
import { PersonDelete } from './PersonDelete';
import { PersonDevices } from './PersonDevices';
import { PersonLog } from './PersonLog';
import { PersonPasswordLink } from './PersonPasswordLink';
import { PersonSanction } from './PersonSanction';
import { PersonTeaches } from './PersonTeaches';
import type { PasswordLinkSender } from './passwordLink';
import { canBeSanctioned, longDay, personName } from './personText';
import { useOpeningLoad } from './useOpeningLoad';
import { usePeopleLoad } from './usePeopleLoad';

const text = peopleLaneText;
const signInText = openingToolsText.signIn;

/** Lo que se muestra de una cuenta que no se sanciona, la propia o la de alguien del equipo, sin preguntarle al servidor */
const NO_SANCTION: PeopleResult<SanctionState> = {
  ok: true,
  value: { suspension: null, blocker: null, times: 0, purchaseRevokeEnabled: false },
};

export function PersonCard({
  api,
  directory,
  files,
  courses,
  opening = openingToolsApi,
  person,
  callerRole,
  isSelf,
  fileFirst = false,
  sendPasswordLink,
  onChanged,
  onDeleted,
  onClose,
}: {
  api: PeopleApi;
  directory: DirectoryApi;
  files: InstructorFileApi;
  courses: CourseAdminApi;
  /** Si ya creó su contraseña y cuándo entró. Sin la función en el servidor, la ficha no lo dice */
  opening?: OpeningToolsApi;
  person: DirectoryRow;
  callerRole: AppRole;
  isSelf: boolean;
  /** Se llegó con Crear perfil, así que la ficha de instructor de un administrador empieza abierta */
  fileFirst?: boolean;
  /** Se pasa en pruebas. Por omisión el botón manda el correo de Olvidé mi contraseña */
  sendPasswordLink?: PasswordLinkSender;
  /** Cambió algo que la tabla o los conteos muestran */
  onChanged: () => void;
  /** La cuenta se eliminó. Trae el aviso para decirlo arriba de la tabla */
  onDeleted: (note: string) => void;
  onClose: () => void;
}) {
  const name = personName(person);
  const instructor = person.role === 'instructor';
  const staff = person.role === 'admin' || person.role === 'owner';
  const [logKey, setLogKey] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const sanctionable = canBeSanctioned(person, isSelf);
  const sanction = usePeopleLoad(
    () => (sanctionable ? api.sanctionState(person.userId) : Promise.resolve(NO_SANCTION)),
    `${person.userId} ${String(sanctionable)}`,
  );
  const sanctionState = sanction.state.status === 'ready' ? sanction.state.value : null;
  const signIn = useOpeningLoad(() => opening.signIn(person.userId), person.userId);
  const signInInfo = signIn.state.status === 'ready' ? signIn.state.value : null;
  const suspended = sanctionable && sanctionState !== null && sanctionState.suspension !== null;

  // El foco pasa a la ficha al abrirla, y con él la pantalla
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const changed = () => {
    setLogKey((value) => value + 1);
    onChanged();
  };

  const devices = (
    <PersonDevices
      api={directory}
      person={person}
      canResetMfa={callerRole === 'owner' && !isSelf}
      onChanged={() => {
        setLogKey((value) => value + 1);
      }}
    />
  );
  const bigTitle = (title: string) => <span className="text-xl">{title}</span>;

  return (
    <section aria-labelledby="persona-titulo" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {instructor ? null : <Avatar name={name} className="size-12 shrink-0" />}
          <div className="min-w-0">
            <h3
              id="persona-titulo"
              ref={heading}
              tabIndex={-1}
              className="scroll-mt-24 text-xl font-bold break-words text-fg outline-none"
            >
              {name}
            </h3>
            <p className="text-sm break-all text-fg-muted">{person.email ?? text.table.noEmail}</p>
            <p className="text-sm text-fg-muted">
              {text.card.since(longDay(person.createdAt))}
              {isSelf ? `. ${text.card.you}` : ''}
            </p>
            {signInInfo ? (
              <p className="text-sm text-fg-muted">
                {signInInfo.hasPassword ? signInText.hasPassword : signInText.noPassword}{' '}
                {signInInfo.lastSignInAt
                  ? signInText.lastIn(showDate(signInInfo.lastSignInAt))
                  : signInText.neverIn}
              </p>
            ) : null}
            {suspended ? (
              <p className="text-sm font-bold text-danger">{text.sanction.badge}</p>
            ) : null}
          </div>
        </div>
        <Button variant="secondary" aria-label={text.card.closeLabel(name)} onClick={onClose}>
          {text.card.close}
        </Button>
      </div>

      {/* Reenviar el enlace para crear o cambiar la contraseña. Solo lo ve un administrador */}
      <PersonPasswordLink
        person={person}
        callerRole={callerRole}
        hasPassword={signInInfo ? signInInfo.hasPassword : null}
        {...(sendPasswordLink ? { send: sendPasswordLink } : {})}
      />

      {instructor ? <InstructorFilePanel api={files} person={person} onChanged={changed} /> : null}
      {staff ? (
        <Disclosure
          lazy
          defaultOpen={fileFirst}
          title={bigTitle(text.card.staffFile)}
          summary={text.card.staffFileHint}
        >
          <InstructorFilePanel api={files} person={person} onChanged={changed} />
        </Disclosure>
      ) : null}

      {instructor || staff ? (
        <Disclosure lazy title={bigTitle(text.teach.title)} summary={text.teach.hint}>
          <PersonTeaches api={courses} person={person} staff={staff} onChanged={changed} />
        </Disclosure>
      ) : null}

      <Disclosure
        lazy
        defaultOpen={!instructor}
        title={bigTitle(text.card.access)}
        summary={text.card.accessHint}
      >
        <StudentAccess
          api={courses}
          student={{ userId: person.userId, alias: name }}
          onChanged={changed}
          {...(sanctionable && sanctionState?.purchaseRevokeEnabled
            ? {
                sanctionRevoke: (grantId: string, reason: string) =>
                  api.revokePurchasedAccess(grantId, reason),
              }
            : {})}
        />
      </Disclosure>

      {instructor ? (
        <>
          <Disclosure lazy title={bigTitle(text.device.title)} bodyClassName="p-0">
            {devices}
          </Disclosure>
          <Disclosure lazy title={bigTitle(text.log.title)}>
            <PersonLog api={api} userId={person.userId} refreshKey={logKey} />
          </Disclosure>
        </>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <section
            aria-labelledby="persona-dispositivo"
            className="rounded-lg border border-line bg-surface"
          >
            <h4
              id="persona-dispositivo"
              className="border-b border-line px-3 py-2.5 text-xl font-semibold text-fg"
            >
              {text.device.title}
            </h4>
            {devices}
          </section>
          <Disclosure defaultOpen title={bigTitle(text.log.title)}>
            <PersonLog api={api} userId={person.userId} refreshKey={logKey} />
          </Disclosure>
        </div>
      )}

      <PersonSanction
        api={api}
        person={person}
        isSelf={isSelf}
        load={sanction.state}
        onRetry={sanction.reload}
        onChanged={() => {
          sanction.refresh();
          changed();
        }}
      />

      <PersonDelete
        api={api}
        person={person}
        callerRole={callerRole}
        isSelf={isSelf}
        onDeleted={onDeleted}
      />
    </section>
  );
}
