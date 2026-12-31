// @vitest-environment jsdom
// La barra del título de pregrado. Cada pantalla pone ahí su título por la ranura, y sin barra, como en el teléfono, el
// título sigue en el contenido
import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { SCREENS } from '@/app/screens';
import { FLAGS_KEY, isFeatureEnabled } from '@/config/featureFlags';
import { addToCart, resetCartMemory } from '@/data/commerce/cartStore';
import { DataProvider } from '@/data/DataProvider';
import { makeUser } from '@/data/testing/fixtures';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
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

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetCartMemory();
});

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

  it('en el marco de enfoque quedan la salida, el reloj y el tema, sin buscador, carrito ni cuenta', async () => {
    const user = makeUser({ alias: 'Mariana Lopez' });
    const props = { nav, user, slotRef: () => undefined, extra: <p>Reloj</p> };
    const account = shellNavText.account.titleOf(user.alias);
    const cart = shellNavText.cart.label(1);
    // El contador solo sale con algo en el carrito
    localStorage.setItem(FLAGS_KEY, JSON.stringify({ courseCart: true }));
    addToCart('4f9c1c2e-5b7a-4a52-9d1e-0a1b2c3d4e51');
    // Fuera del marco están todos
    show(<ViewBar {...props} />);
    expect(screen.getByRole('button', { name: shellNavText.search.title })).toBeVisible();
    expect(screen.getByRole('button', { name: account })).toBeVisible();
    expect(await screen.findByRole('link', { name: cart })).toBeVisible();
    cleanup();

    show(<ViewBar {...props} exit={{ to: '/mis-cursos', place: 'Mis cursos' }} />);
    expect(
      screen.getByRole('link', { name: shellNavText.focus.backTo('Mis cursos') }),
    ).toHaveAttribute('href', '/mis-cursos');
    expect(screen.getByRole('button', { name: t.theme.toDark })).toBeVisible();
    expect(screen.getByText('Reloj')).toBeVisible();
    expect(screen.queryByRole('button', { name: shellNavText.search.title })).toBeNull();
    expect(screen.queryByRole('button', { name: account })).toBeNull();
    // El contador ya bajó con la barra de arriba, así que aquí saldría de inmediato
    expect(screen.queryByRole('link', { name: cart })).toBeNull();
  });
});
