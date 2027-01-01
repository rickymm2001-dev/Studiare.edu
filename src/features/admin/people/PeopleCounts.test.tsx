// @vitest-environment jsdom
// Las cifras de Personas. Salen del servidor, filtran al tocarlas y la que el servidor no sabe contar no sale
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OpeningToolsApi } from '@/data/admin/openingTools';
import { peopleLaneText } from '@/i18n/lanes/people';
import { UNAVAILABLE, done, fakeOpeningApi } from './openingFakeApi';
import { fakeWorld } from './peopleFakeWorld';
import { PeopleCounts, type CountFilter } from './PeopleCounts';

const copy = peopleLaneText.counts;

afterEach(cleanup);

function show(opening: OpeningToolsApi, filter: CountFilter = 'all') {
  const onFilter = vi.fn<(next: CountFilter) => void>();
  const onOpenPending = vi.fn();
  const onToolsReady = vi.fn();
  const w = fakeWorld({ total: 7 });
  render(
    <PeopleCounts
      directory={w.directory}
      opening={opening}
      filter={filter}
      onFilter={onFilter}
      onOpenPending={onOpenPending}
      onToolsReady={onToolsReady}
      version={0}
    />,
  );
  return { onFilter, onOpenPending, onToolsReady };
}

const waiting = () =>
  fakeOpeningApi({ withoutPassword: () => Promise.resolve(done({ rows: [], total: 41 })) });

describe('PeopleCounts', () => {
  it('pinta lo que cuenta el servidor y cada filtro se pone al tocar su cifra', async () => {
    const { onFilter, onOpenPending, onToolsReady } = show(waiting());
    const user = userEvent.setup();
    const students = await screen.findByRole('button', { name: new RegExp(copy.activeStudents) });
    expect(students).toHaveTextContent('7');
    await user.click(students);
    expect(onFilter).toHaveBeenLastCalledWith('activeStudents');
    const suspended = await screen.findByRole('button', { name: new RegExp(copy.suspended) });
    expect(suspended).toHaveTextContent('7');
    await user.click(suspended);
    expect(onFilter).toHaveBeenLastCalledWith('suspended');
    // Las cuentas sin contraseña no son un filtro de la tabla. Su cifra abre la lista
    const pending = screen.getByRole('button', { name: new RegExp(copy.noPassword) });
    expect(pending).toHaveTextContent('41');
    expect(pending).not.toHaveAttribute('aria-pressed');
    await user.click(pending);
    expect(onOpenPending).toHaveBeenCalledTimes(1);
    expect(onToolsReady).toHaveBeenCalledWith(true);
  });

  it('tocar la cifra que ya filtra quita el filtro', async () => {
    const { onFilter } = show(waiting(), 'instructor');
    const user = userEvent.setup();
    const tile = await screen.findByRole('button', { name: new RegExp(copy.instructors) });
    expect(tile).toHaveAttribute('aria-pressed', 'true');
    await user.click(tile);
    expect(onFilter).toHaveBeenLastCalledWith('all');
  });

  it('la cifra de activos se cuenta con la misma lista que enseña al tocarla', async () => {
    const w = fakeWorld({ total: 7 });
    w.directory.list.mockImplementation((query) =>
      Promise.resolve({ ok: true, value: { rows: [], total: query.state === 'active' ? 41 : 52 } }),
    );
    render(
      <PeopleCounts
        directory={w.directory}
        opening={waiting()}
        filter="activeStudents"
        onFilter={vi.fn()}
        onOpenPending={vi.fn()}
        version={0}
      />,
    );
    const tile = await screen.findByRole('button', { name: new RegExp(copy.activeStudents) });
    expect(tile).toHaveTextContent('41');
    expect(tile).toHaveAttribute('aria-pressed', 'true');
    expect(w.directory.list).toHaveBeenCalledWith(
      expect.objectContaining({ filter: 'student', state: 'active' }),
    );
  });

  it('si la base no sabe filtrar por estado, cuenta a todos los alumnos y así lo dice', async () => {
    const w = fakeWorld({ total: 7 });
    w.directory.list.mockImplementation((query) =>
      Promise.resolve(
        query.state
          ? { ok: false, reason: 'invalid' }
          : { ok: true, value: { rows: [], total: 52 } },
      ),
    );
    const onFilter = vi.fn<(next: CountFilter) => void>();
    render(
      <PeopleCounts
        directory={w.directory}
        opening={waiting()}
        filter="all"
        onFilter={onFilter}
        onOpenPending={vi.fn()}
        version={0}
      />,
    );
    const tile = await screen.findByRole('button', { name: new RegExp(`52\\s*${copy.students}`) });
    await userEvent.setup().click(tile);
    expect(onFilter).toHaveBeenLastCalledWith('student');
  });

  it('sin la función en el servidor, esa cifra no sale', async () => {
    const { onToolsReady } = show(
      fakeOpeningApi({ withoutPassword: () => Promise.resolve(UNAVAILABLE) }),
    );
    await screen.findByText(copy.suspended);
    expect(screen.queryByText(copy.noPassword)).toBeNull();
    expect(onToolsReady).toHaveBeenCalledWith(false);
  });

  it('si no se pudo contar, la lista se sigue pudiendo abrir', async () => {
    const { onOpenPending } = show(
      fakeOpeningApi({
        withoutPassword: () => Promise.resolve({ ok: false, reason: 'forbidden' }),
      }),
    );
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: new RegExp(copy.noPasswordFailed) }),
    );
    expect(onOpenPending).toHaveBeenCalled();
  });
});
