// @vitest-environment jsdom
// Marco de los paneles. El menú marca dónde se está, cada apartado abre con su dirección, el botón atrás funciona y las
// direcciones con # siguen sirviendo. En angosto el menú es un cajón que se cierra al elegir y con Escape
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookOpen, House, Receipt } from 'lucide-react';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screenPath } from '@/app/screens';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { useCardNesting } from '@/ui/components/cardNesting';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { PanelFrame } from './PanelFrame';
import { redirectOf, visiblePlaces, type PanelGroup, type PanelPlace } from './panelSections';

vi.setConfig({ testTimeout: 30_000 });

function Draft() {
  const [value, setValue] = useState('');
  return (
    <>
      <input
        aria-label="Borrador"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
      />
      <output>{`visita ${String(useCardNesting()?.visit)}`}</output>
    </>
  );
}

const GROUPS: readonly PanelGroup[] = [
  {
    title: null,
    sections: [
      {
        id: '',
        title: 'Inicio',
        heading: 'Panel de prueba',
        icon: House,
        bare: true,
        Content: () => <p>Resumen</p>,
      },
    ],
  },
  {
    title: 'Cosas',
    sections: [
      {
        id: 'cursos',
        title: 'Cursos',
        hint: 'Lo que se vende',
        icon: BookOpen,
        also: ['materias'],
        Content: Draft,
      },
      { id: 'ventas', title: 'Ventas', icon: Receipt, Content: () => <p>Compras</p> },
    ],
  },
];

