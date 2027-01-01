// El rol de una persona en un chip pastel con su icono, y el de promotor al lado si también lo es
import type { DirectoryRow } from '@/data/admin/people/directoryTypes';
import { peopleLaneText } from '@/i18n/lanes/people';
import { Badge } from '@/ui/components/badge';
import { PROMOTER_LOOK, roleLook } from './roleLook';

const text = peopleLaneText;

export function RoleChips({
  person,
  suspended = false,
}: {
  person: Pick<DirectoryRow, 'role' | 'promoter'>;
  /** La lista es la de suspendidas, así que cada renglón lo dice */
  suspended?: boolean;
}) {
  const { tone, icon: Icon } = roleLook(person.role);
  const Promoter = PROMOTER_LOOK.icon;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge className={`border-transparent ${tone}`}>
        <Icon aria-hidden className="size-3.5" />
        {text.roleName(person.role)}
      </Badge>
      {person.promoter ? (
        <Badge className={`border-transparent ${PROMOTER_LOOK.tone}`}>
          <Promoter aria-hidden className="size-3.5" />
          {text.table.promoter}
        </Badge>
      ) : null}
      {suspended ? <Badge variant="danger">{text.table.suspended}</Badge> : null}
    </span>
  );
}
