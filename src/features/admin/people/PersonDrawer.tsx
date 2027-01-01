// La vista rápida de una persona, en un cajón al lado de la tabla. Dice quién es, deja mandarle su enlace y abre su ficha
// completa. Lo que cambia cosas vive en la ficha
import { UserRound } from 'lucide-react';
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import type { OpeningToolsApi } from '@/data/admin/openingTools';
import type { AppRole } from '@/engines/roles';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Button } from '@/ui/components/button';
import { SideDrawer } from '@/ui/components/side-drawer';
import { showDate } from '../courseAdminDates';
import { PersonPasswordLink } from './PersonPasswordLink';
import type { PasswordLinkSender } from './passwordLink';
import { coursesText, longDay, personName } from './personText';
import { useOpeningLoad } from './useOpeningLoad';

const text = peopleLaneText;
const cols = text.table.columns;
const signInText = openingToolsText.signIn;

export function PersonDrawer({
  person,
  opening,
  callerRole,
  sendPasswordLink,
  onOpenFile,
  onClose,
  onCloseAutoFocus,
}: {
  person: DirectoryRow;
  opening: OpeningToolsApi;
  callerRole: AppRole;
  sendPasswordLink?: PasswordLinkSender;
  onOpenFile: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const name = personName(person);
  const signIn = useOpeningLoad(() => opening.signIn(person.userId), person.userId);
  const info = signIn.state.status === 'ready' ? signIn.state.value : null;

  const facts: readonly (readonly [string, string])[] = [
    [cols.role, text.roleName(person.role)],
    ...(person.promoter ? ([[text.table.promoter, text.table.yes]] as const) : []),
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
      closeLabel={text.drawer.close}
      footer={
        <Button className="w-full" onClick={onOpenFile}>
          {text.drawer.openFile}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <dl className="m-0 flex flex-col divide-y divide-line text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2">
              <dt className="text-fg-muted">{label}</dt>
              <dd className="m-0 text-right font-semibold break-words text-fg">{value}</dd>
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
          hasPassword={info ? info.hasPassword : null}
          {...(sendPasswordLink ? { send: sendPasswordLink } : {})}
        />
      </div>
    </SideDrawer>
  );
}
