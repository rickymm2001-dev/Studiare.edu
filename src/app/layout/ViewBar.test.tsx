// @vitest-environment jsdom
// La barra del título de pregrado. Cada pantalla pone ahí su título por la ranura, y sin barra, como en el teléfono, el
// título sigue en el contenido
import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { SCREENS } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { DataProvider } from '@/data/DataProvider';
import { t } from '@/i18n/es-MX';
import { navForRole } from '../navigation';
import { ScreenHeader } from './ScreenHeader';
import { InViewBar, ViewBar, ViewBarLabel } from './ViewBar';
import { ViewBarSlotContext } from './viewBarSlot';

const nav = navForRole('student', (flag) =>
  isFeatureEnabled(flag, { appEnv: 'development', stored: null, audience: 'pregrado' }),
);

function Shell({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  return (
    <main>
      <ViewBar nav={nav} user={null} slotRef={setNode} />
      <div data-testid="content">
        <ViewBarSlotContext value={{ node }}>{children}</ViewBarSlotContext>
      </div>
    </main>
  );
}

const show = (children: ReactNode, path: string = SCREENS.home.path) =>
  render(
    <DataProvider kind="real">
      <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
    </DataProvider>,
  );
const bar = () => {
  const element = document.querySelector<HTMLElement>('[data-view-title]');
  if (!element) throw new Error('No está la barra del título');
  return element;
};

afterEach(cleanup);

describe('ViewBar', () => {
  it('el título y los botones van en la barra, y la explicación en el contenido', () => {
    show(
      <Shell>
        <ScreenHeader title="Tienda" description="Elige tu curso" actions={<button>Ver</button>} />
      </Shell>,
    );
    expect(bar()).toContainElement(screen.getByRole('heading', { level: 1, name: 'Tienda' }));
    expect(bar()).toContainElement(screen.getByRole('button', { name: 'Ver' }));
    expect(screen.getByTestId('content')).toContainElement(screen.getByText('Elige tu curso'));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('sin barra, como en el teléfono, todo se queda en el contenido', () => {
    show(
      <div data-testid="content">
        <ScreenHeader title="Tienda" description="Elige tu curso" />
        <InViewBar>
          <p>Encabezado propio</p>
        </InViewBar>
        <ViewBarLabel>Solo en la barra</ViewBarLabel>
      </div>,
    );
    const content = screen.getByTestId('content');
    expect(content).toContainElement(screen.getByRole('heading', { level: 1, name: 'Tienda' }));
    expect(content).toContainElement(screen.getByText('Encabezado propio'));
    expect(screen.queryByText('Solo en la barra')).toBeNull();
  });

  it('InViewBar y ViewBarLabel ponen lo suyo en la barra', () => {
    show(
      <Shell>
        <InViewBar>
          <p>Encabezado propio</p>
        </InViewBar>
        <ViewBarLabel>¿Quiénes somos?</ViewBarLabel>
      </Shell>,
    );
    expect(bar()).toContainElement(screen.getByText('Encabezado propio'));
    expect(bar()).toContainElement(screen.getByText('¿Quiénes somos?'));
  });

  it('la vista sin título propio deja el nombre de su sección, que el lector de pantalla no repite', () => {
    show(
      <Shell>
        <p>Contenido</p>
      </Shell>,
      SCREENS.progress.path,
    );
    const fallback = document.querySelector('[data-view-fallback]');
    expect(fallback).toHaveTextContent(t.navItems.progress);
    expect(fallback).toHaveAttribute('aria-hidden', 'true');
  });
});
