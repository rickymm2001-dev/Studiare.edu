// @vitest-environment jsdom
// El catálogo de la portada. Con materias reales las muestra, y si no hay o falla conserva Próximamente
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { CATALOG, TEST_PRICES } from '../store/testFixtures';
import { CatalogSlot } from './CatalogSlot';

afterEach(cleanup);
const text = landingLaneText.pregrado;
const renderSlot = (load: () => Promise<typeof CATALOG.subjects>) =>
  render(
    <MemoryRouter>
      <CatalogSlot load={load} />
    </MemoryRouter>,
  );

describe('CatalogSlot', () => {
  it('con materias reales muestra su título, sus conteos, su precio y crear cuenta', async () => {
    renderSlot(() => Promise.resolve(CATALOG.subjects));
    expect(await screen.findByText('Materia de prueba')).toBeVisible();
    expect(screen.getByText('2 bloques y 3 clases')).toBeVisible();
    expect(screen.getByText(t.billing.price(TEST_PRICES.subject))).toBeVisible();
    expect(screen.queryByText(text.catalog.placeholderBadge)).toBeNull();
    expect(screen.getByRole('link', { name: text.cta })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
  });

  it.each([
    ['vacío', () => Promise.resolve([])],
    ['con un fallo', () => Promise.reject(new Error('sin servidor'))],
  ])('%s conserva el aviso de Próximamente', async (_name, load) => {
    renderSlot(load);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByText(text.catalog.placeholderBadge)).toBeVisible();
    expect(screen.getByText(text.catalog.placeholderTitle)).toBeVisible();
  });
});
