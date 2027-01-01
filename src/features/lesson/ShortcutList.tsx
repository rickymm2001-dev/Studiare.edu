// Los atajos de teclado de la clase, cada uno con sus teclas. Solo se enseñan donde hay ratón o teclado de verdad. En un
// teléfono no sirven de nada
import type { ReactNode } from 'react';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { cn } from '@/ui/cn';
import { Kbd } from '@/ui/components/key-hint';

const help = lessonStudyPanelText.help;

export function ShortcutList({
  className,
  children,
}: {
  className?: string;
  /** El título, con la forma de los demás de donde va */
  children: ReactNode;
}) {
  return (
    <section
      className={cn('hidden flex-col [@media(hover:hover)_and_(pointer:fine)]:flex', className)}
    >
      {children}
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1.5 text-sm">
        {help.shortcuts.map((row) => (
          <div key={row.what} className="contents">
            <dt className="text-fg">{row.what}</dt>
            <dd className="flex justify-end gap-1">
              {row.keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
