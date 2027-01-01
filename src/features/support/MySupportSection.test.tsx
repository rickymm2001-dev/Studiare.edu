// @vitest-environment jsdom
// La columna del instructor en Mis cursos. La sesión semanal va en la tarjeta clara, el grupo de estudio se pliega y un
// fallo al cargar conserva el lugar de la columna
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CourseSupportApi, MySubjectSupport } from '@/data/catalog/courseSupport';
import { supportLaneText } from '@/i18n/lanes/support';
import { MySupportSection } from './MySupportSection';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const text = supportLaneText.mine;
const COURSE = 'Biología de prueba';
const support: MySubjectSupport = {
  subjectId: 's1',
  subjectSlug: 'biologia-de-prueba',
  subjectTitle: COURSE,
  instructorName: 'Dra. Prueba',
  instructorCredential: null,
  coveragePct: 80,
  liveThresholdPct: 50,
  tier: 'group',
  whatsapp: '+525512345678',
  replyHoursMin: 4,
  replyHoursMax: 6,
  serviceHours: null,
  liveUrl: 'https://meet.google.com/abc-defg-hij',
  liveSlot: { weekday: 4, time: '20:00', minutes: 60 },
  hasLive: true,
  groupMax: 3,
  group: null,
};

const show = (patch: Partial<CourseSupportApi>) =>
  render(
    <MemoryRouter>
      <MySupportSection
        // Solo lo que esta columna llama
        api={patch as CourseSupportApi}
        now={() => new Date('2026-12-16T18:00:00Z')}
        origin="https://studiare.test"
      />
    </MemoryRouter>,
  );
const loaded = () => Promise.resolve({ ok: true as const, subjects: [support] });
const groupBox = async () =>
  (await screen.findByText(text.group.titleNone)).closest('details') as HTMLDetailsElement;

describe('La columna del instructor en Mis cursos', () => {
  it('la sesión semanal va en pastel claro, con Meet y Google Calendar', async () => {
    show({ loadMine: loaded });
    const join = await screen.findByRole('link', { name: text.live.joinLabel(COURSE) });
    const calendar = screen.getByRole('link', { name: text.live.calendarLabel(COURSE) });
    const card = join.closest('.bg-primary-soft');
    expect(card).not.toBeNull();
    expect(card).toContainElement(calendar);
    expect(card?.closest('.bg-primary')).toBeNull();
  });

  it('el grupo empieza cerrado en lo angosto, y se abre y se cierra', async () => {
    const user = userEvent.setup();
    show({ loadMine: loaded });
    const box = await groupBox();
    expect(box.open).toBe(false);
    await user.click(screen.getByText(text.group.titleNone));
    expect(box.open).toBe(true);
    await user.click(screen.getByText(text.group.titleNone));
    expect(box.open).toBe(false);
  });

  it('sin grupo el renglón dice que ahí se arma, y con grupo lleva su nombre de siempre', async () => {
    show({ loadMine: loaded });
    expect(await screen.findByText(text.group.titleNone)).toBeVisible();
    expect(screen.queryByText(text.group.title)).toBeNull();
    cleanup();
    const group = {
      id: '00000000-0000-4000-8000-000000000031',
      name: 'Los de prueba',
      code: 'ABCD2345',
      members: [],
      isMine: true,
      liveUrl: null,
      liveSlot: null,
    };
    show({
      loadMine: () => Promise.resolve({ ok: true as const, subjects: [{ ...support, group }] }),
    });
    expect(await screen.findByText(text.group.title)).toBeVisible();
    expect(screen.queryByText(text.group.titleNone)).toBeNull();
  });

  it('en pantalla ancha el grupo empieza abierto', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    show({ loadMine: loaded });
    expect((await groupBox()).open).toBe(true);
  });

  it('al crear un grupo la columna vuelve a cargar y el grupo queda abierto', async () => {
    const user = userEvent.setup();
    const loadMine = vi.fn(loaded);
    show({ loadMine, createGroup: () => Promise.resolve({ ok: true, code: 'ABCD2345' }) });
    await groupBox();
    await user.click(screen.getByText(text.group.titleNone));
    await user.type(screen.getByLabelText(text.group.nameLabel), 'Los de prueba');
    await user.click(screen.getByRole('button', { name: text.group.create }));
    await waitFor(() => {
      expect(loadMine).toHaveBeenCalledTimes(2);
    });
    await waitFor(async () => {
      expect((await groupBox()).open).toBe(true);
    });
  });

  it('mientras carga guarda su lugar, y lo suelta si ningún curso tiene seguimiento', async () => {
    let answer: (value: Awaited<ReturnType<CourseSupportApi['loadMine']>>) => void = () =>
      undefined;
    const { container } = show({
      loadMine: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    const held = container.querySelector('[data-my-support]');
    expect(held).toHaveAttribute('aria-hidden', 'true');
    answer({ ok: true, subjects: [] });
    await waitFor(() => {
      expect(container.querySelector('[data-my-support]')).toBeNull();
    });
  });

  it('si no carga, el aviso conserva la columna y deja reintentar', async () => {
    const user = userEvent.setup();
    const loadMine = vi
      .fn<CourseSupportApi['loadMine']>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockImplementation(loaded);
    show({ loadMine });
    expect(await screen.findByRole('alert')).toHaveAttribute('data-my-support');
    await user.click(screen.getByRole('button', { name: text.errors.retry }));
    expect(await screen.findByText(text.title)).toBeVisible();
  });
});
