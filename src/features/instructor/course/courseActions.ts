// Lo que se puede hacer con un curso, con una de sus unidades o con una de sus clases. Lo sabe hacer la página del curso
// (SubjectEditorScreen), que lleva el aviso y vuelve a leer, y lo usan las partes de adentro
import type { InstructorResult, TreeLesson } from '@/data/instructor/instructorApi';

export type Kind = 'subject' | 'block' | 'lesson';

/** Organizar cambia los renglones mientras dura. Sin modo cada renglón lleva su menú */
export type Mode = '' | 'order' | 'move';

export interface MoveOutcome {
  moved: number;
  said: string;
  good: boolean;
}

/** Corre algo, avisa y vuelve a leer el curso si salió bien. Lo que no salió también lo dice el aviso. true si quedó */
export type Act = <T>(
  run: () => Promise<InstructorResult<T>>,
  okText: string | ((value: T) => string),
) => Promise<boolean>;

/** Lo mismo, pero devuelve por qué no se pudo, o null si quedó. Es para un diálogo, que tapa el aviso y lo dice adentro */
export type Attempt = <T>(
  run: () => Promise<InstructorResult<T>>,
  okText: string | ((value: T) => string),
) => Promise<string | null>;

/**
 * Pasa varias clases a otra unidad. Devuelve cuántas pasaron, qué decir y si salió todo bien. onProgress dice cuántas ya se
 * intentaron
 */
export type MoveLessons = (
  lessons: readonly { id: string; title: string }[],
  unitId: string,
  onProgress?: (done: number) => void,
) => Promise<MoveOutcome>;

export interface CourseActions {
  /** Algo se está guardando. Mientras tanto no empieza otra cosa */
  busy: boolean;
  /** Lo que publica un instructor y nunca se ha aprobado espera al administrador */
  needsApproval: boolean;
  act: Act;
  attempt: Attempt;
  setStatus: (kind: Kind, id: string, status: 'published' | 'hidden') => Promise<boolean>;
  withdraw: (kind: Kind, id: string) => void;
  /** Devuelve por qué no se pudo, o null si se borró */
  remove: (kind: Kind, id: string) => Promise<string | null>;
  /** Devuelve por qué no se pudo, o null si pasó a la otra unidad */
  moveLesson: (lessonId: string, unitId: string) => Promise<string | null>;
  moveLessons: MoveLessons;
  reload: () => void;
}

/** El instructor cambia de unidad lo que nunca se ha publicado. Lo demás lo mueve el administrador, y la base lo revisa */
export const freeToMove = (lesson: Pick<TreeLesson, 'status'>, needsApproval: boolean): boolean =>
  !needsApproval || lesson.status === 'draft' || lesson.status === 'pending';

/** El renglón de una clase, para llevarle el foco */
export const lessonButton = (lessonId: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-lesson="${CSS.escape(lessonId)}"] a[href]`);

/** El nombre de la pantalla, arriba. Recibe el foco cuando ya no queda a dónde regresarlo */
export const screenName = (): HTMLElement | null => document.querySelector<HTMLElement>('h1');

/** Se usa con el dedo. Ahí llevar el foco a un campo puede sacar el teclado encima de lo que se acaba de decir */
export const touchScreen = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

/** Lo que conserva el foco cuando se va lo que lo tenía. Con el contenido escondido, el título de la pantalla */
export function focusOf(kind: Kind, id: string): HTMLElement | null {
  const found =
    kind === 'lesson'
      ? lessonButton(id)
      : document.getElementById(kind === 'block' ? `unidad-${id}` : 'curso-contenido');
  return found && !found.closest('[hidden]') ? found : screenName();
}

/** El foco se quedó en nada, porque lo que lo tenía se fue o se apagó. Un botón apagado ya no recibe el teclado */
export function focusLost(): boolean {
  const now = document.activeElement;
  return !now || now === document.body || !now.isConnected || now.matches(':disabled');
}

/** Todavía se le puede dar el foco */
const canFocus = (element: Element | null): element is HTMLElement =>
  element instanceof HTMLElement &&
  element !== document.body &&
  element.isConnected &&
  !element.matches(':disabled') &&
  !element.closest('[hidden]');

/**
 * Después de guardar, el foco se queda donde estaba. Si se perdió regresa a before, y si eso ya no se puede tocar, a otherwise.
 * No mueve la página, porque el aviso va pegado arriba y se ve desde cualquier parte
 */
export function keepFocus(before: Element | null, otherwise?: () => HTMLElement | null): void {
  afterDialog(() => {
    if (!focusLost()) return;
    (canFocus(before) ? before : otherwise?.())?.focus({ preventScroll: true });
  });
}

/**
 * Corre algo cuando ya no queda ningún diálogo en la página. Al cerrarse, un diálogo regresa el foco a donde estaba, y lo
 * que se ponga antes se pierde
 */
export function afterDialog(run: () => void): void {
  // Una pregunta que se queda abierta en otra parte de la página no lo detiene para siempre
  let tries = 40;
  const wait = () => {
    tries -= 1;
    if (tries > 0 && document.querySelector('[role="dialog"], [role="alertdialog"]')) {
      window.setTimeout(wait, 16);
    } else window.setTimeout(run, 0);
  };
  window.setTimeout(wait, 0);
}
