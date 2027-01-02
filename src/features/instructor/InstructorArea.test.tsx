// @vitest-environment jsdom
// Marco del panel del instructor (D1). La guarda de rol y, adentro, el menú con la pantalla de la ruta. Pasan
// instructor, admin y dueño. Un alumno no ve nada del panel, tampoco el menú. La API es de mentira
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { t } from '@/i18n/es-MX';
import { boardsText } from '@/i18n/lanes/boards';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { InstructorArea } from './InstructorArea';

vi.mock('@/data/instructor/api', async () => {
  const { fakeApi } = await import('@/data/instructor/fakeApi');
  return { instructorApi: fakeApi() };
});

beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const INSIDE = 'Pantalla de adentro';

const as = (role: 'student' | 'instructor' | 'admin' | 'owner' | 'physician') => {
  usePreferences.setState({ role });
  render(
    <MemoryRouter initialEntries={[panelsLaneText.instructor.subjectPath('curso-uno')]}>
      <Routes>
        <Route path={panelsNav.paths.instructor} element={<InstructorArea />}>
          <Route path="materias/:id" element={<p>{INSIDE}</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
};

describe('InstructorArea', () => {
  it.each(['instructor', 'admin', 'owner'] as const)(
    'deja pasar a %s a la página de un curso, con el menú en Mis cursos',
    (role) => {
      as(role);
      expect(screen.getByText(INSIDE)).toBeVisible();
      expect(
        screen.getByRole('link', { name: boardsText.instructor.panels.courses.title }),
      ).toHaveAttribute('aria-current', 'page');
    },
  );

  it.each(['student', 'physician'] as const)(
    'no muestra el panel a %s y le dice por qué',
    (role) => {
      as(role);
      expect(screen.queryByText(INSIDE)).toBeNull();
      expect(screen.queryByRole('navigation')).toBeNull();
      // Es el panel del instructor, así que no dice que es para admin (FP-01)
      expect(screen.getByRole('heading', { name: t.access.instructorTitle })).toBeVisible();
      expect(screen.queryByText(t.access.adminTitle)).toBeNull();
      expect(screen.getByText(t.access.description)).toBeVisible();
    },
  );
});
