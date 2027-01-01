// Lo que una recarga sola interrumpiría. Lo usa la actualización sola (autoUpdate.ts) en esta pestaña, y para contestarle
// a otra que pregunta si aquí hay algo a medias. Se baja con ella, nunca en el JavaScript inicial.
import { isPregradoBuild } from '@/config/audience';
import { hasUnfinishedText } from './pageUse';

/**
 * Las pantallas que nunca se recargan solas mientras están abiertas, con todo lo que cuelga de ellas. Aunque parezca que
 * no pasa nada, ahí puede ir un video que corre en un marco ajeno, una respuesta sin mandar o un código que la persona fue
 * a buscar a su correo. Una prueba cuida que coincidan con las rutas de la app
 */
export const UNINTERRUPTED_PATHS: readonly string[] = [
  // La clase en video
  '/clase',
  '/video-demostracion',
  // La sesión de repaso, la tarjeta que se escribe y las tarjetas que se hacen desde un archivo
  '/repasar/sesion',
  '/repasar/tarjeta',
  '/tarjetas-de-archivos',
  // Cuestionarios, exámenes y simuladores
  '/cuestionario',
  '/simulador',
  '/simular',
  '/tutor',
  // El pago, desde el carrito hasta el resultado
  '/carrito',
  '/compra',
  '/compra-demostracion',
  '/suscripcion',
  // Entrar, crear la cuenta y elegir contraseña
  '/acceso',
  '/bienvenida',
  // Los editores del instructor, donde se suben videos y archivos
  '/instructor/materias',
  // En el ENARM la sesión de repaso va dentro de Repasar
  ...(isPregradoBuild() ? [] : ['/repasar']),
];

const under = (path: string, root: string) => path === root || path.startsWith(`${root}/`);

/** La ruta de la app, sin la carpeta donde está publicada */
function appPath(pathname: string, base: string): string {
  return pathname.startsWith(base) ? pathname.slice(base.length - 1) : pathname;
}

export function isUninterruptedPath(
  pathname: string,
  base: string = import.meta.env.BASE_URL,
): boolean {
  const path = appPath(pathname, base);
  return UNINTERRUPTED_PATHS.some((root) => under(path, root));
}

/** De vuelta del pago, mientras se confirma la compra. Ahí no se recarga ni al abrir */
export function isPaymentReturn(
  pathname: string = window.location.pathname,
  base: string = import.meta.env.BASE_URL,
): boolean {
  return under(appPath(pathname, base), '/compra');
}

/**
 * true si alguna pantalla pidió que el navegador pregunte antes de salir. Lo piden los formularios con cambios sin guardar
 * y las subidas de videos y archivos (useLeaveGuard.ts, videoUploads.ts y fileUploads.ts). Se les pregunta con el mismo
 * evento que usan, que disparado desde aquí no abre ninguna ventana
 */
function asksBeforeLeaving(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

/** Un video o un audio corriendo, o un reproductor ajeno, del que desde aquí no se sabe si corre */
function isPlaying(): boolean {
  return (
    document.querySelector('iframe[allow*="autoplay"]') !== null ||
    [...document.querySelectorAll<HTMLMediaElement>('video, audio')].some((media) => !media.paused)
  );
}

const hasOpenDialog = () =>
  document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') !== null;

/** Lo que guarda el Pomodoro (src/features/pomodoro/timer.ts). Se lee aquí para no partir su archivo en dos */
const POMODORO_KEY = 'enarm.pomodoro.v1';

/** Un Pomodoro corriendo. Después de una recarga sola el navegador ya no deja que suene al terminar */
function isPomodoroRunning(): boolean {
  try {
    const timer = JSON.parse(localStorage.getItem(POMODORO_KEY) ?? '{}') as {
      status?: unknown;
      endsAt?: unknown;
    };
    return (
      timer.status === 'running' && typeof timer.endsAt === 'number' && timer.endsAt > Date.now()
    );
  } catch {
    return false;
  }
}

/** true si recargar esta pestaña ahora le quitaría algo a la persona */
export function hasWorkInProgress(): boolean {
  return (
    isUninterruptedPath(window.location.pathname) ||
    asksBeforeLeaving() ||
    hasUnfinishedText() ||
    isPlaying() ||
    hasOpenDialog() ||
    isPomodoroRunning()
  );
}
