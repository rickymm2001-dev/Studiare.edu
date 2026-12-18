// @vitest-environment jsdom
// El botón de marcar la clase como vista. Pinta el cambio de inmediato, lo guarda con la función que recibe y, si
// no se guarda, regresa a como estaba y dice por qué
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SetLessonSeenResult } from '@/data/catalog/lessonProgress';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { LessonSeenButton, type SetLessonSeen } from './LessonSeenButton';

const text = lessonLaneText.seenMark;

afterEach(cleanup);

/** El botón con quien guarda el estado, como lo hace el espacio de la clase */
function Host({ initial, setSeen }: { initial: boolean; setSeen: SetLessonSeen }) {
  const [seen, setSeenState] = useState(initial);
  return (
    <LessonSeenButton lessonId="clase" seen={seen} onChange={setSeenState} setSeen={setSeen} />
  );
}

/** Una promesa que se resuelve cuando la prueba lo decide */
function deferred() {
  let resolve: (result: SetLessonSeenResult) => void = () => undefined;
  const promise = new Promise<SetLessonSeenResult>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('Marcar como vista', () => {
  it('pinta la marca antes de que el servidor conteste y no manda dos veces mientras guarda', async () => {
    const pending = deferred();
    const setSeen = vi.fn(() => pending.promise);
    render(<Host initial={false} setSeen={setSeen} />);
    fireEvent.click(screen.getByRole('button', { name: text.mark }));
    const unmark = screen.getByRole('button', { name: text.unmark });
    expect(unmark).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(unmark);
    expect(setSeen).toHaveBeenCalledExactlyOnceWith('clase', true);
    pending.resolve({ ok: true, seen: true });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: text.unmark })).not.toHaveAttribute(
        'aria-disabled',
      );
    });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('desmarca con el mismo botón', async () => {
    const setSeen = vi.fn(() => Promise.resolve({ ok: true as const, seen: false }));
    render(<Host initial setSeen={setSeen} />);
    fireEvent.click(screen.getByRole('button', { name: text.unmark }));
    expect(setSeen).toHaveBeenCalledExactlyOnceWith('clase', false);
    expect(await screen.findByRole('button', { name: text.mark })).toBeVisible();
  });

  it('se queda con lo que el servidor dice que guardó', async () => {
    const setSeen = vi.fn(() => Promise.resolve({ ok: true as const, seen: false }));
    render(<Host initial={false} setSeen={setSeen} />);
    fireEvent.click(screen.getByRole('button', { name: text.mark }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: text.mark })).not.toHaveAttribute('aria-disabled');
    });
  });

  it.each([
    ['failed', text.errorFailed],
    ['unavailable', text.errorUnavailable],
    ['no_access', text.errorNoAccess],
    ['staff', text.errorStaff],
    ['device', text.errorDevice],
    ['unauthorized', text.errorSession],
  ] as const)('si no se guarda por %s, regresa y lo dice', async (reason, message) => {
    const setSeen = vi.fn(() => Promise.resolve({ ok: false as const, reason }));
    render(<Host initial={false} setSeen={setSeen} />);
    fireEvent.click(screen.getByRole('button', { name: text.mark }));
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByRole('button', { name: text.mark })).toBeVisible();
  });

  it('una función que lanza cuenta como fallo, y el siguiente intento limpia el aviso', async () => {
    const setSeen = vi
      .fn<SetLessonSeen>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValueOnce({ ok: true, seen: true });
    render(<Host initial={false} setSeen={setSeen} />);
    fireEvent.click(screen.getByRole('button', { name: text.mark }));
    expect(await screen.findByText(text.errorFailed)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.mark }));
    expect(await screen.findByRole('button', { name: text.unmark })).toBeVisible();
    await waitFor(() => {
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });
  });

  it('ningún texto del botón lleva dos puntos', () => {
    for (const value of Object.values(text)) expect(value).not.toContain(':');
  });
});
