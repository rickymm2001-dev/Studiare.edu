// @vitest-environment jsdom
// Subir tus mazos en pregrado. Quien tiene al menos un curso con acceso vigente puede subir sus mazos de Anki. Sin
// curso ve un candado con salida a los cursos, y nunca la frase de que los planes llegan pronto, que no llevaba a
// ningún lado. La regla del curso activo es la de Apuntes y Repasar (hasToolsAccess)
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import type { MyAccessResult } from '@/data/catalog/myCourses';
import { DataProvider } from '@/data/DataProvider';
import { makeUser } from '@/data/testing/fixtures';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import type { ReadySession } from '../shared/RequireSession';
import type { LoadToolsAccess } from '../shared/useToolsAccess';
import { accessEntry, NOW } from '../store/testFixtures';
import { ImportDeckCard } from './ImportDeckCard';

const user = makeUser();
const session: ReadySession = { status: 'ready', user, settings: user.settings, isDemo: false };
const lock = contentLaneText.toolsLock;
const now = () => NOW;

const withCourse: MyAccessResult = { ok: true, access: [accessEntry()] };
const withoutCourse: MyAccessResult = { ok: true, access: [] };
const expired: MyAccessResult = {
  ok: true,
  access: [accessEntry({ endsAt: '2027-01-10T00:00:00Z' })],
};
const failed: MyAccessResult = { ok: false, reason: 'failed' };

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function open(load: LoadToolsAccess) {
  render(
    <DataProvider kind="real">
      <MemoryRouter>
        <ImportDeckCard session={session} access={{ load, now, storage: null }} />
      </MemoryRouter>
    </DataProvider>,
  );
}

describe.runIf(isPregradoBuild())('subir tus mazos en pregrado', () => {
  it('con un curso activo deja elegir el archivo, sin candado', async () => {
    open(() => Promise.resolve(withCourse));
    expect(await screen.findByLabelText(t.importer.fileLabel)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.importer.title })).toBeVisible();
    expect(screen.queryByRole('region', { name: lock.importar.title })).toBeNull();
    expect(screen.queryByText(t.freePlan.soon)).toBeNull();
  });

  it('antes de elegir el archivo dice que de Anki no se importan imágenes, audio ni oclusión de imagen', async () => {
    open(() => Promise.resolve(withCourse));
    const input = await screen.findByLabelText(t.importer.fileLabel);
    expect(screen.getByText(t.importer.mediaNote)).toBeVisible();
    // Va unido al campo, así el lector de pantalla también lo dice al llegar al botón de elegir
    expect(input).toHaveAccessibleDescription(expect.stringContaining(t.importer.mediaNote));
    for (const word of ['imágenes', 'audio', 'oclusión de imagen']) {
      expect(t.importer.mediaNote).toContain(word);
    }
  });

  it.each([
    ['sin ningún curso', withoutCourse],
    ['con el curso ya vencido', expired],
  ])(
    '%s ve el candado con salida a los cursos, sin la frase de los planes',
    async (_label, result) => {
      open(() => Promise.resolve(result));
      const region = within(await screen.findByRole('region', { name: lock.importar.title }));
      expect(region.getByText(lock.importar.intro)).toBeVisible();
      for (const point of lock.importar.points) expect(region.getByText(point)).toBeVisible();
      expect(region.getByText(lock.importar.kept)).toBeVisible();
      expect(region.getByRole('link', { name: lock.goToStore })).toHaveAttribute('href', '/cursos');
      // Ni la frase sin salida ni el candado del plan del ENARM
      expect(screen.queryByText(t.freePlan.soon)).toBeNull();
      expect(screen.queryByRole('region', { name: t.freePlan.importDecks.title })).toBeNull();
      expect(screen.queryByLabelText(t.importer.fileLabel)).toBeNull();
    },
  );

  it('mientras se comprueba el acceso no muestra ni el candado ni el archivo', () => {
    open(() => new Promise(() => undefined));
    expect(screen.getByRole('status')).toHaveTextContent(lock.checking);
    expect(screen.queryByRole('region', { name: lock.importar.title })).toBeNull();
    expect(screen.queryByLabelText(t.importer.fileLabel)).toBeNull();
  });

  it('si no se pudo comprobar avisa y deja reintentar, sin decir que no tiene acceso', async () => {
    const load = vi
      .fn<LoadToolsAccess>()
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(withCourse);
    open(load);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(lock.checkFailedTitle);
    expect(screen.queryByRole('region', { name: lock.importar.title })).toBeNull();
    fireEvent.click(within(alert).getByRole('button'));
    expect(await screen.findByLabelText(t.importer.fileLabel)).toBeInTheDocument();
  });

  it('los textos del candado van sin dos puntos y sin hablar de planes', () => {
    const { title, intro, points, kept } = lock.importar;
    for (const value of [title, intro, ...points, kept]) {
      expect(value).not.toMatch(/[:!¡]/);
      expect(value).not.toMatch(/plan(es)?\b/i);
    }
  });
});
