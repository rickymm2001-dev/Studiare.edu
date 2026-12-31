// Hojas o lista, como el alumno lo dejó la última vez en este dispositivo
export type SheetView = 'sheets' | 'list';

export const SHEET_VIEW_KEY = 'studiare.apuntes.vista.v1';

export function readSheetView(): SheetView {
  try {
    return localStorage.getItem(SHEET_VIEW_KEY) === 'list' ? 'list' : 'sheets';
  } catch {
    return 'sheets';
  }
}

export function writeSheetView(view: SheetView): void {
  try {
    localStorage.setItem(SHEET_VIEW_KEY, view);
  } catch {
    // Sin almacenamiento la elección dura lo que dure la pantalla
  }
}
