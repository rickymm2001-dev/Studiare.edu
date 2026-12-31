// La cabecera de color de un curso en la tienda. Un tinte plano con el tono de la materia, su icono de adorno, tenue, a la
// derecha y, a la izquierda, lo que le pasen. La usan la ficha de un curso y el registro de un curso próximo
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { subjectLook } from './subjectLook';

export function SubjectBand({ slug, children }: { slug: string; children: ReactNode }) {
  const { tone, icon: Icon } = subjectLook(slug);
  return (
    <div
      className={cn(
        'flex min-w-0 items-center justify-between gap-6 px-5 py-5',
        SUBJECT_TONE_CLASSES[tone].tile,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
      <Icon aria-hidden strokeWidth={1.25} className="size-16 shrink-0 opacity-40 max-sm:hidden" />
    </div>
  );
}