function show(
  at: string,
  props: {
    keepVisited?: boolean;
    pending?: Record<string, number>;
    groups?: readonly PanelGroup[];
    lines?: Record<string, { status: string; alert?: boolean }>;
  } = {},
) {
  const router = createMemoryRouter(
    [
      {
        path: '/panel',
        element: <PanelFrame base="/panel" label="Menú de prueba" groups={GROUPS} {...props} />,
        children: [{ path: 'materias/:id', element: <h1>Un curso</h1> }, { path: '*' }],
      },
    ],
    { initialEntries: [at] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const menu = () => screen.getByRole('navigation', { name: 'Menú de prueba' });
const entry = (name: string) => within(menu()).getByRole('link', { name });
const title = (name: string) => screen.getByRole('heading', { level: 1, name });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PanelFrame en computadora', () => {
  beforeEach(() => {
    stubViewport('wide');
  });

  it('cambia de apartado sin perder el menú, marca el activo y atrás regresa', async () => {
    const user = userEvent.setup();
    const router = show('/panel');
    const before = menu();
    expect(title('Panel de prueba')).toBeVisible();
    expect(entry('Inicio')).toHaveAttribute('aria-current', 'page');
    await user.click(entry('Cursos'));
    expect(router.state.location.pathname).toBe('/panel/cursos');
    expect(title('Cursos')).toBeVisible();
    expect(screen.getByText('Lo que se vende')).toBeVisible();
    expect(entry('Cursos')).toHaveAttribute('aria-current', 'page');
    expect(entry('Inicio')).not.toHaveAttribute('aria-current');
    expect(screen.queryByText('Resumen')).toBeNull();
    expect(menu()).toBe(before);
    await router.navigate(-1);
    expect(await screen.findByText('Resumen')).toBeVisible();
    expect(screen.queryByRole('button', { name: panelFrameText.menu })).toBeNull();
  });

  it('un apartado que solo avisa calla sus cuentas y su pista, y dice lo que está pendiente', () => {
    const groups: readonly PanelGroup[] = [
      {
        title: null,
        sections: [
          {
            id: 'personas',
            title: 'Personas',
            hint: 'Quién tiene cuenta',
            icon: House,
            alertOnly: true,
            Content: () => <p>La tabla</p>,
          },
        ],
      },
    ];
    show('/panel/personas', { groups, lines: { personas: { status: '9 alumnos' } } });
    expect(screen.getByText('La tabla')).toBeVisible();
    expect(screen.queryByText('9 alumnos')).toBeNull();
    expect(screen.queryByText('Quién tiene cuenta')).toBeNull();
    cleanup();
    show('/panel/personas', { groups, lines: { personas: { status: '2 perfiles', alert: true } } });
    expect(screen.getByText('2 perfiles')).toBeVisible();
  });

  it('con el teclado se recorre el menú y Enter abre', async () => {
    const user = userEvent.setup();
    const router = show('/panel');
    await user.tab();
    // La salida a la app va primero
    expect(entry(panelFrameText.backToApp)).toHaveFocus();
    await user.tab();
    expect(entry('Inicio')).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(entry('Ventas')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe('/panel/ventas');
  });

  it('una página que cuelga de un apartado va adentro y marca al suyo', () => {
    show('/panel/materias/uno');
    expect(title('Un curso')).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(entry('Cursos')).toHaveAttribute('aria-current', 'page');
  });

  it('la dirección con # de antes lleva a la nueva, con lo que traía, y no deja rastro', async () => {
    const router = show('/panel?q=ana#ventas');
    expect(await screen.findByText('Compras')).toBeVisible();
    const { pathname, search, hash } = router.state.location;
    expect([pathname, search, hash]).toEqual(['/panel/ventas', '?q=ana', '']);
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('con keepVisited lo escrito sigue ahí al regresar y se cuenta la visita', async () => {
    const user = userEvent.setup();
    show('/panel/cursos', { keepVisited: true });
    await user.type(screen.getByLabelText('Borrador'), 'a medias');
    await user.click(entry('Ventas'));
    expect(screen.getByLabelText('Borrador')).not.toBeVisible();
    await user.click(entry('Cursos'));
    expect(screen.getByLabelText('Borrador')).toHaveValue('a medias');
    expect(screen.getByText('visita 2')).toBeVisible();
  });

  it('la salida a la app va arriba de los apartados y lleva a Inicio de la app', () => {
    show('/panel/cursos');
    const [first] = within(menu()).getAllByRole('link');
    expect(first).toBe(entry(panelFrameText.backToApp));
    expect(first).toHaveAttribute('href', screenPath('home'));
    expect(first).not.toHaveAttribute('aria-current');
  });

  it('dice cuánto espera en cada apartado, también a quien lo oye', () => {
    show('/panel', { pending: { ventas: 3 } });
    expect(
      within(menu()).getByRole('link', { name: `Ventas ${panelFrameText.pending(3)}` }),
    ).toBeInTheDocument();
    expect(entry('Cursos')).toBeInTheDocument();
  });
});

describe('PanelFrame en angosto', () => {
  beforeEach(() => {
    stubViewport('narrow');
  });
  const button = () => screen.getByRole('button', { name: panelFrameText.menu });

  it('el menú sale con su botón, se cierra al elegir y el foco va al título', async () => {
    const user = userEvent.setup();
    show('/panel');
    expect(screen.queryByRole('navigation', { name: 'Menú de prueba' })).toBeNull();
    await user.click(button());
    const drawer = await screen.findByRole('dialog', { name: 'Menú de prueba' });
    expect(within(drawer).getByRole('link', { name: 'Inicio' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await user.click(within(drawer).getByRole('link', { name: 'Ventas' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getByText('Compras')).toBeVisible();
    await waitFor(() => {
      expect(title('Ventas')).toHaveFocus();
    });
  });

  it('la fila del Menú solo se queda fija si la ventana tiene altura, para no comerse la pantalla acostada', () => {
    show('/panel');
    // jsdom no acomoda nada. Se revisa que lo fijo dependa del alto y que no quede fija sin esa condición
    const row = button().parentElement;
    expect(row).toHaveClass('[@media(min-height:30rem)]:sticky');
    expect(row).not.toHaveClass('sticky');
  });

  it('atrapa el foco, y Escape lo cierra y regresa el foco al botón', async () => {
    const user = userEvent.setup();
    show('/panel');
    await user.click(button());
    const drawer = await screen.findByRole('dialog');
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      expect(drawer).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(button()).toHaveFocus();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('redirectOf', () => {
  const places: readonly PanelPlace[] = [
    { id: '', title: 'Inicio', icon: House },
    {
      id: 'cursos',
      title: 'Cursos',
      icon: BookOpen,
      also: ['materias'],
      tabs: [
        { id: 'precios', label: 'Precios', title: 'Precios', was: 'cursos' },
        { id: 'cupones', label: 'Cupones', title: 'Cupones' },
        { id: 'proximos', label: 'Próximos', title: 'Próximos', was: 'encuestas' },
        { id: 'apagada', label: 'Apagada', title: 'Apagada', flag: 'blog' },
      ],
    },
    { id: 'ventas', title: 'Ventas', icon: Receipt, flag: 'blog' },
    {
      id: 'comunidad',
      title: 'Comunidad',
      icon: Receipt,
      tabs: [{ id: 'resenas', label: 'Reseñas', title: 'Reseñas', flag: 'blog' }],
    },
  ];
  const visible = visiblePlaces(places, () => false);
  const at = (address: string) => {
    const { pathname, search, hash } = new URL(address, 'https://prueba.invalid');
    const to = redirectOf('/panel', { pathname, search, hash }, places, visible);
    return to && `${to.pathname}${to.search}`;
  };

  it('un apartado sin ninguna pestaña prendida no sale', () => {
    expect(visible.map((place) => place.id)).toEqual(['', 'cursos']);
  });

  it.each([
    ['/panel', null],
    ['/panel#otra-cosa', null],
    ['/panel#cursos', '/panel/cursos'],
    ['/panel#ventas', '/panel'],
    ['/panel/cursos#seccion', null],
    ['/panel/ventas', '/panel'],
    ['/panel/materias/uno#clase-dos', null],
    // Lo que antes era un apartado y hoy es una pestaña
    ['/panel/cupones?q=ana', '/panel/cursos?q=ana&tab=cupones'],
    ['/panel#cupones', '/panel/cursos?tab=cupones'],
    ['/panel/encuestas', '/panel/cursos?tab=proximos'],
    ['/panel/precios', '/panel/cursos'],
    ['/panel/resenas', '/panel'],
    ['/panel/comunidad?tab=resenas&q=ana', '/panel?q=ana'],
    // Una pestaña apagada o que no existe deja en la primera, y una buena se queda
    ['/panel/apagada', '/panel/cursos'],
    ['/panel/cursos?tab=apagada', '/panel/cursos'],
    ['/panel/cursos?tab=nada&q=ana', '/panel/cursos?q=ana'],
    ['/panel/cursos?tab=cupones', null],
  ])('%s', (address, to) => {
    expect(at(address)).toBe(to);
  });
});
