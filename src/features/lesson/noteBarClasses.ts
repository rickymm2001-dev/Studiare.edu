// La forma de la barra de abajo de los apuntes de la clase, que es la misma por minuto y en el esquema. rail es el panel de
// computadora, que también sale en una tableta acostada. En el teléfono y con el dedo todo mide 44 px

/** El pie que se queda a la vista, al ras del panel o arriba del menú del teléfono. Acostado no cabe fijo y se va con la página */
export const notesFoot = (rail: boolean): string =>
  rail
    ? 'sticky -bottom-3 z-10 -mx-4 mt-auto -mb-3 border-t border-line bg-surface px-4 py-3'
    : 'sticky bottom-[max(calc(var(--spacing-nav)+env(safe-area-inset-bottom)),var(--notes-keyboard,0px))] z-10 -mx-5 mt-auto border-t border-line bg-canvas px-5 py-2.5 lg:bottom-0 short:static';

/** Tarjeta, Duda y Minuto. En un teléfono aprietan su relleno, y más en uno de 320 px, para que todo quede en un renglón */
export const noteTool = (rail: boolean): string =>
  `gap-1.5 px-3 @max-[22.5rem]:px-2.5 @max-[18.5rem]:px-2 [&_svg]:size-4 ${rail ? 'pointer-coarse:min-h-touch' : 'min-h-touch'}`;

/** Los botones redondos, como la ayuda y los tres puntos */
export const noteRound = (rail: boolean): string =>
  rail ? 'size-9 px-0 pointer-coarse:size-touch' : 'size-touch px-0';
