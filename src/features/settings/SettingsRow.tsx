// Renglón que se toca completo dentro de una tarjeta de Configuración. Con to es un enlace y con onClick un botón
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';

const row =
  'press -mx-2 flex min-h-touch items-center gap-3 rounded-md px-2 py-2 text-left font-semibold text-fg hover:bg-muted';

export function SettingsRow({
  icon: Icon,
  label,
  ...action
}: {
  icon: LucideIcon;
  label: string;
} & ({ to: string } | { onClick: () => void })) {
  const content = (
    <>
      <Icon aria-hidden className="size-4.5 shrink-0 text-fg-muted" />
      <span className="min-w-0 flex-1">{label}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
    </>
  );
  if ('to' in action) {
    return (
      <Link to={action.to} className={row}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={action.onClick} className={row}>
      {content}
    </button>
  );
}
