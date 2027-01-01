// Deja pasar la pausa que evita que un doble toque en Mostrar respuesta califique la tarjeta. La usan las pruebas que
// califican con el mouse justo después de ver la respuesta, como lo haría alguien que sí la leyó
import { act } from '@testing-library/react';
import { TAP_GUARD_MS } from '../session/useTapGuard';

export const pastTapGuard = () =>
  act(() => new Promise<void>((resolve) => window.setTimeout(resolve, TAP_GUARD_MS)));
