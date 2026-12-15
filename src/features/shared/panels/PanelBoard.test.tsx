// @vitest-environment jsdom
// El tablero de paneles de Administración y del Panel del instructor. Se abre uno a la vez, manda la dirección, y lo ya
// abierto se queda puesto y escondido para no perder lo que se estaba escribiendo
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookOpen, Receipt, Users } from 'lucide-react';
import { lazy, useState } from 'react';
import { Link, MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCardNesting } from '@/ui/components/cardNesting';
import { PanelBoard, type BoardPanel } from './PanelBoard';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

// Cada panel de prueba dice qué título y qué visita le pasa el tablero, y lleva una casilla para escribir
const contentOf = (name: string) =>
  function Content() {
    const [value, setValue] = useState('');
    const nesting = useCardNesting();
    return (
      <>
        <label>
          {`Nota de ${name}`}
          <input
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
            }}
          />
        </label>
        <p data-testid={`nesting-${name}`}>
          {`${nesting?.title ?? 'suelto'}, visita ${String(nesting?.visit ?? 0)}`}
        </p>
      </>
    );
  };

const panels: BoardPanel[] = [
  {
    id: 'cursos',
    title: 'Cursos',
    hint: 'Precio de cada curso',
    icon: BookOpen,
    Content: contentOf('Cursos'),
  },
  {
    id: 'ventas',
    title: 'Ventas',
    hint: 'Compras y devoluciones',
    icon: Receipt,
    status: '2 por resolver',
    alert: true,
    Content: contentOf('Ventas'),
  },
];

function Where() {
  const { pathname, search, hash } = useLocation();
  return <p data-testid="where">{`${pathname}${search}${hash}`}</p>;
}

function show(path = '/admin', props: { defaultOpen?: string; panels?: BoardPanel[] } = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PanelBoard label="Paneles de prueba" panels={panels} {...props} />
      <Link to="/admin#ventas">Ir a ventas</Link>
      <Link to="/admin#contenido">Saltar al contenido</Link>
      <Where />
    </MemoryRouter>,
  );
}

const header = (name: string) => screen.getByRole('button', { name });
const courses = () => header('Cursos');
const sales = () => header('Ventas');

/**
 * El encabezado toma el foco un cuadro después de abrir. Se espera ese cuadro antes de escribir, porque en una
 * computadora lenta el foco llega a media palabra y lo tecleado se pierde
 */
const headerFocused = () => new Promise((resolve) => requestAnimationFrame(resolve));

