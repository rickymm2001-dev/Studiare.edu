// Atajos de captura de pantalla (17 de diciembre de 2026, pedido de Ricardo). Función pura. Recibe lo que trae un
// evento de teclado (la tecla y los modificadores que van apretados) y dice si es un atajo de captura o de
// grabación del sistema o del navegador. El reproductor la usa para tapar el video (useCaptureShield).
// Entradas. La tecla (event.key) y los cuatro modificadores. Opción apple para Mac, iPhone y iPad
// Salida. 'chord' si el atajo son teclas que se mantienen apretadas, 'key' si es una tecla suelta, null si no cuenta
//
// Qué cuenta
// - Impr Pant (PrintScreen), sola o con lo que sea. Es una tecla suelta
// - Meta con Shift. Cubre Cmd+Shift+3, 4 y 5 en Mac y Win+Shift+S y Win+Shift+R en Windows. Cuenta con las dos
//   teclas, sin esperar la tercera, porque el sistema se queda con la tercera y la página nunca la ve
// - Meta con Alt (Win+Alt+R y Win+Alt+Impr Pant, la barra de juegos de Windows) y Meta con G (abre esa barra). Solo
//   fuera de Apple. En Mac no hay capturas con esas teclas y sí atajos de todos los días (Cmd+G busca el siguiente,
//   Cmd+Option+flechas cambia de pestaña)
// - Ctrl+Shift+S, la captura web de Edge y de Firefox
// Qué no cuenta. Meta, Ctrl, Shift o Alt solos, ni Cmd+C, Cmd+Tab, Ctrl+S o Alt+Tab
//
// Límites. Es una lista de atajos conocidos, no una detección de captura. No ve las herramientas que se abren con el
// mouse, las extensiones, los programas de grabación, los atajos que el alumno cambió ni las capturas de un
// teléfono o una tableta con sus botones. Y da falsos positivos con los atajos que comparten esas teclas, por
// ejemplo Cmd+Shift+Z o Cmd+Shift+flecha al escribir en Mac

/** Lo que se lee de un evento de teclado. Un KeyboardEvent del navegador cumple esta forma */
export interface KeyStroke {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** chord, teclas que siguen apretadas. key, una tecla suelta */
export type CaptureSignal = 'chord' | 'key';

export interface CaptureShortcutOptions {
  /** Mac, iPhone o iPad. Ahí Meta con Alt y Meta con G no son atajos de captura */
  apple?: boolean;
}

/** Si el evento de teclado es un atajo de captura, y de qué tipo. null si no lo es */
export function captureShortcut(
  stroke: KeyStroke,
  options: CaptureShortcutOptions = {},
): CaptureSignal | null {
  const key = stroke.key;
  const lower = key.toLowerCase();
  // Cuenta el modificador y no la tecla. Al soltar Meta el evento trae la tecla Meta pero metaKey ya va apagado
  const meta = stroke.metaKey;
  if (meta && stroke.shiftKey) return 'chord';
  if (!options.apple) {
    if (meta && stroke.altKey) return 'chord';
    if (meta && lower === 'g') return 'chord';
  }
  if (stroke.ctrlKey && stroke.shiftKey && !stroke.altKey && lower === 's') return 'chord';
  if (key === 'PrintScreen') return 'key';
  return null;
}
