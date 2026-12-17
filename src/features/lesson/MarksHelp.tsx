// La ayuda de las marcas en los apuntes de la clase (lámina 11). Ricardo anotó que la leyenda de marcas sola no se
// entendía. Aquí va cerrada, con una pregunta que dice para qué sirve, y al abrirla cada marca trae un ejemplo y lo
// que hace. Los ejemplos no son de medicina a propósito, porque nada médico se escribe sin su fuente
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { cn } from '@/ui/cn';

const text = lessonLaneText.notes.marksHelp;

export function MarksHelp({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const body = useRef<HTMLDivElement | null>(null);
  // En computadora el panel tiene su propio desplazamiento, así que al abrirla se trae a la vista. jsdom no
  // implementa scrollIntoView, por eso se revisa que exista
  useEffect(() => {
    const element = body.current;
    if (open && element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [open]);
  return (
    <div className={cn('lesson-notes__help flex flex-col gap-2', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        className="inline-flex min-h-11 items-center gap-1.5 self-start text-left text-sm font-medium text-primary-ink underline underline-offset-4 lg:min-h-8"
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
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {text.rows.map((row) => (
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
    </div>
  );
}
