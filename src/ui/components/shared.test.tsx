// @vitest-environment jsdom
// Los componentes compartidos del rediseño de interiores que no flotan
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Atom, FlaskConical } from 'lucide-react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { SUBJECT_TONE_CLASSES, subjectTone } from '@/ui/tones';
import { Button } from './button';
import { Card } from './card';
import { DataTable, type DataColumn, type DataSort } from './data-table';
import { matchesAccept } from './fileAccept';
import { FileChooser } from './file-chooser';
import { ProgressRing } from './progress-ring';
import { SubjectTile } from './subject-tile';
import { Switch, SwitchField } from './switch';
import { Tabs } from './tabs';
import { VerifiedBadge } from './verified-badge';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Tabs', () => {
  function Host({ manual = false }: { manual?: boolean }) {
    const [value, setValue] = useState<'clases' | 'notas' | 'dudas'>('clases');
    return (
      <Tabs
        label="Contenido"
        manual={manual}
        value={value}
        onChange={setValue}
        tabs={[
          { id: 'clases', label: 'Clases', panel: <p>Lista de clases</p> },
          { id: 'notas', label: 'Notas', count: 3, panel: <p>Lista de notas</p> },
          { id: 'dudas', label: 'Dudas', panel: <p>Lista de dudas</p> },
        ]}
      />
    );
  }

  it('las flechas, Inicio y Fin cambian de pestaña y solo la abierta está en el orden del tabulador', async () => {
    const user = userEvent.setup();
    render(<Host />);
    expect(screen.getByRole('tablist', { name: 'Contenido' })).toBeVisible();
    await user.tab();
    expect(screen.getByRole('tab', { name: 'Clases' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Notas 3' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Notas 3' })).toHaveTextContent('Lista de notas');
    // Lo de las otras no se monta
    expect(screen.queryByText('Lista de clases')).toBeNull();
    await user.keyboard('{End}');
    expect(screen.getByText('Lista de dudas')).toBeVisible();
    await user.keyboard('{Home}');
    expect(screen.getByText('Lista de clases')).toBeVisible();
    expect(screen.getAllByRole('tab').filter((tab) => tab.tabIndex === 0)).toHaveLength(1);
  });

  it('en manual la flecha solo mueve el foco y Enter la abre', async () => {
    const user = userEvent.setup();
    render(<Host manual />);
    await user.tab();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Notas 3' })).toHaveFocus();
    expect(screen.getByText('Lista de clases')).toBeVisible();
    await user.keyboard('{Enter}');
    expect(screen.getByText('Lista de notas')).toBeVisible();
  });
});

