// El isotipo de Studiare junto al nombre de cada curso (lámina 18). Sale recortado del logotipo completo, que mide
// 297 por 64 y trae la marca en su primer cuadrado. Es decoración, el nombre del curso va siempre al lado
import type { CSSProperties } from 'react';
import logoDarkUrl from '@/assets/brand/studiare-logo-dark.png';
import logoUrl from '@/assets/brand/studiare-logo.png';
import { cn } from '@/ui/cn';

const marks = {
  '--course-mark': `url(${logoUrl})`,
  '--course-mark-dark': `url(${logoDarkUrl})`,
} as CSSProperties;

export function CourseCatalogMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      data-course-mark
      style={marks}
      className={cn(
        'inline-block h-[1.0625rem] w-[1.1rem] flex-none bg-(image:--course-mark) bg-[length:auto_100%] bg-left bg-no-repeat dark:bg-(image:--course-mark-dark)',
        className,
      )}
    />
  );
}
