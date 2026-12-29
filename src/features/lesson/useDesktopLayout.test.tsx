// @vitest-environment jsdom
// Con el menú lateral abierto la clase necesita más ventana para poner el panel a un lado del video. A 1024 px el video
// quedaba en menos de 300 px. Las clases de la clase siguen la misma marca que el JavaScript
import { readFileSync } from 'node:fs';
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SideNavSlotContext, type SideNavSlot } from '@/app/layout/sideNavSlot';
import { useDesktopLayout } from './useDesktopLayout';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Una ventana de ese ancho, que contesta las media query de ancho mínimo en rem */
function stubWidth(px: number) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: px >= Number(/min-width: ([\d.]+)rem/.exec(query)?.[1]) * 16,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const layoutAt = (px: number, nav: SideNavSlot | null) => {
  stubWidth(px);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SideNavSlotContext value={nav}>{children}</SideNavSlotContext>
  );
  return renderHook(() => useDesktopLayout(), { wrapper }).result.current;
};
const open = { node: null, collapsed: false };
const collapsed = { node: null, collapsed: true };

describe('useDesktopLayout', () => {
  it('a 1024 px con el menú abierto va en una columna, y abatido o sin menú sigue el panel a un lado', () => {
    expect(layoutAt(1024, open)).toBe(false);
    expect(layoutAt(1024, collapsed)).toBe(true);
    expect(layoutAt(1024, null)).toBe(true);
  });

  it('una pantalla más ancha no cambia con el menú abierto', () => {
    expect(layoutAt(1191, open)).toBe(false);
    expect(layoutAt(1192, open)).toBe(true);
    expect(layoutAt(1280, open)).toBe(true);
  });

  it('las columnas de la clase no dependen de lg, sino de la marca que pone el JavaScript', () => {
    const workspace = readFileSync('src/features/lesson/LessonWorkspace.tsx', 'utf8');
    expect(workspace).toMatch(/DESKTOP_COLUMNS =\s+'lesson-wide:grid-cols-/);
    expect(workspace).not.toMatch(/(?<![\w-])lg:grid /);
    const styles = readFileSync('src/index.css', 'utf8');
    expect(styles).toContain('@custom-variant lesson-wide (&:where([data-lesson-wide]');
  });
});
