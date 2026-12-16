// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePageRestored } from './usePageRestored';

function pageShow(persisted: boolean) {
  const event = new Event('pageshow') as PageTransitionEvent;
  Object.defineProperty(event, 'persisted', { value: persisted });
  window.dispatchEvent(event);
}

describe('regresar a la página desde la caché del navegador', () => {
  it('avisa solo cuando la página vuelve de la caché, y deja de avisar al desmontarse', () => {
    const onRestored = vi.fn();
    const { unmount } = renderHook(() => {
      usePageRestored(onRestored);
    });
    pageShow(false);
    expect(onRestored).not.toHaveBeenCalled();
    pageShow(true);
    expect(onRestored).toHaveBeenCalledTimes(1);
    unmount();
    pageShow(true);
    expect(onRestored).toHaveBeenCalledTimes(1);
  });
});
