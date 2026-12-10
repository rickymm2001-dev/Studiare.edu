// Para las pruebas de componentes. jsdom no trae matchMedia y las pantallas se ven como en el teléfono. Esto finge
// una ventana ancha (computadora) o una angosta (teléfono). Se deshace con vi.unstubAllGlobals()
import { vi } from 'vitest';

export function stubViewport(kind: 'wide' | 'narrow'): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: kind === 'wide',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}
