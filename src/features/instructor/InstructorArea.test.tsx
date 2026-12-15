// @vitest-environment jsdom
// Marco del panel del instructor (D1). Es solo la guarda de rol, sin pestañas. Pasan instructor, admin y dueño, y
// adentro va la pantalla de la ruta. Un alumno no ve nada del panel
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { t } from '@/i18n/es-MX';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { InstructorArea } from './InstructorArea';

afterEach(() => {
  cleanup();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

const INSIDE = 'Pantalla de adentro';

const as = (role: 'student' | 'instructor' | 'admin' | 'owner' | 'physician') => {
  usePreferences.setState({ role });
  render(
    <MemoryRouter initialEntries={[panelsNav.paths.instructor]}>
      <Routes>
        <Route path={panelsNav.paths.instructor} element={<InstructorArea />}>
          <Route index element={<p>{INSIDE}</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
};

describe('InstructorArea', () => {
  it.each(['instructor', 'admin', 'owner'] as const)(
    'deja pasar a %s a la pantalla de la ruta, sin pestañas',
    (role) => {
      as(role);
      expect(screen.getByText(INSIDE)).toBeVisible();
      expect(screen.queryByRole('navigation')).toBeNull();
    },
  );

  it.each(['student', 'physician'] as const)(
    'no muestra el panel a %s y le dice por qué',
    (role) => {
      as(role);
      expect(screen.queryByText(INSIDE)).toBeNull();
      expect(screen.getByRole('heading', { name: t.access.adminTitle })).toBeVisible();
      expect(screen.getByText(t.access.description)).toBeVisible();
    },
  );
});
