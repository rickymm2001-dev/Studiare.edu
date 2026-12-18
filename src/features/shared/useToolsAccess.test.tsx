// @vitest-environment jsdom
// El hook de acceso a herramientas y su candado en pregrado (C2). La regla está en hasToolsAccess, aquí se
// prueba lo que el hook hace con ella: recordar el último valor, no abrir si no pudo comprobar, volver a
// consultar al volver a la pestaña
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import { contentLaneText } from '@/i18n/lanes/content';
import { accessEntry, NOW } from '../store/testFixtures';
import { ToolsGate } from './ToolsGate';
import { TOOLS_ACCESS_KEY, useToolsAccess, type LoadToolsAccess } from './useToolsAccess';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const now = () => NOW;
const granted: MyAccessResult = { ok: true, access: [accessEntry()] };
const empty: MyAccessResult = { ok: true, access: [] };
const failed: MyAccessResult = { ok: false, reason: 'failed' };
const KEY = `${TOOLS_ACCESS_KEY}.user-1`;

describe('useToolsAccess', () => {
  it('undefined mientras carga, y luego true con un curso activo, que recuerda', async () => {
    const load: LoadToolsAccess = () => Promise.resolve(granted);
    const { result } = renderHook(() => useToolsAccess('user-1', { load, now }));
    expect(result.current.open).toBeUndefined();
    await waitFor(() => {
      expect(result.current.open).toBe(true);
    });
    expect(localStorage.getItem(KEY)).toBe('{"open":true}');
  });

  it('false sin ningún acceso vigente, y un acceso vencido no cuenta', async () => {
    const expired: MyAccessResult = {
      ok: true,
      access: [accessEntry({ endsAt: '2027-01-10T00:00:00Z' })],
    };
    for (const result of [empty, expired]) {
      const { result: hook, unmount } = renderHook(() =>
        useToolsAccess('user-1', { load: () => Promise.resolve(result), now }),
      );
      await waitFor(() => {
        expect(hook.current.open).toBe(false);
      });
      unmount();
      localStorage.clear();
    }
  });

  it('sin servidor configurado se considera abierto', async () => {
    const { result } = renderHook(() =>
      useToolsAccess('user-1', { load: () => Promise.resolve(null), now }),
    );
    await waitFor(() => {
      expect(result.current.open).toBe(true);
    });
  });

  it('sin conexión y con un valor conocido abre con ese valor desde el primer pintado', async () => {
    localStorage.setItem(KEY, '{"open":true}');
    const { result } = renderHook(() =>
      useToolsAccess('user-1', { load: () => Promise.resolve(failed), now }),
    );
    expect(result.current.open).toBe(true);
    await act(() => Promise.resolve());
    expect(result.current.open).toBe(true);
    expect(result.current.failed).toBe(false);
  });

  it('sin valor conocido y con la consulta fallida no abre ni cierra, avisa y reintenta', async () => {
    const load = vi
      .fn<LoadToolsAccess>()
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(empty);
    const { result } = renderHook(() => useToolsAccess('user-1', { load, now }));
    await waitFor(() => {
      expect(result.current.failed).toBe(true);
    });
    expect(result.current.open).toBeUndefined();
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.open).toBe(false);
    });
    expect(result.current.failed).toBe(false);
  });

  it('el valor conocido es de cada usuario', () => {
    localStorage.setItem(KEY, '{"open":true}');
    const { result } = renderHook(() =>
      useToolsAccess('user-2', { load: () => new Promise(() => undefined), now }),
    );
    expect(result.current.open).toBeUndefined();
  });

  it('un valor guardado ilegible se ignora', () => {
    localStorage.setItem(KEY, 'no es json');
    const { result } = renderHook(() =>
      useToolsAccess('user-1', { load: () => new Promise(() => undefined), now }),
    );
    expect(result.current.open).toBeUndefined();
  });

  it('vuelve a consultar al volver a la pestaña', async () => {
    const load = vi.fn<LoadToolsAccess>().mockResolvedValueOnce(empty).mockResolvedValue(granted);
    const { result } = renderHook(() => useToolsAccess('user-1', { load, now }));
    await waitFor(() => {
      expect(result.current.open).toBe(false);
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(result.current.open).toBe(true);
    });
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('ToolsGate', () => {
  const renderGate = (
    audience: 'pregrado' | 'enarm',
    load: LoadToolsAccess,
    tool: 'apuntes' | 'repasar' = 'apuntes',
  ) =>
    render(
      <MemoryRouter>
        <ToolsGate
          userId="user-1"
          tool={tool}
          audience={audience}
          options={{ load, now }}
          header={<h1>Título</h1>}
        >
          <p>Contenido de la herramienta</p>
        </ToolsGate>
      </MemoryRouter>,
    );

  it('pregrado con acceso muestra la herramienta', async () => {
    renderGate('pregrado', () => Promise.resolve(granted));
    expect(await screen.findByText('Contenido de la herramienta')).toBeVisible();
  });

  it('pregrado sin acceso muestra el candado, dice que lo anterior no se borra y lleva a la tienda', async () => {
    renderGate('pregrado', () => Promise.resolve(empty));
    expect(await screen.findByText(contentLaneText.toolsLock.apuntes.title)).toBeVisible();
    expect(screen.getByText(contentLaneText.toolsLock.apuntes.kept)).toBeVisible();
    expect(screen.getByRole('link', { name: contentLaneText.toolsLock.goToStore })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(screen.queryByText('Contenido de la herramienta')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Título' })).toBeVisible();
  });

  it('Repasar sin acceso usa su propio texto', async () => {
    renderGate('pregrado', () => Promise.resolve(empty), 'repasar');
    expect(await screen.findByText(contentLaneText.toolsLock.repasar.title)).toBeVisible();
  });

  it('pregrado cargando muestra el estado de carga, sin candado', () => {
    renderGate('pregrado', () => new Promise(() => undefined));
    expect(screen.getByRole('status')).toHaveTextContent(contentLaneText.toolsLock.checking);
    expect(screen.queryByText(contentLaneText.toolsLock.apuntes.title)).toBeNull();
  });

  it('pregrado sin poder comprobar avisa con reintento y no abre', async () => {
    const load = vi
      .fn<LoadToolsAccess>()
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(granted);
    renderGate('pregrado', load);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(contentLaneText.toolsLock.checkFailedTitle);
    expect(screen.queryByText('Contenido de la herramienta')).toBeNull();
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText('Contenido de la herramienta')).toBeVisible();
  });

  describe('con un encabezado propio para cuando queda cerrada', () => {
    const renderClosed = (load: LoadToolsAccess, audience: 'pregrado' | 'enarm' = 'pregrado') =>
      render(
        <MemoryRouter>
          <ToolsGate
            userId="user-1"
            tool="repasar"
            audience={audience}
            options={{ load, now }}
            header={<h1>Título</h1>}
            closedHeader={<h1>Título con pestañas</h1>}
          >
            <p>Contenido de la herramienta</p>
          </ToolsGate>
        </MemoryRouter>,
      );

    it('con candado usa el encabezado de cerrada', async () => {
      renderClosed(() => Promise.resolve(empty));
      expect(await screen.findByText(contentLaneText.toolsLock.repasar.title)).toBeVisible();
      expect(screen.getByRole('heading', { level: 1, name: 'Título con pestañas' })).toBeVisible();
      expect(screen.queryByRole('heading', { level: 1, name: 'Título' })).toBeNull();
    });

    it('sin poder comprobar también', async () => {
      renderClosed(() => Promise.resolve(failed));
      expect(await screen.findByRole('alert')).toBeVisible();
      expect(screen.getByRole('heading', { level: 1, name: 'Título con pestañas' })).toBeVisible();
    });

    it('mientras carga usa el de siempre, y abierta ninguno', async () => {
      const loading = renderClosed(() => new Promise(() => undefined));
      expect(screen.getByRole('heading', { level: 1, name: 'Título' })).toBeVisible();
      expect(screen.queryByRole('heading', { level: 1, name: 'Título con pestañas' })).toBeNull();
      loading.unmount();
      localStorage.clear();
      renderClosed(() => Promise.resolve(granted));
      expect(await screen.findByText('Contenido de la herramienta')).toBeVisible();
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    });
  });

  it('en la construcción del ENARM no consulta accesos y deja pasar si no hay plan que revisar', () => {
    const load = vi.fn<LoadToolsAccess>();
    renderGate('enarm', load);
    expect(screen.getByText('Contenido de la herramienta')).toBeVisible();
    expect(load).not.toHaveBeenCalled();
  });
});
