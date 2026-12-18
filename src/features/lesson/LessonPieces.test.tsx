// @vitest-environment jsdom
// Piezas de la página de clase que se prueban solas. La invitación que va en el lugar del video de una clase de
// muestra sin sesión, que regresa a la misma clase después de crear la cuenta o de entrar
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { contentLaneText } from '@/i18n/lanes/content';
import { resolveLesson, type LessonPage } from '../store/lessonView';
import { lessonPath } from '../store/paths';
import { CATALOG, IDS, NOW } from '../store/testFixtures';
import { SampleSignedOut } from './LessonPieces';

afterEach(cleanup);

const text = contentLaneText.lesson;

function pageOf(lessonId: string): LessonPage {
  const resolved = resolveLesson(
    lessonId,
    {
      courses: { ok: false, reason: 'unauthorized' },
      catalog: { ok: true, catalog: CATALOG },
      access: { ok: false, reason: 'unauthorized' },
    },
    NOW,
  );
  if (resolved.kind !== 'ready') throw new Error('La clase de prueba no se armó');
  return resolved.page;
}

function Arrived({ label }: { label: string }) {
  const state = useLocation().state as { from?: string } | null;
  return (
    <p>
      {label} y regresa a {state?.from}
    </p>
  );
}

const renderInvite = () =>
  render(
    <MemoryRouter initialEntries={[lessonPath(IDS.lesson1)]}>
      <Routes>
        <Route path="/clase/:lessonId" element={<SampleSignedOut page={pageOf(IDS.lesson1)} />} />
        <Route path="/acceso/registro" element={<Arrived label="Registro" />} />
        <Route path="/acceso/entrar" element={<Arrived label="Entrar" />} />
      </Routes>
    </MemoryRouter>,
  );

describe('SampleSignedOut', () => {
  it('dice que la cuenta es gratis y que no hay que comprar', () => {
    renderInvite();
    expect(screen.getByRole('heading', { name: text.sampleSignedOut.title })).toBeVisible();
    expect(screen.getByText(text.sampleSignedOut.body)).toBeVisible();
  });

  it('Crear cuenta regresa a la misma clase', async () => {
    renderInvite();
    fireEvent.click(screen.getByRole('link', { name: text.sampleSignedOut.signUp }));
    expect(
      await screen.findByText(`Registro y regresa a ${lessonPath(IDS.lesson1)}`),
    ).toBeVisible();
  });

  it('Entrar regresa a la misma clase', async () => {
    renderInvite();
    fireEvent.click(screen.getByRole('link', { name: text.sampleSignedOut.signIn }));
    expect(await screen.findByText(`Entrar y regresa a ${lessonPath(IDS.lesson1)}`)).toBeVisible();
  });
});
