// Las carpetas de los apuntes. Salen de la materia de cada uno, así que no hay nada que crear ni que acomodar. En
// computadora van en una columna y cada una se abre para ir directo a un apunte. En el teléfono son una fila que se
// recorre de lado. Todos los apuntes las quita
import { ChevronDown, Files, Folder, FolderOpen, NotebookPen } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { t } from '@/i18n/es-MX';
import { lessonStudyLaneText } from '@/i18n/lanes/lessonStudy';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';
import { cn } from '@/ui/cn';
import { folderHref, outlineHref } from './outlineNav';
import type { OutlineFolder } from './sheetModel';

const text = outlinesViewText.folders;

const item =
  'press flex min-h-touch min-w-0 flex-1 items-center gap-2 rounded-full border border-transparent px-3 text-base font-semibold whitespace-nowrap max-lg:border-line max-lg:bg-surface lg:rounded-md [&_svg]:size-4 [&_svg]:shrink-0';
const chosen =
  'border-indicator bg-primary-soft text-heading max-lg:border-indicator max-lg:bg-primary-soft';

export function OutlineFolders({
  folders,
  total,
  selected,
  onToday,
  onPick,
  className,
}: {
  folders: readonly OutlineFolder[];
  /** Cuántos apuntes hay en total */
  total: number;
  /** La clave de la carpeta elegida, o null con todas */
  selected: string | null;
  /** Abre el apunte de hoy y lo crea si falta. Sin él, por ejemplo solo para leer, no se ofrece */
  onToday?: () => void;
  /** Avisa que se tocó una carpeta, por ejemplo para soltar la búsqueda */
  onPick?: () => void;
  className?: string;
}) {
  return (
    <nav
      aria-label={text.label}
      className={cn(
        'min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:rounded-lg lg:border lg:border-line lg:bg-surface lg:p-2',
        className,
      )}
    >
      <ul className="m-0 flex list-none gap-2 p-0 max-lg:overflow-x-auto max-lg:overscroll-x-contain max-lg:p-1 lg:flex-col lg:gap-0.5">
        <li className="flex shrink-0">
          <FolderLink
            href={folderHref(null)}
            active={selected === null}
            count={total}
            onPick={onPick}
          >
            <Files aria-hidden />
            <span className="truncate">{text.all}</span>
          </FolderLink>
        </li>
        {onToday ? (
          <li className="flex shrink-0">
            <button
              type="button"
              onClick={onToday}
              className={cn(item, 'text-left hover:bg-muted')}
            >
              <NotebookPen aria-hidden />
              <span className="truncate">{text.today}</span>
            </button>
          </li>
        ) : null}
        {folders.map((folder) => (
          <FolderItem
            key={folder.key}
            folder={folder}
            active={selected === folder.key}
            onPick={onPick}
          />
        ))}
      </ul>
      <p className="px-3 pt-2 pb-1 text-sm text-fg-muted max-lg:hidden">{text.hint}</p>
    </nav>
  );
}

function FolderLink({
  href,
  active,
  count,
  onPick,
  children,
}: {
  href: string;
  active: boolean;
  count: number;
  onPick: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <Link
      to={href}
      onClick={onPick}
      aria-current={active ? 'true' : undefined}
      className={cn(item, active ? chosen : 'text-fg hover:bg-muted')}
    >
      {children}{' '}
      <span className="ml-auto text-sm font-medium text-fg-muted tabular-nums">
        {count.toLocaleString('es-MX')}
      </span>
    </Link>
  );
}

function FolderItem({
  folder,
  active,
  onPick,
}: {
  folder: OutlineFolder;
  active: boolean;
  onPick: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const name = folder.name === '' ? lessonStudyLaneText.outlines.looseTitle : folder.name;
  const Icon = active ? FolderOpen : Folder;
  return (
    <li className="flex shrink-0 flex-col">
      <span className="flex items-center">
        <FolderLink
          href={folderHref(folder.key)}
          active={active}
          count={folder.rows.length}
          onPick={onPick}
        >
          <Icon aria-hidden />
          <span className="max-w-48 truncate">{name}</span>
        </FolderLink>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={open ? text.hide(name) : text.show(name)}
          className="press grid size-touch shrink-0 place-items-center rounded-full text-fg-muted hover:bg-muted hover:text-fg max-lg:hidden"
          onClick={() => {
            setOpen(!open);
          }}
        >
          <ChevronDown
            aria-hidden
            className={cn('size-4 transition-transform', open && 'rotate-180')}
          />
        </button>
      </span>
      <ul id={listId} hidden={!open} className="m-0 list-none p-0 pl-6 max-lg:hidden">
        {open
          ? folder.rows.map(({ outline }) => (
              <li key={outline.id}>
                <Link
                  to={outlineHref(outline.id)}
                  aria-label={t.outlines.open(outline.title)}
                  className="flex min-h-touch items-center rounded-sm px-3 text-sm hover:bg-muted"
                >
                  <span className="truncate">{outline.title}</span>
                </Link>
              </li>
            ))
          : null}
      </ul>
    </li>
  );
}
