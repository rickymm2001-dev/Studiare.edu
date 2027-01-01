// La barra de abajo de los apuntes de la clase, igual por minuto y en el esquema. Tarjeta, Duda y Minuto, el botón verde si el
// curso tiene seguimiento, la ayuda de marcas y atajos y el menú de tres puntos con lo demás. Aquí solo va la forma. Qué hace
// cada cosa lo dice la vista que la pinta
import { Bookmark, Clock, Ellipsis } from 'lucide-react';
import { Fragment, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Bubble, Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { guideHref } from '../outlines/outlineNav';
import { MarksAndShortcuts } from './MarksAndShortcuts';
import { noteRound, noteTool } from './noteBarClasses';

const text = lessonStudyPanelText.composer;
const help = lessonStudyPanelText.help;

export interface NoteMenuAction {
  key: 'indent' | 'outdent' | 'tag' | 'link' | 'undo' | 'redo';
  disabled: boolean;
  run: () => void;
  /** Al cerrarse el menú el foco va a donde se escribe y no a los tres puntos */
  toField: boolean;
}

export function NoteBar({
  rail,
  card,
  doubt,
  onMinute,
  keepFocus = false,
  whatsapp,
  menu,
  onField,
}: {
  rail: boolean;
  /** El botón Tarjeta, con la clase noteTool */
  card: ReactNode;
  doubt: {
    onClick: () => void;
    disabled?: boolean;
    /** El nombre completo para el lector de pantalla, si no basta con Duda */
    name?: string;
    describedBy?: string;
  };
  onMinute: () => void;
  /** Tocar Duda o Minuto no le quita el foco a donde se escribe. Si no, la línea del cursor deja de ser la activa */
  keepFocus?: boolean;
  /** El botón verde, si el curso tiene seguimiento */
  whatsapp: ReactNode;
  /** Los grupos del menú, separados por una raya */
  menu: readonly (readonly NoteMenuAction[])[];
  /** Lleva el foco a donde se escribe */
  onField: () => void;
}) {
  // Si del menú salió algo que escribir, al cerrarse el foco va al campo y no a los tres puntos
  const toField = useRef(false);
  const tool = noteTool(rail);
  const round = noteRound(rail);
  const onMouseDown = keepFocus
    ? (event: { preventDefault: () => void }) => {
        event.preventDefault();
      }
    : undefined;
  return (
    // Con poco ancho los tres botones se quedan solo con su palabra, para caber en un renglón
    <div className="@container">
      <div className="flex flex-wrap items-center gap-1.5 @max-[27rem]:[&>button_svg]:hidden @max-[18.5rem]:gap-1">
        {card}
        <Button
          type="button"
          variant="light"
          size="sm"
          title={text.doubtTitle}
          aria-label={doubt.name}
          aria-describedby={doubt.describedBy}
          aria-keyshortcuts="Alt+Enter"
          disabled={doubt.disabled ?? false}
          className={tool}
          onMouseDown={onMouseDown}
          onClick={doubt.onClick}
        >
          <Bookmark aria-hidden />
          {text.doubt}
        </Button>
        <Button
          type="button"
          variant="light"
          size="sm"
          title={text.minuteTitle}
          aria-keyshortcuts="Control+Shift+Enter"
          className={tool}
          onMouseDown={onMouseDown}
          onClick={onMinute}
        >
          <Clock aria-hidden />
          {text.minute}
        </Button>
        <div className="ml-auto flex items-center gap-1">
          {whatsapp}
          <Bubble
            label={help.open}
            side="top"
            align="end"
            className="max-h-(--radix-popover-content-available-height) overflow-y-auto sm:w-[min(38rem,calc(100vw-1rem))]"
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(round, whatsapp ? '@max-[21.5rem]:hidden' : null)}
                title={help.open}
              >
                <span aria-hidden className="text-base font-bold">
                  ?
                </span>
                <span className="sr-only">{help.open}</span>
              </Button>
            }
          >
            <MarksAndShortcuts />
          </Bubble>
          <Menu
            side="top"
            trigger={
              <Button type="button" variant="ghost" size="sm" className={round} title={text.more}>
                <Ellipsis aria-hidden />
                <span className="sr-only">{text.more}</span>
              </Button>
            }
            onCloseAutoFocus={(event) => {
              if (!toField.current) return;
              toField.current = false;
              event.preventDefault();
              onField();
            }}
          >
            {menu.map((group, index) => (
              <Fragment key={group[0]?.key ?? index}>
                {index > 0 ? <MenuSeparator /> : null}
                {group.map((action) => (
                  <MenuItem
                    key={action.key}
                    disabled={action.disabled}
                    onSelect={() => {
                      toField.current = action.toField;
                      action.run();
                    }}
                  >
                    {text[action.key]}
                  </MenuItem>
                ))}
              </Fragment>
            ))}
            {/* En un teléfono angosto con el botón verde no cabe la burbuja de ayuda, así que la guía también se abre desde aquí */}
            {whatsapp ? (
              <>
                <MenuSeparator />
                <MenuItem asChild>
                  <Link to={guideHref()} target="_blank" rel="noopener">
                    {help.guideItem}
                    <span className="sr-only">, {help.newTab}</span>
                  </Link>
                </MenuItem>
              </>
            ) : null}
          </Menu>
        </div>
      </div>
    </div>
  );
}
