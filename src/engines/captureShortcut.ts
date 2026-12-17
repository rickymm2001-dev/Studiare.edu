// Atajos de captura de pantalla (17 de diciembre de 2026, pedido de Ricardo). Función pura. Recibe lo que trae un
// evento de teclado (la tecla y los modificadores que van apretados) y dice qué significa para el escudo del
// reproductor (useCaptureShield).
// Entradas. La tecla (event.key), su posición (event.code, opcional) y los cuatro modificadores. Opción apple para
// Mac, iPhone y iPad
// Salida, una de cinco
// - 'key'      Impr Pant (PrintScreen). Una tecla suelta que ya es la captura
// - 'chord'    un atajo completo que sigue apretado. Ctrl+Shift+S (captura web de Edge y de Firefox), Meta+G (barra
//              de juegos de Windows) o los modificadores de captura con una tecla de captura
// - 'pending'  solo los modificadores de captura apretados, sin tercera tecla todavía. Meta con Shift (Cmd+Shift+3,
//              4 y 5 en Mac, Win+Shift+S y Win+Shift+R en Windows) o, fuera de Apple, Meta con Alt (Win+Alt+R y
//              Win+Alt+Impr Pant). Queda en duda, porque cuando es una captura el sistema se queda con la tercera
//              tecla y la página nunca la ve
// - 'cancel'   los modificadores de captura con una tercera tecla que no es de captura (Z, T, una flecha). Si la
//              página la ve, el sistema no se la quedó, así que no era una captura. Es rehacer, seleccionar texto,
//              reabrir una pestaña
// - null       nada que ver. Meta, Ctrl, Shift o Alt solos, Cmd+C, Cmd+Tab, Ctrl+S, Alt+Tab
//
// Teclas de captura con los modificadores apretados. 3, 4, 5 y 6 (por tecla o por posición, porque con Shift la
// tecla llega como # o $), S, R e Impr Pant. Fuera de Apple también G
// En Mac no cuentan Meta con Alt ni Meta con G. Ahí no capturan nada y son atajos de todos los días (Cmd+G busca el
// siguiente, Cmd+Option+flechas cambia de pestaña)
//
// Límites. Es una lista de atajos conocidos, no una detección de captura. No ve las herramientas que se abren con el
// mouse, las extensiones, los programas de grabación, los atajos que el alumno cambió ni las capturas de un
// teléfono o una tableta con sus botones

/** Lo que se lee de un evento de teclado. Un KeyboardEvent del navegador cumple esta forma */
export interface KeyStroke {
  key: string;
  /** La posición física de la tecla, por ejemplo Digit3. Sin ella solo se mira key */
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export type CaptureSignal = 'key' | 'chord' | 'pending' | 'cancel';

export interface CaptureShortcutOptions {
  /** Mac, iPhone o iPad. Ahí Meta con Alt y Meta con G no son atajos de captura */
  apple?: boolean;
}

// La cadena vacía es un evento sin tecla, por ejemplo un clic del que solo se leen los modificadores
const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Meta', 'Shift', 'Alt', 'Control', 'OS', '']);
const CAPTURE_KEYS: ReadonlySet<string> = new Set(['3', '4', '5', '6', 's', 'r', 'printscreen']);
const CAPTURE_CODES: ReadonlySet<string> = new Set(['Digit3', 'Digit4', 'Digit5', 'Digit6']);

/** Qué significa un evento de teclado para el escudo de captura. null si no tiene que ver */
export function captureShortcut(
  stroke: KeyStroke,
  options: CaptureShortcutOptions = {},
): CaptureSignal | null {
  const lower = stroke.key.toLowerCase();
  const windowsBar = !options.apple;
  // Cuenta el modificador y no la tecla. Al soltar Meta el evento trae la tecla Meta pero metaKey ya va apagado
  const meta = stroke.metaKey;
  if (meta && (stroke.shiftKey || (windowsBar && stroke.altKey))) {
    if (MODIFIER_KEYS.has(stroke.key)) return 'pending';
    if (CAPTURE_KEYS.has(lower) || CAPTURE_CODES.has(stroke.code ?? '')) return 'chord';
    if (windowsBar && lower === 'g') return 'chord';
    return 'cancel';
  }
  if (windowsBar && meta && lower === 'g') return 'chord';
  if (stroke.ctrlKey && stroke.shiftKey && !stroke.altKey && lower === 's') return 'chord';
  if (stroke.key === 'PrintScreen') return 'key';
  return null;
}
