// @vitest-environment jsdom
// La ruta /cursos/:materia. Con la bandera courseCart apagada todo sigue como antes y lleva al catálogo con la materia
// elegida. Prendida pinta la ficha nueva del curso
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { isFeatureEnabled } from '@/config/featureFlags';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { CourseScreenRoute, type CourseScreenRouteProps } from './CourseScreenRoute';

afterEach(cleanup);

function Where() {
  const location = useLocation();
  return <span data-testid="where">{`${location.pathname}${location.search}`}</span>;
}

function open(entry: string, props: CourseScreenRouteProps = {}) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/cursos" element={<p>catálogo</p>} />
        <Route path="/cursos/:subjectSlug" element={<CourseScreenRoute {...props} />} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

describe('CourseScreenRoute', () => {
  it('el carrito está apagado por omisión', () => {
    expect(isFeatureEnabled('courseCart')).toBe(false);
  });

  it('con la bandera apagada lleva a /cursos?materia=, como antes', () => {
    open('/cursos/anatomia');
    expect(screen.getByTestId('where')).toHaveTextContent('/cursos?materia=anatomia');
    expect(screen.getByText('catálogo')).toBeVisible();
  });

  it('con la bandera apagada codifica la materia en la dirección', () => {
    open('/cursos/a%26b', { enabled: () => false });
    expect(screen.getByTestId('where')).toHaveTextContent('/cursos?materia=a%26b');
  });

  it('con la bandera prendida se queda en la dirección y pinta la ficha nueva', async () => {
    open('/cursos/anatomia?unidad=bloque-1', { enabled: () => true });
    expect(screen.getByTestId('where')).toHaveTextContent('/cursos/anatomia?unidad=bloque-1');
    expect(await screen.findByText(courseDetailLaneText.loading)).toBeInTheDocument();
    expect(screen.queryByText('catálogo')).toBeNull();
  });
});
