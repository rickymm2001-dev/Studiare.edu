// @vitest-environment jsdom
// Las pestañas de un apartado. La abierta vive en la dirección, atrás regresa, con el teclado se recorren y Enter abre, lo
// escrito se conserva y cada regreso cuenta como otra visita
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookOpen, House, Receipt } from 'lucide-react';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { useCardNesting } from '@/ui/components/cardNesting';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { PanelFrame } from './PanelFrame';
import type { PanelGroup } from './panelSections';
import { SectionTabs } from './SectionTabs';
import { TabControls } from './TabControls';

vi.setConfig({ testTimeout: 30_000 });

function Draft() {
  const [value, setValue] = useState('');
  const nesting = useCardNesting();
  return (
    <>
      <input
        aria-label="Borrador"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
      />
      <output>{`${String(nesting?.title)}, visita ${String(nesting?.visit)}`}</output>
    </>
  );
}

const SCREENS = {
  precios: Draft,
  cupones: () => <p>Códigos</p>,
  ofertas: () => (
    <>
      <TabControls>
        <button type="button">Filtrar</button>
      </TabControls>
      <p>Lista de ofertas</p>
    </>
  ),
};

const GROUPS: readonly PanelGroup[] = [
  {
    title: null,
    sections: [
      { id: '', title: 'Inicio', icon: House, Content: () => <p>Resumen</p> },
      {
        id: 'cursos',
        title: 'Cursos',
        hint: 'No sale, cada pestaña trae la suya',
        icon: BookOpen,
        tabs: [
          { id: 'precios', label: 'Precios', title: 'Cursos y precios', was: 'cursos' },
          { id: 'cupones', label: 'Cupones', title: 'Cupones', hint: 'Códigos de descuento' },
          {
            id: 'ofertas',
            label: 'Ofertas',
            title: 'Ofertas',
            hint: 'Solo el buscador',
            quiet: true,
          },
        ],
        Content: () => <SectionTabs screens={SCREENS} />,
      },
      { id: 'ventas', title: 'Ventas', icon: Receipt, Content: () => <p>Compras</p> },
    ],
  },
];

function show(at: string, keepVisited = false) {
  const router = createMemoryRouter(
    [
      {
        path: '/panel',
        element: (
          <PanelFrame
            base="/panel"
            label="Menú de prueba"
            groups={GROUPS}
            lines={{ cursos: { status: 'Faltan 2 precios', alert: true } }}
            keepVisited={keepVisited}
          />
        ),
        children: [{ path: '*' }],
      },
    ],
    { initialEntries: [at] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const tab = (name: string) => screen.getByRole('tab', { name });
const where = ({ state }: ReturnType<typeof show>) =>
  state.location.pathname + state.location.search;
const entry = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Menú de prueba' })).getByRole('link', { name });

beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SectionTabs', () => {
  it('sin nada en la dirección abre la primera, y al elegir otra la dirección la dice y atrás regresa', async () => {
    const user = userEvent.setup();
    const router = show('/panel/cursos?q=ana');
    expect(screen.getByRole('tablist', { name: panelFrameText.tabs('Cursos') })).toBeVisible();
    expect(tab('Precios')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Faltan 2 precios')).toBeVisible();
    await user.click(tab('Cupones'));
    expect(where(router)).toBe('/panel/cursos?q=ana&tab=cupones');
    expect(screen.getByText('Códigos')).toBeVisible();
    // Lo que va junto a las pestañas es de la abierta, y el título sigue siendo el del apartado
    expect(screen.getByText('Códigos de descuento')).toBeVisible();
    expect(screen.queryByText('Faltan 2 precios')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Cursos' })).toBeVisible();
    expect(document.title).toContain('Cupones');
    await router.navigate(-1);
    expect(await screen.findByLabelText('Borrador')).toBeVisible();
    expect(where(router)).toBe('/panel/cursos?q=ana');
  });

  it('con su dirección se abre directo, y la primera no lleva nada', async () => {
    const user = userEvent.setup();
    const router = show('/panel/cursos?tab=cupones');
    expect(screen.getByText('Códigos')).toBeVisible();
    await user.click(tab('Precios'));
    expect(where(router)).toBe('/panel/cursos');
  });

  it('con el teclado la flecha mueve el foco, Enter abre y el foco se queda en la pestaña', async () => {
    const user = userEvent.setup();
    const router = show('/panel/cursos');
    tab('Precios').focus();
    await user.keyboard('{ArrowRight}');
    expect(tab('Cupones')).toHaveFocus();
    expect(where(router)).toBe('/panel/cursos');
    await user.keyboard('{Enter}');
    expect(where(router)).toBe('/panel/cursos?tab=cupones');
    expect(tab('Cupones')).toHaveFocus();
  });

  it('con keepVisited lo escrito sigue al cambiar de pestaña y de apartado, y cada regreso es otra visita', async () => {
    const user = userEvent.setup();
    show('/panel/cursos', true);
    await user.type(screen.getByLabelText('Borrador'), 'a medias');
    expect(screen.getByText('Cursos y precios, visita 1')).toBeVisible();
    await user.click(tab('Cupones'));
    expect(screen.getByLabelText('Borrador')).not.toBeVisible();
    await user.click(tab('Precios'));
    expect(screen.getByLabelText('Borrador')).toHaveValue('a medias');
    expect(screen.getByText('Cursos y precios, visita 2')).toBeVisible();
    await user.click(entry('Ventas'));
    await user.click(entry('Cursos'));
    expect(screen.getByLabelText('Borrador')).toHaveValue('a medias');
    expect(screen.getByText('Cursos y precios, visita 3')).toBeVisible();
  });

  it('la que no dice cómo va pone sus filtros junto a las pestañas, fuera de su contenido', () => {
    show('/panel/cursos?tab=ofertas');
    const filter = screen.getByRole('button', { name: 'Filtrar' });
    expect(filter).toBeVisible();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Lista de ofertas');
    expect(screen.getByRole('tabpanel')).not.toContainElement(filter);
    expect(screen.queryByText('Solo el buscador')).toBeNull();
  });

  it('sin keepVisited la que se cierra se quita', async () => {
    const user = userEvent.setup();
    show('/panel/cursos');
    await user.click(tab('Cupones'));
    expect(screen.queryByLabelText('Borrador')).toBeNull();
  });
});
