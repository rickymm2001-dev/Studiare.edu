// @vitest-environment jsdom
// Ver curso lleva a la ficha pidiendo que la unidad recomendada salga abierta
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import { listCourses } from '@/features/catalog/model';
import { TWO_SUBJECTS } from '@/features/catalog/testCatalog';
import { asksOpenUnit } from './paths';
import { RecommendedCourses } from './RecommendedCourses';

afterEach(cleanup);

function Where() {
  const location = useLocation();
  return (
    <p data-testid="where">{`${location.pathname} ${String(asksOpenUnit(location.state))}`}</p>
  );
}

it('Ver curso pide abrir la unidad recomendada', () => {
  render(
    <MemoryRouter>
      <RecommendedCourses courses={listCourses(TWO_SUBJECTS)} />
      <Where />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('link', { name: /Ver curso.*Alfa del corazón/ }));
  expect(screen.getByTestId('where')).toHaveTextContent('/cursos/otra-materia/alfa true');
});