describe('Switch', () => {
  it('con su etiqueta, su ayuda y el teclado', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SwitchField
        label="Reducir movimiento"
        hint="Quita las animaciones."
        checked={false}
        onChange={onChange}
      />,
    );
    const control = screen.getByRole('switch', { name: 'Reducir movimiento' });
    expect(control).not.toBeChecked();
    expect(control).toHaveAccessibleDescription('Quita las animaciones.');
    await user.tab();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('suelto toma el nombre del renglón, y deshabilitado no cambia', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <span id="fila">Publicado</span>
        <Switch labelledBy="fila" checked disabled onChange={onChange} />
      </>,
    );
    const control = screen.getByRole('switch', { name: 'Publicado' });
    expect(control).toBeChecked();
    await user.click(control);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('DataTable', () => {
  interface Row {
    id: string;
    name: string;
    total: number;
  }
  const rows: Row[] = [
    { id: 'a', name: 'Ana', total: 3 },
    { id: 'b', name: 'Beto', total: 5 },
  ];
  const columns: DataColumn<Row>[] = [
    { id: 'name', header: 'Nombre', cell: (row) => row.name, title: true, sortable: true },
    { id: 'total', header: 'Clases', cell: (row) => row.total, align: 'right', sortable: true },
    {
      id: 'acciones',
      header: 'Acciones',
      cell: (row) => <button type="button">{`Editar a ${row.name}`}</button>,
      actions: true,
    },
  ];
  const base = {
    caption: 'Personas',
    rows,
    rowKey: (row: Row) => row.id,
    columns,
    empty: 'Nadie todavía.',
  };

  it('en computadora es una tabla que se ordena con sus encabezados', async () => {
    stubViewport('wide');
    const user = userEvent.setup();
    const onSort = vi.fn<(sort: DataSort) => void>();
    render(<DataTable {...base} sort={{ column: 'name', direction: 'asc' }} onSort={onSort} />);
    expect(screen.getByRole('table', { name: 'Personas' })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: 'Nombre' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    expect(screen.getByRole('columnheader', { name: 'Clases' })).toHaveAttribute(
      'aria-sort',
      'none',
    );
    expect(screen.getByRole('columnheader', { name: 'Acciones' })).not.toHaveAttribute('aria-sort');
    await user.click(screen.getByRole('button', { name: 'Nombre' }));
    expect(onSort).toHaveBeenLastCalledWith({ column: 'name', direction: 'desc' });
    await user.click(screen.getByRole('button', { name: 'Clases' }));
    expect(onSort).toHaveBeenLastCalledWith({ column: 'total', direction: 'asc' });
  });

  it('un renglón se abre con el teclado o tocándolo, y el botón de adentro no lo abre', async () => {
    stubViewport('wide');
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<DataTable {...base} onOpen={onOpen} selected="b" />);
    screen.getByRole('button', { name: 'Ana' }).focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenLastCalledWith(rows[0]);
    await user.click(screen.getByRole('cell', { name: '5' }));
    expect(onOpen).toHaveBeenLastCalledWith(rows[1]);
    await user.click(screen.getByRole('button', { name: 'Editar a Ana' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('row', { name: /Beto/ })).toHaveAttribute('aria-current', 'true');
  });

  it('en el teléfono se ordena desde Ordenar por, con las mismas columnas que en la tabla', async () => {
    stubViewport('narrow');
    const user = userEvent.setup();
    const onSort = vi.fn<(sort: DataSort) => void>();
    const { rerender } = render(<DataTable {...base} sort={null} onSort={onSort} />);
    const select = screen.getByRole('combobox', { name: 'Ordenar por' });
    // Sin orden todavía no hay nada a lo que darle la vuelta
    expect(select).toHaveDisplayValue('Elige una columna');
    expect(screen.queryByRole('button', { name: /^Cambiar a orden/ })).toBeNull();
    await user.selectOptions(select, 'Clases');
    expect(onSort).toHaveBeenLastCalledWith({ column: 'total', direction: 'asc' });

    rerender(<DataTable {...base} sort={{ column: 'total', direction: 'asc' }} onSort={onSort} />);
    expect(select).toHaveDisplayValue('Clases');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Nombre', 'Clases']);
    const flip = screen.getByRole('button', { name: 'Cambiar a orden descendente' });
    // Dentro de un formulario de filtros no debe enviarlo
    expect(flip).toHaveAttribute('type', 'button');
    // Lleva el borde del campo, no el filete claro del botón
    expect(flip).toHaveClass('border-line-strong');
    expect(flip).not.toHaveClass('border-line');
    await user.click(flip);
    expect(onSort).toHaveBeenLastCalledWith({ column: 'total', direction: 'desc' });
    rerender(<DataTable {...base} sort={{ column: 'total', direction: 'desc' }} onSort={onSort} />);
    await user.click(screen.getByRole('button', { name: 'Cambiar a orden ascendente' }));
    expect(onSort).toHaveBeenLastCalledWith({ column: 'total', direction: 'asc' });
  });

  it('Ordenar por no sale en computadora, ni si la tabla no se ordena, ni sin renglones', () => {
    const query = () => screen.queryByRole('combobox', { name: 'Ordenar por' });
    stubViewport('narrow');
    const { rerender, unmount } = render(<DataTable {...base} />);
    expect(query()).toBeNull();
    rerender(
      <DataTable
        {...base}
        columns={columns.map((column) => ({ ...column, sortable: false }))}
        onSort={vi.fn()}
      />,
    );
    expect(query()).toBeNull();
    rerender(<DataTable {...base} rows={[]} onSort={vi.fn()} />);
    expect(query()).toBeNull();
    unmount();
    stubViewport('wide');
    render(<DataTable {...base} onSort={vi.fn()} />);
    expect(query()).toBeNull();
  });

  it('con minRem manda el ancho de su lugar y no el de la ventana, y sigue a la letra', () => {
    stubViewport('wide');
    let width = 644;
    let resized = (): void => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(onChange: () => void) {
          resized = onChange;
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(0, 0, width, 400),
    );
    const root = document.documentElement;
    root.style.fontSize = '20px';
    try {
      // 644 px con la letra más grande son 32 rem
      const { unmount } = render(<DataTable {...base} minRem={40} />);
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.getByRole('list', { name: 'Personas' })).toBeVisible();
      width = 800;
      act(() => {
        resized();
      });
      expect(screen.getByRole('table', { name: 'Personas' })).toBeVisible();
      // Escondida mide cero y se queda como estaba
      width = 0;
      act(() => {
        resized();
      });
      expect(screen.getByRole('table', { name: 'Personas' })).toBeVisible();
      unmount();
      // La misma caja con la letra de siempre sí alcanza
      root.style.fontSize = '16px';
      width = 644;
      render(<DataTable {...base} minRem={40} />);
      expect(screen.getByRole('table', { name: 'Personas' })).toBeVisible();
      cleanup();
      // Sin pedirlo no se mide nada
      width = 300;
      render(<DataTable {...base} />);
      expect(screen.getByRole('table', { name: 'Personas' })).toBeVisible();
    } finally {
      root.style.fontSize = '';
    }
  });

  it('en el teléfono van tarjetas, y sin renglones lo dice', () => {
    stubViewport('narrow');
    const { rerender } = render(<DataTable {...base} onOpen={vi.fn()} selected="b" />);
    expect(screen.queryByRole('table')).toBeNull();
    // La que está abierta se marca igual que en la tabla
    const [ana, beto] = screen.getAllByRole('listitem');
    expect(ana).not.toHaveAttribute('aria-current');
    expect(beto).toHaveAttribute('aria-current', 'true');
    expect(beto).toHaveClass('border-indicator', 'bg-primary-soft');
    expect(screen.getByRole('list', { name: 'Personas' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ana' })).toBeVisible();
    rerender(<DataTable {...base} rows={[]} />);
    expect(screen.getByText('Nadie todavía.')).toBeVisible();
  });
});

describe('materia, insignia y aro', () => {
  it('cada materia conocida tiene su tono y una nueva siempre recibe el mismo', () => {
    expect(subjectTone('anatomia')).toBe(1);
    expect(subjectTone('anatomia-i')).toBe(1);
    expect(subjectTone('anatomia-ii')).toBe(2);
    expect(subjectTone('bioquimica')).toBe(3);
    expect(subjectTone('biologia-celular')).toBe(4);
    expect(subjectTone('fisiologia')).toBe(5);
    expect(subjectTone('investigacion')).toBe(6);
    expect(subjectTone(null)).toBe(6);
    const fresh = subjectTone('farmacologia');
    expect(subjectTone('farmacologia')).toBe(fresh);
    // El grafito es de lo que no es de una materia
    expect(fresh).toBeLessThan(6);
  });

  it('el mosaico es adorno, así el nombre se lee una sola vez', () => {
    const { container } = render(<SubjectTile tone={3} icon={FlaskConical} size="lg" />);
    const tile = container.firstElementChild;
    expect(tile).toHaveAttribute('aria-hidden', 'true');
    expect(tile).toHaveClass(...SUBJECT_TONE_CLASSES[3].tile.split(' '));
  });

  it('la insignia dice lo que significa', () => {
    render(<VerifiedBadge label="Instructor verificado" />);
    expect(screen.getByRole('img', { name: 'Instructor verificado' })).toBeInTheDocument();
  });

  it('el aro redondea hacia abajo y recorta lo que se pasa', () => {
    const { rerender } = render(<ProgressRing percent={99.6} label="Bioquímica, 99 % visto" />);
    expect(screen.getByRole('img', { name: 'Bioquímica, 99 % visto' })).toBeInTheDocument();
    expect(screen.getByText('99 %')).toBeInTheDocument();
    rerender(<ProgressRing percent={140} label="Listo" />);
    expect(screen.getByText('100 %')).toBeInTheDocument();
    rerender(
      <ProgressRing percent={100} label="Listo">
        <Atom data-testid="centro" />
      </ProgressRing>,
    );
    expect(screen.getByTestId('centro')).toBeInTheDocument();
  });
});

describe('Button', () => {
  it('el claro lleva un borde fino, para que no se pierda sobre el lienzo', () => {
    render(<Button variant="light">Ver clase</Button>);
    expect(screen.getByRole('button', { name: 'Ver clase' })).toHaveClass(
      'border',
      'border-line',
      'bg-surface',
    );
  });
});

describe('Card', () => {
  it('se queda quieta si no se pide que suba, y soft va en pastel plano', () => {
    const { rerender } = render(<Card data-testid="tarjeta">Hola</Card>);
    expect(screen.getByTestId('tarjeta')).not.toHaveClass('card-lift');
    rerender(
      <Card data-testid="tarjeta" tone="soft" lift>
        Hola
      </Card>,
    );
    expect(screen.getByTestId('tarjeta')).toHaveClass('card-lift', 'bg-primary-soft', 'text-fg');
  });
});

describe('FileChooser con zona para soltar', () => {
  const file = (name: string, type: string) => new File(['x'], name, { type });
  const pdf = file('guia.pdf', 'application/pdf');
  const png = file('foto.png', 'image/png');
  const base = {
    id: 'archivo',
    labelledBy: 'archivo-etiqueta',
    accept: 'application/pdf,.pdf',
    fileName: null,
    chooseText: 'Elegir archivo',
    emptyText: 'Ningún archivo',
  };
  const zone = () => screen.getByText('Arrastra aquí tu PDF').parentElement as HTMLElement;
  const drop = (files: File[]) =>
    fireEvent.drop(zone(), { dataTransfer: { files, types: ['Files'] } });

  it('soltar un archivo hace lo mismo que elegirlo', () => {
    const onChoose = vi.fn();
    render(<FileChooser {...base} onChoose={onChoose} dropText="Arrastra aquí tu PDF" />);
    fireEvent.dragEnter(zone(), { dataTransfer: { files: [], types: ['Files'] } });
    expect(zone()).toHaveClass('bg-primary-soft');
    drop([pdf]);
    expect(onChoose).toHaveBeenCalledWith(pdf);
    expect(zone()).not.toHaveClass('bg-primary-soft');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('lo que no es del tipo no entra y lo dice', () => {
    const onChooseMany = vi.fn();
    render(<FileChooser {...base} onChooseMany={onChooseMany} dropText="Arrastra aquí tu PDF" />);
    drop([pdf, png]);
    expect(onChooseMany).toHaveBeenCalledWith([pdf]);
    expect(screen.getByRole('status')).toHaveTextContent('no se agregaron');
    drop([png]);
    expect(onChooseMany).toHaveBeenCalledTimes(1);
  });

  it('donde cabe uno, soltar varios no mete ninguno y lo dice', () => {
    const onChoose = vi.fn();
    render(<FileChooser {...base} onChoose={onChoose} dropText="Arrastra aquí tu PDF" />);
    drop([pdf, file('otra.pdf', 'application/pdf')]);
    drop([pdf, png]);
    expect(onChoose).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Suelta un solo archivo');
    drop([pdf]);
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('deshabilitado no recibe nada, pero tampoco deja que el navegador abra el archivo', () => {
    const onChoose = vi.fn();
    render(<FileChooser {...base} disabled onChoose={onChoose} dropText="Arrastra aquí tu PDF" />);
    const event = createEvent.drop(zone(), { dataTransfer: { files: [pdf], types: ['Files'] } });
    fireEvent(zone(), event);
    expect(event.defaultPrevented).toBe(true);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('sin dropText sigue como siempre, sin zona', () => {
    render(<FileChooser {...base} onChoose={vi.fn()} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Elegir archivo')).toBeVisible();
  });

  it('accept se revisa por extensión, por tipo y por familia', () => {
    expect(matchesAccept({ name: 'A.PDF', type: '' }, '.pdf')).toBe(true);
    expect(matchesAccept(png, 'image/*')).toBe(true);
    expect(matchesAccept(png, 'application/pdf, .docx')).toBe(false);
    expect(matchesAccept(png, '')).toBe(true);
  });
});
