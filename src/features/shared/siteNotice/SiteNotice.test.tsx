// @vitest-environment jsdom
// La franja del aviso general. Sale solo si está prendido, se cierra por la sesión, vuelve si cambia el texto, no pinta
// nada sin la función en el servidor o sin red, y no pregunta en bucle
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteNoticeRead } from '@/data/siteNotice';
import { siteNoticeTexts } from '@/i18n/siteNotice';
import { SITE_NOTICE_REFRESH_MS, SiteNotice } from './SiteNotice';

const on = (text: string, tone: 'notice' | 'urgent' = 'notice'): SiteNoticeRead => ({
  status: 'ok',
  notice: { enabled: true, text, tone },
});
const OFF: SiteNoticeRead = { status: 'ok', notice: { enabled: false, text: '', tone: 'notice' } };

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  sessionStorage.clear();
});

/** Deja que la lectura pendiente termine */
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
const nextRound = () => act(() => vi.advanceTimersByTimeAsync(SITE_NOTICE_REFRESH_MS));
const dismiss = () => {
  act(() => {
    screen.getByRole('button', { name: siteNoticeTexts.dismissLabel }).click();
  });
};

describe('SiteNotice', () => {
  it('prendido, sale como estado con su texto y su título', async () => {
    const read = vi.fn(() => Promise.resolve(on('Mantenimiento hoy a las 10 de la noche')));
    render(<SiteNotice read={read} />);
    expect(screen.queryByRole('status')).toBeNull();
    await settle();
    const strip = screen.getByRole('status');
    expect(strip).toHaveTextContent(siteNoticeTexts.title.notice);
    expect(strip).toHaveTextContent('Mantenimiento hoy a las 10 de la noche');
    expect(strip.className).toContain('bg-muted');
  });

  it('el tono urgente cambia el título y el color, no solo el color', async () => {
    render(<SiteNotice read={() => Promise.resolve(on('Sin servicio', 'urgent'))} />);
    await settle();
    const strip = screen.getByRole('status');
    expect(strip).toHaveTextContent(siteNoticeTexts.title.urgent);
    expect(strip.className).toContain('bg-warning-soft');
  });

  it('apagado no pinta nada', async () => {
    render(<SiteNotice read={() => Promise.resolve(OFF)} />);
    await settle();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('sin la función en el servidor no pinta nada y no vuelve a preguntar', async () => {
    const read = vi.fn(() => Promise.resolve<SiteNoticeRead>({ status: 'missing' }));
    const { container } = render(<SiteNotice read={read} />);
    await settle();
    await nextRound();
    await nextRound();
    expect(container).toBeEmptyDOMElement();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('con una falla de red no pinta nada, y solo vuelve a preguntar hasta la siguiente vuelta', async () => {
    const read = vi.fn(() => Promise.resolve<SiteNoticeRead>({ status: 'failed' }));
    const { container } = render(<SiteNotice read={read} />);
    await settle();
    expect(container).toBeEmptyDOMElement();
    await act(() => vi.advanceTimersByTimeAsync(SITE_NOTICE_REFRESH_MS - 1000));
    expect(read).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('una falla después de verlo deja el aviso que ya estaba', async () => {
    const replies: SiteNoticeRead[] = [on('Mantenimiento'), { status: 'failed' }];
    const read = vi.fn(() => Promise.resolve(replies.shift() ?? { status: 'failed' as const }));
    render(<SiteNotice read={read} />);
    await settle();
    await nextRound();
    expect(screen.getByRole('status')).toHaveTextContent('Mantenimiento');
  });

  it('se cierra por la sesión, el foco pasa al contenido y no vuelve al recargar', async () => {
    const main = document.createElement('main');
    main.id = 'contenido';
    main.tabIndex = -1;
    document.body.append(main);
    const read = () => Promise.resolve(on('Mantenimiento'));
    const first = render(<SiteNotice read={read} />);
    await settle();
    dismiss();
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.activeElement).toBe(main);
    first.unmount();
    render(<SiteNotice read={read} />);
    await settle();
    expect(screen.queryByRole('status')).toBeNull();
    main.remove();
  });

  it('vuelve a salir si el admin cambia el texto', async () => {
    const replies: SiteNoticeRead[] = [on('Mantenimiento a las 10'), on('Mantenimiento a las 11')];
    const read = vi.fn(() => Promise.resolve(replies.shift() ?? on('Mantenimiento a las 11')));
    render(<SiteNotice read={read} />);
    await settle();
    dismiss();
    expect(screen.queryByRole('status')).toBeNull();
    await nextRound();
    expect(screen.getByRole('status')).toHaveTextContent('Mantenimiento a las 11');
  });

  it('se quita cuando el admin lo apaga', async () => {
    const replies: SiteNoticeRead[] = [on('Mantenimiento'), OFF];
    render(<SiteNotice read={() => Promise.resolve(replies.shift() ?? OFF)} />);
    await settle();
    expect(screen.getByRole('status')).toBeInTheDocument();
    await nextRound();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('con la pestaña oculta no pregunta', async () => {
    const read = vi.fn(() => Promise.resolve(OFF));
    render(<SiteNotice read={read} />);
    await settle();
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await nextRound();
    await nextRound();
    expect(read).toHaveBeenCalledTimes(1);
    hidden.mockRestore();
    await nextRound();
    expect(read).toHaveBeenCalledTimes(2);
  });
});
