// @vitest-environment jsdom
// Marco del panel del instructor (D1). Pasan instructor, admin y dueño. Un alumno no ve el panel
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { usePreferences } from '@/app/preferences';
import { InstructorArea } from './InstructorArea';

afterEach(cleanup);

const as = (role: 'student' | 'instructor' | 'admin' | 'owner' | 'physician') => {
  usePreferences.setState({ role });
  render(
    <MemoryRouter>
      <InstructorArea />
    </MemoryRouter>,
  );
};

describe('InstructorArea', () => {
  it.each(['instructor', 'admin', 'owner'] as const)('deja pasar a %s', (role) => {
    as(role);
    expect(screen.getByRole('navigation', { name: 'Secciones del panel del instructor' })).toBeInTheDocument();
  });

  it.each(['student', 'physician'] as const)('no muestra el panel a %s', (role) => {
    as(role);
    expect(screen.queryByRole('navigation', { name: 'Secciones del panel del instructor' })).toBeNull();
  });
});
