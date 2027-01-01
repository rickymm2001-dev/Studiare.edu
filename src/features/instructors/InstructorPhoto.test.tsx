// @vitest-environment jsdom
// La foto pública del instructor. Se baja y se pinta desde la memoria, porque la política de la app no deja pintar
// imágenes de otros sitios. Mientras baja o si falla van las iniciales, y al irse se suelta lo que ocupaba
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INSTRUCTOR_PHOTO_MAX_BYTES } from '@/data/instructor/profiles';
import { InstructorPhoto } from './InstructorPhoto';

const ONE = 'https://nube.test/instructor-photos/uno/photo.jpg';
const TWO = 'https://nube.test/instructor-photos/dos/photo.jpg';
const jpeg = (size = 3) => new Blob([new Uint8Array(size)], { type: 'image/jpeg' });
const reply = (body: Blob, status = 200) => ({
  ok: status === 200,
  blob: () => Promise.resolve(body),
});

const download = vi.fn<(url: string, init: RequestInit) => Promise<ReturnType<typeof reply>>>();
const create = vi.fn<(file: Blob) => string>();
const revoke = vi.fn<(src: string) => void>();

beforeEach(() => {
  let made = 0;
  download.mockReset().mockImplementation(() => Promise.resolve(reply(jpeg())));
  create.mockReset().mockImplementation(() => `blob:foto-${String((made += 1))}`);
  revoke.mockReset();
  vi.stubGlobal('fetch', download);
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const image = (container: HTMLElement) => container.querySelector('img')?.getAttribute('src');

describe('InstructorPhoto', () => {
  it('pone las iniciales mientras baja y después la foto desde la memoria', async () => {
    const { container } = render(<InstructorPhoto name="Ana Torres" url={ONE} />);
    expect(screen.getByText('AT')).toBeInTheDocument();
    expect(image(container)).toBeUndefined();
    await waitFor(() => {
      expect(image(container)).toBe('blob:foto-1');
    });
    // Nunca se pinta con la dirección del otro sitio
    expect(download).toHaveBeenCalledWith(ONE, expect.objectContaining({ credentials: 'omit' }));
  });

  it('al irse suelta la foto, y al cambiar de foto suelta la anterior', async () => {
    const view = render(<InstructorPhoto name="Ana Torres" url={ONE} />);
    await waitFor(() => {
      expect(image(view.container)).toBe('blob:foto-1');
    });
    view.rerender(<InstructorPhoto name="Ana Torres" url={TWO} />);
    expect(revoke).toHaveBeenLastCalledWith('blob:foto-1');
    expect(image(view.container)).toBeUndefined();
    await waitFor(() => {
      expect(image(view.container)).toBe('blob:foto-2');
    });
    view.unmount();
    expect(revoke).toHaveBeenLastCalledWith('blob:foto-2');
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it('si se va antes de que llegue, cancela la bajada y no aparta memoria', async () => {
    let arrive: (value: ReturnType<typeof reply>) => void = () => undefined;
    download.mockImplementation(
      () =>
        new Promise((resolve) => {
          arrive = resolve;
        }),
    );
    const { unmount } = render(<InstructorPhoto name="Ana Torres" url={ONE} />);
    unmount();
    expect(download.mock.calls[0]?.[1].signal?.aborted).toBe(true);
    arrive(reply(jpeg()));
    await Promise.resolve();
    await Promise.resolve();
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['sin conexión', () => Promise.reject(new TypeError('sin red'))],
    ['si ya no existe', () => Promise.resolve(reply(jpeg(), 404))],
    [
      'si no es una imagen',
      () => Promise.resolve(reply(new Blob(['<html>'], { type: 'text/html' }))),
    ],
    [
      'si pesa más de lo permitido',
      () => Promise.resolve(reply(jpeg(INSTRUCTOR_PHOTO_MAX_BYTES + 1))),
    ],
  ])('%s se quedan las iniciales', async (_case, answer) => {
    download.mockImplementation(answer);
    const { container } = render(<InstructorPhoto name="Ana Torres" url={ONE} />);
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(image(container)).toBeUndefined();
    expect(screen.getByText('AT')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('sin foto no pide nada', () => {
    render(<InstructorPhoto name="Ana Torres" url={null} />);
    expect(screen.getByText('AT')).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
  });
});
