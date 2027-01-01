// Dónde está cada nota en la página, para traerla a la vista o dejarle el foco. Las notas se pintan y se quitan seguido,
// así que se buscan por su id en lugar de guardar una referencia por cada una

/** La nota con ese id dentro de la lista */
export const noteElement = (list: ParentNode | null, id: string | undefined): HTMLElement | null =>
  [...(list?.querySelectorAll<HTMLElement>('[data-note]') ?? [])].find(
    (note) => note.dataset.note === id,
  ) ?? null;

/** Le deja el foco a los tres puntos de la nota. Devuelve si pudo */
export function focusNoteMenu(list: ParentNode | null, id: string | undefined): boolean {
  const button = noteElement(list, id)?.querySelector<HTMLElement>('[data-note-menu]');
  button?.focus();
  return button !== null && button !== undefined;
}

/** Pone el cursor en el campo de la nota que se edita, si ya está en la página */
export function focusNoteEdit(list: ParentNode | null, cursor: number): void {
  const field = list?.querySelector<HTMLTextAreaElement>('[data-note-edit]');
  field?.focus();
  field?.setSelectionRange(cursor, cursor);
}