describe('PanelBoard', () => {
  it('llega con todo cerrado y sin bajar nada, cada encabezado con su título y su pista o cómo va', () => {
    show();
    expect(screen.getByRole('group', { name: 'Paneles de prueba' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2);
    expect(courses()).toHaveAttribute('aria-expanded', 'false');
    expect(courses()).toHaveAccessibleDescription('Precio de cada curso');
    // Cómo va toma el lugar de la pista
    expect(sales()).toHaveAttribute('aria-expanded', 'false');
    expect(sales()).toHaveAccessibleDescription('2 por resolver');
    expect(screen.queryByText('Compras y devoluciones')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Nota de/)).not.toBeInTheDocument();
  });

  it('abre el panel de siempre cuando la dirección no pide otro, y solo ese', () => {
    show('/admin', { defaultOpen: 'cursos' });
    expect(courses()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Nota de Cursos')).toBeVisible();
    expect(sales()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Nota de Ventas')).not.toBeInTheDocument();
  });

  it('la dirección manda, y al llegar por un enlace el foco va al encabezado del panel', async () => {
    show('/admin#ventas', { defaultOpen: 'cursos' });
    expect(sales()).toHaveAttribute('aria-expanded', 'true');
    expect(courses()).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => {
      expect(sales()).toHaveFocus();
    });
  });

  it('el encabezado abre y cierra su panel, y la dirección lo sigue sin perder la búsqueda', async () => {
    const user = userEvent.setup();
    show('/admin?q=ana');
    await user.click(courses());
    expect(courses()).toHaveAttribute('aria-expanded', 'true');
    const body = document.getElementById(courses().getAttribute('aria-controls') ?? '');
    expect(body).toContainElement(screen.getByLabelText('Nota de Cursos'));
    expect(body).toBeVisible();
    expect(screen.getByTestId('where')).toHaveTextContent('/admin?q=ana#cursos');
    await user.click(courses());
    expect(courses()).toHaveAttribute('aria-expanded', 'false');
    expect(body).not.toBeVisible();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/admin\?q=ana$/);
  });

  it('el panel que abre solo también se puede cerrar', async () => {
    const user = userEvent.setup();
    show('/admin', { defaultOpen: 'cursos' });
    await user.click(courses());
    expect(courses()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Nota de Cursos')).not.toBeVisible();
  });

  it('al abrir otro se cierra el anterior, que se queda puesto con lo que se había escrito', async () => {
    const user = userEvent.setup();
    show();
    await user.click(courses());
    await headerFocused();
    await user.type(screen.getByLabelText('Nota de Cursos'), 'a medias');
    await user.click(sales());
    expect(courses()).toHaveAttribute('aria-expanded', 'false');
    expect(sales()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Nota de Cursos')).not.toBeVisible();
    await user.click(courses());
    expect(screen.getByLabelText('Nota de Cursos')).toBeVisible();
    expect(screen.getByLabelText('Nota de Cursos')).toHaveValue('a medias');
  });

  it('le dice a cada panel su título y cuántas veces se ha abierto', async () => {
    const user = userEvent.setup();
    show();
    await user.click(courses());
    expect(screen.getByTestId('nesting-Cursos')).toHaveTextContent('Cursos, visita 1');
    await user.click(sales());
    expect(screen.getByTestId('nesting-Ventas')).toHaveTextContent('Ventas, visita 1');
    await user.click(courses());
    expect(screen.getByTestId('nesting-Cursos')).toHaveTextContent('Cursos, visita 2');
    expect(screen.getByTestId('nesting-Ventas')).toHaveTextContent('Ventas, visita 1');
  });

  it('un enlace de la misma página abre el panel que nombra y le da el foco', async () => {
    const user = userEvent.setup();
    show('/admin#cursos');
    await user.click(screen.getByRole('link', { name: 'Ir a ventas' }));
    expect(sales()).toHaveAttribute('aria-expanded', 'true');
    expect(courses()).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => {
      expect(sales()).toHaveFocus();
    });
    // El mismo enlace con el panel ya abierto no lo cierra ni cuenta otra visita
    await user.click(screen.getByRole('link', { name: 'Ir a ventas' }));
    expect(sales()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('nesting-Ventas')).toHaveTextContent('visita 1');
    await waitFor(() => {
      expect(sales()).toHaveFocus();
    });
  });

  it('un ancla que no es un panel, como Saltar al contenido, deja todo como estaba', async () => {
    const user = userEvent.setup();
    show('/admin#cursos');
    await waitFor(() => {
      expect(courses()).toHaveFocus();
    });
    const link = screen.getByRole('link', { name: 'Saltar al contenido' });
    await user.click(link);
    expect(screen.getByTestId('where')).toHaveTextContent('/admin#contenido');
    expect(courses()).toHaveAttribute('aria-expanded', 'true');
    expect(link).toHaveFocus();
  });

  it('mientras baja un panel dice que está cargando', async () => {
    const user = userEvent.setup();
    const arrival: { finish?: () => void } = {};
    const Late = lazy(
      () =>
        new Promise<{ default: BoardPanel['Content'] }>((resolve) => {
          arrival.finish = () => {
            resolve({ default: contentOf('Personas') });
          };
        }),
    );
    show('/admin', {
      panels: [
        { id: 'personas', title: 'Personas', hint: 'Busca a alguien', icon: Users, Content: Late },
      ],
    });
    expect(arrival.finish).toBeUndefined();
    await user.click(header('Personas'));
    expect(await screen.findByRole('status')).toBeVisible();
    arrival.finish?.();
    expect(await screen.findByLabelText('Nota de Personas')).toBeVisible();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
