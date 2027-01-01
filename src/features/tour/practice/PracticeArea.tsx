// El recuadro de una práctica del recorrido. Dice que nada se guarda y anuncia lo que pasó
import type { ReactNode } from 'react';
import { tourTexts } from '@/i18n/tour';

export function PracticeArea({ status, children }: { status: string; children: ReactNode }) {
  const label = tourTexts.chapters.practice.label;
  return (
    <section aria-label={label} className="flex flex-col gap-2 rounded-md bg-primary-soft p-3">
      <p className="text-sm font-semibold text-fg-muted">{label}</p>
      {children}
      <p role="status" className="text-sm font-medium text-fg empty:sr-only">
        {status}
      </p>
    </section>
  );
}
