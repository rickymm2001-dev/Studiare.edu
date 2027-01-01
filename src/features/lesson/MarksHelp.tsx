// La ayuda de las marcas en los apuntes de la clase (lámina 11). Ricardo anotó que la leyenda de marcas sola no se
// entendía. Aquí va cerrada, con una pregunta que dice para qué sirve, y al abrirla cada marca trae un ejemplo y lo
// que hace. Los ejemplos son datos de primer semestre que nadie discute, como la nefrona, para que se sientan de la carrera.
// Al final van los atajos de teclado de la clase, donde hay teclado
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { cn } from '@/ui/cn';
import { ShortcutList } from './ShortcutList';

const text = lessonLaneText.notes.marksHelp;

const HEADING = 'm-0 text-xs font-semibold tracking-wide text-fg-muted uppercase';

type Row = (typeof text.rows)[number];

function Rows({ title, rows }: { title: string; rows: readonly Row[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className={HEADING}>{title}</h3>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {rows.map((row) => (
          <li key={row.mark} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-2 text-sm">
            <code className="font-mono font-semibold text-primary-ink">{row.mark}</code>
            <div className="flex min-w-0 flex-col">
              <span className="font-semibold text-fg">{row.what}</span>
              <span className="break-words text-fg">
                <span className="text-fg-muted">{text.example} </span>
                <code className="font-mono">{row.example}</code>
              </span>
              <span className="text-fg-muted">{row.result}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MarksHelp({
  className,
  scrollMargin,
}: {
  className?: string;
  /** En el teléfono, el alto de lo que va fijo arriba. Al abrirla, la pregunta queda justo debajo y no tapada */
  scrollMargin?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  // En computadora el panel tiene su propio desplazamiento, así que al abrirla se trae a la vista. En el teléfono
  // sube la pregunta hasta debajo de lo fijo, porque traer solo el final dejaba el primer renglón tapado. jsdom no
  // implementa scrollIntoView, por eso se revisa que exista
  useEffect(() => {
    const element = scrollMargin === undefined ? body.current : root.current;
    if (open && element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({
        behavior: 'smooth',
        block: scrollMargin === undefined ? 'nearest' : 'start',
      });
    }
  }, [open, scrollMargin]);
  return (
    <div
      ref={root}
      className={cn('lesson-notes__help flex flex-col gap-2', className)}
      {...(scrollMargin !== undefined ? { style: { scrollMarginTop: scrollMargin } } : {})}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        className="inline-flex min-h-11 items-center gap-1.5 self-start text-left text-sm font-medium text-primary-ink underline underline-offset-4 lg:min-h-8 pointer-coarse:min-h-touch"
        onClick={() => {
          setOpen(!open);
        }}
      >
        {text.toggle}
        <ChevronDown
          aria-hidden
          className={cn('size-4 shrink-0 transition-transform', open ? 'rotate-180' : null)}
        />
      </button>
      <div id={id} ref={body} hidden={!open} className="flex flex-col gap-2">
        <p className="m-0 text-sm text-fg-muted">{text.intro}</p>
        <Rows title={text.cardsTitle} rows={text.rows.slice(0, text.cardRows)} />
        <Rows title={text.notesTitle} rows={text.rows.slice(text.cardRows)} />
        <ShortcutList className="gap-1.5">
          <h3 className={HEADING}>{lessonStudyPanelText.help.shortcutsTitle}</h3>
        </ShortcutList>
      </div>
    </div>
  );
}
