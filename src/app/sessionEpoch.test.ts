// La época de la sesión de esta pestaña. Un boleto deja de valer cuando la sesión termina o cambia, y el que se toma
// mientras la nube todavía cierra la sesión nunca vale, porque la sesión que lee el SDK en ese tramo ya no es de nadie.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  beginSignOut,
  endSessionEpoch,
  onSessionEpochEnd,
  settleSignOut,
  takeSessionTicket,
} from './sessionEpoch';

afterEach(() => {
  settleSignOut();
});

describe('la época de la sesión', () => {
  it('un boleto vale hasta que la sesión termina o cambia de persona', () => {
    const ticket = takeSessionTicket();
    expect(ticket.current()).toBe(true);
    endSessionEpoch();
    expect(ticket.current()).toBe(false);
    expect(takeSessionTicket().current()).toBe(true);
  });

  it('cerrar la sesión deja viejo lo que empezó antes', () => {
    const before = takeSessionTicket();
    const settled = beginSignOut();
    expect(before.current()).toBe(false);
    settled();
  });

  it('lo que empieza mientras la nube cierra la sesión nunca vale, ni cuando el cierre termina', () => {
    const settled = beginSignOut();
    const during = takeSessionTicket();
    expect(during.current()).toBe(false);
    settled();
    expect(during.current()).toBe(false);
    // Ya cerrada, una sesión nueva vuelve a contar
    expect(takeSessionTicket().current()).toBe(true);
  });

  it('un cierre que termina tarde no suelta otro que empezó después', () => {
    const first = beginSignOut();
    const second = beginSignOut();
    first();
    expect(takeSessionTicket().current()).toBe(false);
    second();
    expect(takeSessionTicket().current()).toBe(true);
  });

  it('cuando la nube ya no tiene sesión, ningún cierre sigue en curso', () => {
    beginSignOut();
    settleSignOut();
    expect(takeSessionTicket().current()).toBe(true);
  });

  it('avisa a quien escucha cada vez que termina una época, también al empezar a cerrar la sesión', () => {
    const listener = vi.fn();
    const stop = onSessionEpochEnd(listener);
    endSessionEpoch();
    const settled = beginSignOut();
    expect(listener).toHaveBeenCalledTimes(2);
    settled();
    stop();
    endSessionEpoch();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
