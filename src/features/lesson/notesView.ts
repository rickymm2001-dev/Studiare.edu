// Cómo se ven los apuntes de la clase, por minuto del video o como esquema. Se recuerda en este navegador lo último que
// eligió el alumno. Mientras no elija, un apunte que ya tenía texto y ningún minuto abre como siempre, en esquema, porque
// por minuto todo saldría sin minuto. Los demás abren por minuto
import { hasWrittenText } from '@/engines/outlineMerge';
import type { Outline } from '@/data/schemas/outlines';

export type NotesView = 'timeline' | 'outline';

export const NOTES_VIEW_KEY = 'studiare.clase-apuntes-vista.v1';

function savedView(): NotesView | null {
  try {
    const raw = localStorage.getItem(NOTES_VIEW_KEY);
    return raw === 'timeline' || raw === 'outline' ? raw : null;
  } catch {
    return null;
  }
}

export function firstNotesView(outline: Pick<Outline, 'nodes' | 'moments'>): NotesView {
  const saved = savedView();
  if (saved) return saved;
  const hasMoments = Object.keys(outline.moments ?? {}).length > 0;
  return hasWrittenText(outline.nodes) && !hasMoments ? 'outline' : 'timeline';
}

export function rememberNotesView(view: NotesView): void {
  try {
    localStorage.setItem(NOTES_VIEW_KEY, view);
  } catch {
    // Sin lugar donde guardarlo se vuelve a elegir la próxima vez
  }
}
