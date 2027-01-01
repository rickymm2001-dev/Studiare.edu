// La ficha de una persona, dentro de Personas y en lugar de la tabla. A un lado quién es, su rol y su comisión. Al otro,
// en pestañas, sus accesos, sus compras, su historial y su cuenta. La de un instructor abre en su semblanza y su foto. Un
// administrador también puede dar cursos, así que la suya lleva esa misma ficha de instructor en una pestaña
import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { DirectoryApi, DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { InstructorFileApi } from '@/data/admin/people/instructorFileTypes';
import { openingToolsApi, type OpeningToolsApi } from '@/data/admin/openingTools';
import { orderSearchApi } from '@/data/admin/orders/api';
import type { OrderSearchApi } from '@/data/admin/orders/types';
import type { PeopleApi, PeopleResult, SanctionState } from '@/data/admin/people/peopleApi';
import type { AppRole } from '@/engines/roles';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Tabs, type TabOption } from '@/ui/components/tabs';
import { StudentAccess } from '../StudentAccess';
import { showDate } from '../courseAdminDates';
import { InstructorFilePanel } from './InstructorFilePanel';
import { PersonDelete } from './PersonDelete';
import { PersonDevices } from './PersonDevices';
import { PersonLog } from './PersonLog';
import { PersonPasswordLink } from './PersonPasswordLink';
import { PersonPurchases } from './PersonPurchases';
import { PersonSanction } from './PersonSanction';
import { PersonTeaches } from './PersonTeaches';
import { RoleControls } from './RoleControls';
import type { PasswordLinkSender } from './passwordLink';
import { canBeSanctioned, longDay, personName } from './personText';
import { useOpeningLoad } from './useOpeningLoad';
import { usePeopleLoad } from './usePeopleLoad';

const text = peopleLaneText;
const signInText = openingToolsText.signIn;

type TabId = 'profile' | 'access' | 'teach' | 'purchases' | 'log' | 'account';

// Lo que en la ficha no trae caja propia. Accesos y Compras la ponen solo desde sm, porque en el teléfono sus renglones ya
// son tarjetas
const SURFACE = 'rounded-lg border border-line bg-surface p-4';
const TABLE_SURFACE = 'sm:rounded-lg sm:border sm:border-line sm:bg-surface sm:p-4';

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
  orders = orderSearchApi,
  onChanged,
  onPersonChanged,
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
  /** El buscador de compras de Ventas, para la pestaña Compras */
  orders?: OrderSearchApi;
  /** Cambió algo que la tabla o los conteos muestran */
  onChanged: () => void;
  /** Cambió su rol o su comisión. Trae a la persona como quedó y el aviso */
  onPersonChanged?: (person: DirectoryRow, note: string) => void;
  /** La cuenta se eliminó. Trae el aviso para decirlo arriba de la tabla */
  onDeleted: (note: string) => void;
  onClose: () => void;
}) {
  const name = personName(person);
  const instructor = person.role === 'instructor';
  const staff = person.role === 'admin' || person.role === 'owner';
  const [logKey, setLogKey] = useState(0);
  const [tab, setTab] = useState<TabId>(instructor || (staff && fileFirst) ? 'profile' : 'access');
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

  const file = <InstructorFilePanel api={files} person={person} onChanged={changed} />;
  const tabs: TabOption<TabId>[] = [];
  const add = (id: TabId, label: string, panel: ReactNode) => tabs.push({ id, label, panel });
  if (instructor) add('profile', text.card.tabs.profile, file);
  add(
    'access',
    text.card.tabs.access,
    <div className={TABLE_SURFACE}>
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
    </div>,
  );
  if (instructor || staff) {
    add(
      'teach',
      text.teach.title,
      <div className={SURFACE}>
        <PersonTeaches api={courses} person={person} staff={staff} onChanged={changed} />
      </div>,
    );
  }
  if (staff) add('profile', text.card.staffFile, file);
  add(
    'purchases',
    text.card.tabs.purchases,
    <div className={TABLE_SURFACE}>
      <PersonPurchases api={orders} person={person} />
    </div>,
  );
  add(
    'log',
    text.card.tabs.log,
    <div className={SURFACE}>
      <PersonLog api={api} userId={person.userId} refreshKey={logKey} />
    </div>,
  );
  add(
    'account',
    text.card.tabs.account,
    <div className="flex flex-col gap-5">
      <section
        aria-labelledby="persona-dispositivo"
        className="rounded-lg border border-line bg-surface"
      >
        <h4
          id="persona-dispositivo"
          className="border-b border-line px-3 py-2.5 text-lg font-semibold text-fg"
        >
          {text.device.title}
        </h4>
        <PersonDevices
          api={directory}
          person={person}
          canResetMfa={callerRole === 'owner' && !isSelf}
          onChanged={() => {
            setLogKey((value) => value + 1);
          }}
        />
      </section>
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
    </div>,
  );

  return (
    <section aria-labelledby="persona-titulo" className="flex flex-col gap-3">
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        aria-label={text.card.closeLabel(name)}
        onClick={onClose}
      >
        <ArrowLeft aria-hidden className="size-4" />
        {text.card.close}
      </Button>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-4">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={name} className="size-12 shrink-0" />
            <div className="min-w-0">
              <h3
                id="persona-titulo"
                ref={heading}
                tabIndex={-1}
                className="scroll-mt-24 text-lg font-bold break-words text-fg outline-none"
              >
                {name}
              </h3>
              <p className="text-sm break-all text-fg-muted">
                {person.email ?? text.table.noEmail}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-1 text-sm text-fg-muted">
            <p>
              {text.card.since(longDay(person.createdAt))}
              {isSelf ? `. ${text.card.you}` : ''}
            </p>
            <p>{person.university ?? text.table.noData}</p>
            {signInInfo ? (
              <p>
                {signInInfo.hasPassword ? signInText.hasPassword : signInText.noPassword}{' '}
                {signInInfo.lastSignInAt
                  ? signInText.lastIn(showDate(signInInfo.lastSignInAt))
                  : signInText.neverIn}
              </p>
            ) : null}
            {suspended ? <p className="font-bold text-danger">{text.sanction.badge}</p> : null}
          </div>
          <RoleControls
            api={api}
            person={person}
            callerRole={callerRole}
            isSelf={isSelf}
            onChanged={(updated, note) => {
              changed();
              onPersonChanged?.(updated, note);
            }}
          />
          {/* Reenviar el enlace para crear o cambiar la contraseña. Solo lo ve un administrador */}
          <PersonPasswordLink
            person={person}
            callerRole={callerRole}
            hasPassword={signInInfo ? signInInfo.hasPassword : null}
            {...(sendPasswordLink ? { send: sendPasswordLink } : {})}
          />
        </div>
        <Tabs
          label={text.card.tabs.label(name)}
          tabs={tabs}
          value={tab}
          onChange={setTab}
          keepVisited
        />
      </div>
    </section>
  );
}
