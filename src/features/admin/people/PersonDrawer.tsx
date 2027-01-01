// La vista rápida de una persona, en un cajón al lado de la tabla. Dice quién es, deja mandarle su enlace y abre su ficha
// completa. Lo que cambia cosas vive en la ficha
import { UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { OpeningToolsApi } from '@/data/admin/openingTools';
import type { AppRole } from '@/engines/roles';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { SideDrawer } from '@/ui/components/side-drawer';
import { showDate } from '../courseAdminDates';
import { PersonPasswordLink } from './PersonPasswordLink';
import type { PasswordLinkSender } from './passwordLink';
import { RoleChips } from './RoleChips';
import { coursesText, longDay, personName } from './personText';
import { roleLook } from './roleLook';
import { useOpeningLoad } from './useOpeningLoad';

const text = peopleLaneText;
const cols = text.table.columns;
const signInText = openingToolsText.signIn;

export function PersonDrawer({
  person,
  opening,
  callerRole,
  sendPasswordLink,
  onGive,
  onOpenFile,
  onClose,
  onCloseAutoFocus,
}: {
  person: DirectoryRow;
  opening: OpeningToolsApi;
  callerRole: AppRole;
  sendPasswordLink?: PasswordLinkSender;
  /** Darle un acceso sin pasar por la ficha */
  onGive: () => void;
  onOpenFile: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const name = personName(person);
  const signIn = useOpeningLoad(() => opening.signIn(person.userId), person.userId);
  const info = signIn.state.status === 'ready' ? signIn.state.value : null;

  const facts: readonly (readonly [string, ReactNode])[] = [
    [cols.role, <RoleChips key="role" person={person} />],
    [cols.university, person.university ?? text.table.noData],
    [cols.courses, coursesText(person)],
    [cols.since, longDay(person.createdAt)],
  ];

  return (
    <SideDrawer
      open
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      title={name}
      hint={person.email ?? text.table.noEmail}
      icon={UserRound}
      mark={<Avatar name={name} className={`size-10 shrink-0 ${roleLook(person.role).tone}`} />}
      closeLabel={text.drawer.close}
      footer={
        <div className="flex flex-wrap gap-2">
          <Button className="flex-1" onClick={onOpenFile}>
            {text.drawer.openFile}
          </Button>
          <Button variant="secondary" aria-haspopup="dialog" onClick={onGive}>
            {text.drawer.give}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <dl className="m-0 flex flex-col divide-y divide-line text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-4 py-2">
              <dt className="text-fg-muted">{label}</dt>
              <dd className="m-0 font-semibold break-words text-fg">{value}</dd>
            </div>
          ))}
        </dl>
        {info ? (
          <p className="text-sm text-fg-muted">
            {info.hasPassword ? signInText.hasPassword : signInText.noPassword}{' '}
            {info.lastSignInAt
              ? signInText.lastIn(showDate(info.lastSignInAt))
              : signInText.neverIn}
          </p>
        ) : null}
        <PersonPasswordLink
          person={person}
          callerRole={callerRole}
          quiet
          hasPassword={info ? info.hasPassword : null}
          {...(sendPasswordLink ? { send: sendPasswordLink } : {})}
        />
      </div>
    </SideDrawer>
  );
}
