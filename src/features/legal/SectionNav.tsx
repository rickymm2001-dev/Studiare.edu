// El índice de un texto legal en computadora. Se queda a un lado y marca la sección que se está leyendo. En el teléfono las
// secciones van plegadas y hacen de índice, y ahí solo sale el botón para volver arriba
import { ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { legalLaneText } from '@/i18n/lanes/legal';
import { legalText } from '@/i18n/legal';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';

/** Hasta dónde baja el título de una sección para contar como la que se lee, debajo de la barra fija */
const READING_LINE = 140;

interface SectionLink {
  id: string;
  title: string;
}

/** Avisa a lo más una vez por cuadro mientras se recorre la página */
function onScrollFrame(read: () => void): () => void {
  let frame = 0;
  const schedule = () => {
    if (frame !== 0) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      read();
    });
  };
  schedule();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
  };
}

export function SectionNav({ sections }: { sections: readonly SectionLink[] }) {
  const [current, setCurrent] = useState(sections[0]?.id);
  // La que se eligió en el índice. Al final de la página varias caben juntas y ninguna llega arriba, y se marca esa
  const picked = useRef<string | null>(null);

  useEffect(
    () =>
      onScrollFrame(() => {
        const topOf = (id: string) => document.getElementById(id)?.getBoundingClientRect().top;
        const page = document.documentElement;
        const atEnd =
          window.scrollY > 0 && window.scrollY + window.innerHeight >= page.scrollHeight - 2;
        if (atEnd) {
          const top = picked.current === null ? undefined : topOf(picked.current);
          const inView = top !== undefined && top >= 0 && top < window.innerHeight;
          setCurrent(inView && picked.current ? picked.current : sections.at(-1)?.id);
          return;
        }
        const read = sections.filter((section) => (topOf(section.id) ?? Infinity) <= READING_LINE);
        setCurrent((read.at(-1) ?? sections[0])?.id);
      }),
    [sections],
  );

  return (
    <nav
      aria-label={legalText.links.contents}
      className="sticky top-20 max-h-[calc(100dvh-6rem)] self-start overflow-y-auto print:hidden"
    >
      <p aria-hidden className="mt-0 mb-2 px-3 text-sm font-semibold text-fg-muted">
        {legalText.links.contents}
      </p>
      <ul className="m-0 flex list-none flex-col gap-px p-0">
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              aria-current={section.id === current ? 'location' : undefined}
              onClick={() => {
                picked.current = section.id;
              }}
              className={cn(
                'block rounded-[0.625rem] px-3 py-2 text-base -outline-offset-2 transition-colors',
                section.id === current
                  ? 'bg-primary-soft font-semibold text-heading'
                  : 'text-fg-muted hover:bg-muted hover:text-fg',
              )}
            >
              {section.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Aparece después de recorrer una pantalla. No ocupa lugar y queda arriba del dock */
export function BackToTop() {
  const [shown, setShown] = useState(false);
  useEffect(
    () =>
      onScrollFrame(() => {
        setShown(window.scrollY > window.innerHeight);
      }),
    [],
  );
  if (!shown) return null;
  return (
    <div className="pointer-events-none sticky bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+0.75rem)] z-10 flex h-0 items-end justify-end print:hidden">
      <Button
        variant="light"
        size="icon"
        aria-label={legalLaneText.backToTop}
        className="pointer-events-auto shadow-raised"
        onClick={() => {
          window.scrollTo({ top: 0 });
          document.getElementById('contenido')?.focus({ preventScroll: true });
        }}
      >
        <ArrowUp aria-hidden />
      </Button>
    </div>
  );
}
