// @vitest-environment jsdom
// Las columnas de Compras según el ancho, para que la tabla no se recorra de lado. La forma de pago nunca se pierde
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { OrderTable } from './OrderTable';

const copy = panelsLaneText.courseAdmin.orders;
const ORDER: AdminOrder = {
  id: '00000000-0000-4000-8000-000000000001',
  userId: '00000000-0000-4000-8000-000000000002',
  alias: 'Alumna de Prueba',
  email: 'alumna@prueba.invalid',
  kind: 'block',
  title: 'Unidad de prueba',
  listPriceMxn: 1,
  creditsAppliedMxn: 0,
  chargedMxn: 1,
  method: 'oxxo',
  status: 'pending',
  createdAt: '2026-12-30T18:00:00Z',
  paidAt: null,
  incidentCount: 0,
};

/** Una ventana de ese ancho, en rem */
const stubWidth = (width: number) => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width >= Number(/min-width: ([\d.]+)rem/.exec(query)?.[1] ?? Infinity),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
};

const show = (width: number) => {
  stubWidth(width);
  render(
    <MemoryRouter>
      <OrderTable
        caption="Compras"
        rows={[ORDER]}
        loadDetail={() => new Promise(() => undefined)}
      />
    </MemoryRouter>,
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('OrderTable', () => {
  it('con lugar de sobra, la forma de pago tiene su columna', () => {
    show(80);
    expect(screen.getAllByRole('columnheader')).toHaveLength(6);
    expect(screen.getByRole('columnheader', { name: copy.colMethod })).toBeVisible();
    expect(screen.getByText(copy.methods.oxxo)).toBeVisible();
  });

  it('en una tableta o con el menú a la izquierda, va bajo la fecha', () => {
    show(64);
    expect(screen.getAllByRole('columnheader')).toHaveLength(5);
    expect(screen.queryByRole('columnheader', { name: copy.colMethod })).toBeNull();
    expect(screen.getByText(copy.methods.oxxo)).toBeVisible();
  });

  it('entre el teléfono y la tableta van renglones y no una tabla apretada', () => {
    show(44);
    expect(screen.queryByRole('table')).toBeNull();
    expect(
      within(screen.getByRole('list', { name: 'Compras' })).getAllByRole('listitem'),
    ).toHaveLength(1);
  });
});
