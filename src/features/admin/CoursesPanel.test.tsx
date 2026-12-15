// @vitest-environment jsdom
// Cursos y precios (D2), un panel de Administración. Elegir un curso, quién lo da, el enlace a su contenido, escribir
// precios de clases, unidades y curso completo, la suma sugerida, el mismo precio para todas las clases, guardar todo con
// una confirmación, poner a la venta lo que aún no se vende y las clases de muestra, que no llevan precio. Los montos de
// estas pruebas son valores de prueba
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CourseAdminApi } from '@/data/admin/courses/api';
import type { AdminProduct } from '@/data/admin/courses/courseAdminApi';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { stubViewport } from '@/ui/hooks/stubViewport';

import { CoursesPanel } from './CoursesPanel';
import { fail, fakeApi, ok } from './courseAdminFakeApi';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AT = '2027-03-10T12:00:00.000Z';
const copy = panelsLaneText.courseAdmin.prices;
const owners = panelsLaneText.courseAdmin.instructors;
const show = (api: CourseAdminApi) =>
  render(
    <MemoryRouter>
      <CoursesPanel api={api} />
    </MemoryRouter>,
  );
const subject = (id: string, title: string, patch: object = {}) => ({
  id,
  title,
  status: 'published',
  instructorId: null,
  instructorAlias: null,
  ...patch,
});
const INSTRUCTOR = {
  userId: '11111111-1111-4111-8111-111111111111',
  alias: 'Dra. Pérez',
  email: 'perez@ejemplo.mx',
  subjectCount: 1,
};

const product = (patch: Partial<AdminProduct>): AdminProduct => ({
  productId: 'p-l1',
  kind: 'lesson',
  plan: null,
  targetId: 'l1',
  title: 'Hombro',
  contextTitle: 'Anatomía',
  accessMonths: 6,
  visible: true,
  createdAt: AT,
  prices: [],
  ...patch,
});

const price = (amountMxn: number) => [
  {
    id: `pr-${String(amountMxn)}`,
    amountMxn,
    billing: 'one_time' as const,
    validFrom: AT,
    stripePriceId: null,
  },
];

function anatomyApi(products: AdminProduct[], overrides: Record<string, unknown> = {}) {
  return fakeApi({
    listSubjects: () =>
      Promise.resolve(ok([subject('s1', 'Anatomía'), subject('s2', 'Fisiología')])),
    listProducts: () => Promise.resolve(ok(products)),
    listBlocks: (id: string) =>
      Promise.resolve(
        ok(id === 's1' ? [{ id: 'b1', title: 'Miembro superior', status: 'published' }] : []),
      ),
    listLessons: () =>
      Promise.resolve(
        ok([
          { id: 'l1', title: 'Hombro', status: 'published' },
          { id: 'l2', title: 'Codo', status: 'published' },
        ]),
      ),
    ...overrides,
  });
}

const priceBox = (name: string) =>
  screen.findByRole('textbox', { name: `Precio de ${name}, en pesos con IVA` });

describe('CoursesPanel', () => {
  it('abre el curso al que le faltan precios y lo muestra con curso completo, unidad y clases', async () => {
    const api = anatomyApi([
      product({ prices: price(1.5) }),
      product({ productId: 'p-l2', targetId: 'l2', title: 'Codo' }),
    ]);
    show(api);
    const courses = await screen.findByRole('navigation', { name: 'Cursos' });
    // Anatomía cuenta curso completo, unidad y Codo. Fisiología no tiene unidades, solo le falta el curso completo
    expect(within(courses).getByText('Faltan 3 precios')).toBeInTheDocument();
    expect(within(courses).getByText('Falta 1 precio')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Anatomía', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('1 unidad · 2 clases')).toBeInTheDocument();
    expect(await priceBox('Hombro')).toHaveValue('1.50');
    expect(await priceBox('Codo')).toHaveValue('');
    expect(await priceBox('Curso completo')).toHaveValue('');
    expect(screen.getAllByText('Todavía no se vende')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Sin cambios por guardar' })).toBeDisabled();
  });

  it('el mismo precio para cada clase, la suma para la unidad y el curso, y una sola confirmación', async () => {
    const api = anatomyApi([
      product({ prices: price(1.5) }),
      product({ productId: 'p-l2', targetId: 'l2', title: 'Codo' }),
    ]);
    const user = userEvent.setup();
    show(api);
    await user.type(
      await screen.findByRole('textbox', { name: 'Precio de cada clase, con IVA' }),
      '2',
    );
    // Primero solo llena la clase vacía, sin pisar el precio que ya tenía Hombro
    await user.click(screen.getByRole('button', { name: 'Poner en la clase sin precio' }));
    expect(await priceBox('Codo')).toHaveValue('2');
    expect(await priceBox('Hombro')).not.toHaveValue('2');
    await user.click(screen.getByRole('button', { name: 'Cambiar el precio de las 2 clases' }));
    expect(await priceBox('Hombro')).toHaveValue('2');
    expect(screen.getByText('Antes 1.50 MXN')).toBeInTheDocument();
    expect(screen.getAllByText('Suma de sus clases 4 MXN')).toHaveLength(2);
    await user.click(
      screen.getByRole('button', { name: 'Usar la suma de las clases en Miembro superior' }),
    );
    expect(await priceBox('Miembro superior')).toHaveValue('4');
    await user.type(await priceBox('Curso completo'), '3.5');

    await user.click(screen.getByRole('button', { name: 'Guardar 4 precios' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Guardar precios' });
    expect(within(confirm).getByText(/Vas a guardar 4 precios de Anatomía/)).toBeInTheDocument();
    expect(within(confirm).getByText('1.50 MXN → 2 MXN')).toBeInTheDocument();
    expect(within(confirm).getByText('Nuevo, 3.50 MXN')).toBeInTheDocument();
    // Avisa lo incoherente y lo que se pone a la venta por primera vez
    expect(
      within(confirm).getByText('Cuesta menos que Miembro superior, que vale 4 MXN'),
    ).toBeInTheDocument();
    expect(within(confirm).getAllByText('Se pone a la venta')).toHaveLength(2);
    expect(
      within(confirm).getByText(/2 renglones se ponen a la venta por primera vez/),
    ).toBeInTheDocument();
    expect(api.setProductPrice).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole('button', { name: 'Sí, guardar' }));

    expect(await screen.findByText('Quedaron guardados 4 precios.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver la tienda como alumno' })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(api.setProductPrice).toHaveBeenCalledTimes(4);
    expect(api.setProductPrice).toHaveBeenCalledWith({
      productId: 'p-l1',
      amountMxn: 2,
      billing: 'one_time',
      stripePriceId: null,
    });
    // La unidad y el curso aún no se vendían. Se ponen a la venta con los meses de las clases y se muestran
    expect(api.createProduct).toHaveBeenCalledWith({
      kind: 'block',
      targetId: 'b1',
      accessMonths: 6,
    });
    expect(api.createProduct).toHaveBeenCalledWith({
      kind: 'subject',
      targetId: 's1',
      accessMonths: 6,
    });
    expect(api.updateProduct).toHaveBeenCalledTimes(2);
    expect(api.updateProduct).toHaveBeenCalledWith(
      expect.objectContaining({ accessMonths: 6, visible: true }),
    );
  });

  it('un monto ilegible no se guarda y se marca', async () => {
    const api = anatomyApi([product({})]);
    const user = userEvent.setup();
    show(api);
    await user.type(await priceBox('Hombro'), 'diez');
    await user.click(screen.getByRole('button', { name: 'Deshacer cambios' }));
    expect(await priceBox('Hombro')).toHaveValue('');
    await user.type(await priceBox('Codo'), '0');
    await user.type(await priceBox('Hombro'), '3');
    await user.click(screen.getByRole('button', { name: 'Guardar 1 precio' }));
    expect(await screen.findByText(/Corrige los montos marcados/)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.setProductPrice).not.toHaveBeenCalled();
  });

  it('si el servidor falla a la mitad dice cuántos quedaron', async () => {
    let calls = 0;
    const api = anatomyApi(
      [product({}), product({ productId: 'p-l2', targetId: 'l2', title: 'Codo' })],
      {
        setProductPrice: () => {
          calls += 1;
          return Promise.resolve(calls === 1 ? ok('x') : fail('network'));
        },
      },
    );
    const user = userEvent.setup();
    show(api);
    await user.type(await priceBox('Hombro'), '3');
    await user.type(await priceBox('Codo'), '4');
    await user.click(screen.getByRole('button', { name: 'Guardar 2 precios' }));
    await user.click(await screen.findByRole('button', { name: 'Sí, guardar' }));
    expect(await screen.findByText(/Se guardaron 1 de 2/)).toBeInTheDocument();
  });

  it('lo escondido sin precio se pone a la venta con sus meses, lo escondido con precio sigue escondido', async () => {
    // Así nacía todo lo creado con la pantalla anterior, escondido y sin precio
    const api = anatomyApi([
      product({ visible: false, accessMonths: 3 }),
      product({
        productId: 'p-l2',
        targetId: 'l2',
        title: 'Codo',
        visible: false,
        prices: price(5),
      }),
    ]);
    const user = userEvent.setup();
    show(api);
    await user.type(await priceBox('Hombro'), '2');
    await user.clear(await priceBox('Codo'));
    await user.type(await priceBox('Codo'), '6');
    await user.click(screen.getByRole('button', { name: 'Guardar 2 precios' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Guardar precios' });
    expect(within(confirm).getByText('Se pone a la venta')).toBeInTheDocument();
    expect(within(confirm).getByText(/Sigue escondido de la tienda/)).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Sí, guardar' }));
    expect(await screen.findByText('Quedaron guardados 2 precios.')).toBeInTheDocument();
    expect(api.createProduct).not.toHaveBeenCalled();
    expect(api.updateProduct).toHaveBeenCalledTimes(1);
    expect(api.updateProduct).toHaveBeenCalledWith({
      productId: 'p-l1',
      accessMonths: 3,
      visible: true,
    });
  });

  it('el buscador sugiere mientras se escribe y lleva a la clase de otro curso', async () => {
    const api = anatomyApi(
      [
        product({ prices: price(1.5) }),
        product({
          productId: 'p-f',
          targetId: 'f1',
          title: 'Potencial de acción',
          contextTitle: 'Fisiología',
          prices: price(2),
        }),
      ],
      {
        listBlocks: (id: string) =>
          Promise.resolve(
            ok(
              id === 's2'
                ? [{ id: 'fb', title: 'Neurofisiología', status: 'published' }]
                : [{ id: 'b1', title: 'Miembro superior', status: 'published' }],
            ),
          ),
        listLessons: (id: string) =>
          Promise.resolve(
            ok(
              id === 'fb'
                ? [{ id: 'f1', title: 'Potencial de acción', status: 'published' }]
                : [{ id: 'l1', title: 'Hombro', status: 'published' }],
            ),
          ),
      },
    );
    const user = userEvent.setup();
    show(api);
    expect(await screen.findByRole('heading', { name: 'Anatomía', level: 2 })).toBeInTheDocument();
    const search = await screen.findByRole('combobox', { name: 'Buscar un curso, unidad o clase' });
    await user.type(search, 'potenc');
    const options = await screen.findAllByRole('option');
    expect(options[0]).toHaveTextContent('Potencial de acción');
    expect(options[0]).toHaveTextContent('Clase de Fisiología');
    await user.keyboard('{Enter}');
    expect(
      await screen.findByRole('heading', { name: 'Fisiología', level: 2 }),
    ).toBeInTheDocument();
    await waitFor(async () => {
      expect(await priceBox('Potencial de acción')).toHaveFocus();
    });
  });

  it('Meses y visibilidad guarda meses y visibilidad, rechaza meses fuera de rango y muestra la historia', async () => {
    const api = anatomyApi([product({ prices: price(1.5), visible: false })], {
      listPriceHistory: () =>
        Promise.resolve(
          ok([
            {
              id: 'a',
              amountMxn: 1.5,
              billing: 'one_time',
              stripePriceId: null,
              validFrom: AT,
              createdBy: null,
              isCurrent: true,
            },
          ]),
        ),
    });
    const user = userEvent.setup();
    show(api);
    expect(await screen.findByText('Escondido de la tienda')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: copy.settingsFor('Hombro') }));
    const settings = await screen.findByRole('region', { name: copy.settingsFor('Hombro') });
    const months = within(settings).getByLabelText('Meses de acceso');
    await user.clear(months);
    await user.type(months, '40');
    await user.click(within(settings).getByRole('button', { name: 'Guardar ajustes' }));
    expect(await within(settings).findByText('Escribe un número de 1 a 36.')).toBeInTheDocument();
    expect(api.updateProduct).not.toHaveBeenCalled();
    await user.clear(months);
    await user.type(months, '12');
    await user.click(within(settings).getByLabelText('Mostrar en la tienda'));
    await user.click(within(settings).getByRole('button', { name: 'Guardar ajustes' }));
    await waitFor(() => {
      expect(api.updateProduct).toHaveBeenCalledWith({
        productId: 'p-l1',
        accessMonths: 12,
        visible: true,
      });
    });
    const history = within(settings).getByRole('region', { name: 'Historia de precios' });
    expect(await within(history).findByText('Vigente')).toBeInTheDocument();
    expect(within(history).getByText(/1.50 MXN/)).toBeInTheDocument();
    await user.click(within(settings).getByRole('button', { name: copy.closeSettings }));
    expect(screen.queryByRole('region', { name: copy.settingsFor('Hombro') })).toBeNull();
  });

  it('dice la falla de la lista y la reintenta', async () => {
    let calls = 0;
    const api = anatomyApi([], {
      listProducts: () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? fail('network') : ok([]));
      },
    });
    const user = userEvent.setup();
    show(api);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Intentar de nuevo' }));
    expect(await screen.findByRole('heading', { name: 'Anatomía', level: 2 })).toBeInTheDocument();
  });

  it('el curso enlaza a su contenido y dice cómo nace un curso nuevo', async () => {
    show(anatomyApi([]));
    expect(
      await screen.findByRole('link', {
        name: panelsLaneText.courseAdmin.editContentFor('Anatomía'),
      }),
    ).toHaveAttribute('href', panelsLaneText.instructor.subjectPath('s1'));
    expect(screen.getByText(copy.newCourse)).toBeInTheDocument();
  });

  it('sin cursos lo dice, sin hoja de precios', async () => {
    show(fakeApi());
    expect(await screen.findByText(copy.coursesEmpty)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('asigna al instructor en la hoja del curso sin volver a leer el catálogo ni borrar lo tecleado', async () => {
    const api = anatomyApi([product({})], {
      listInstructors: () => Promise.resolve(ok([INSTRUCTOR])),
    });
    const user = userEvent.setup();
    show(api);
    await user.type(await priceBox('Hombro'), '3');
    await user.selectOptions(
      screen.getByLabelText(owners.ownerLabelFor('Anatomía')),
      INSTRUCTOR.userId,
    );
    await user.click(screen.getByRole('button', { name: owners.assignFor('Anatomía') }));
    expect(await screen.findByText(owners.assigned)).toBeInTheDocument();
    expect(api.assignSubjectInstructor).toHaveBeenCalledWith('s1', INSTRUCTOR.userId);
    expect(await priceBox('Hombro')).toHaveValue('3');
    expect(api.listSubjects).toHaveBeenCalledTimes(1);
    // Al ir a otro curso y volver sigue el instructor recién asignado
    const courses = screen.getByRole('navigation', { name: copy.coursesTitle });
    await user.click(within(courses).getByRole('button', { name: /Fisiología/ }));
    expect(screen.getByLabelText(owners.ownerLabelFor('Fisiología'))).toHaveValue('');
    await user.click(within(courses).getByRole('button', { name: /Anatomía/ }));
    expect(screen.getByLabelText(owners.ownerLabelFor('Anatomía'))).toHaveValue(INSTRUCTOR.userId);
  });

  it('al regresar al panel vuelve a leer los instructores, por si en Personas se nombró a alguien', async () => {
    const api = anatomyApi([product({})]);
    const board = (visit: number) => (
      <MemoryRouter>
        <CardNestingContext value={{ title: 'Cursos y precios', visit }}>
          <CoursesPanel api={api} />
        </CardNestingContext>
      </MemoryRouter>
    );
    const user = userEvent.setup();
    const { rerender } = render(board(1));
    await user.type(await priceBox('Hombro'), '3');
    expect(screen.getByText(owners.listEmpty)).toBeInTheDocument();
    api.listInstructors.mockResolvedValue(ok([INSTRUCTOR]));
    rerender(board(2));
    expect(await screen.findByRole('option', { name: 'Dra. Pérez' })).toBeInTheDocument();
    expect(api.listInstructors).toHaveBeenCalledTimes(2);
    // Lo demás no se vuelve a leer y lo tecleado sigue ahí
    expect(api.listSubjects).toHaveBeenCalledTimes(1);
    expect(await priceBox('Hombro')).toHaveValue('3');
    // Dentro de un panel el título del curso baja un nivel
    expect(screen.getByRole('heading', { name: 'Anatomía', level: 3 })).toBeInTheDocument();
  });

  it('si la lista de instructores falla, dice quién da el curso y deja intentarlo otra vez', async () => {
    const api = anatomyApi([], {
      listSubjects: () =>
        Promise.resolve(
          ok([
            subject('s1', 'Anatomía', {
              instructorId: INSTRUCTOR.userId,
              instructorAlias: INSTRUCTOR.alias,
            }),
          ]),
        ),
      listInstructors: vi
        .fn()
        .mockResolvedValueOnce(fail('network'))
        .mockResolvedValue(ok([INSTRUCTOR])),
    });
    const user = userEvent.setup();
    show(api);
    expect(await screen.findByText(owners.current('Dra. Pérez'))).toBeInTheDocument();
    expect(screen.queryByText(owners.listEmpty)).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: panelsLaneText.courseAdmin.retry }));
    expect(
      await screen.findByRole('combobox', { name: owners.ownerLabelFor('Anatomía') }),
    ).toHaveValue(INSTRUCTOR.userId);
  });

  it('una clase de muestra lo dice, no cuenta como precio faltante y el mismo precio no la toca', async () => {
    const api = anatomyApi([], {
      listLessons: () =>
        Promise.resolve(
          ok([
            { id: 'l1', title: 'Hombro', status: 'published', isFreeSample: true },
            { id: 'l2', title: 'Codo', status: 'published', isFreeSample: false },
          ]),
        ),
    });
    const user = userEvent.setup();
    show(api);
    const courses = await screen.findByRole('navigation', { name: copy.coursesTitle });
    // Curso completo, unidad y Codo. Hombro es de muestra
    expect(within(courses).getByText(copy.status.missing(3))).toBeInTheDocument();
    expect(screen.getByText(copy.counts(1, 2))).toBeInTheDocument();
    const sample = screen.getByRole('rowheader', { name: /Hombro/ });
    expect(sample).toHaveTextContent(copy.freeSample);
    expect(sample).not.toHaveTextContent(copy.notSold);
    await user.type(screen.getByRole('textbox', { name: copy.sameLabel }), '2');
    await user.click(screen.getByRole('button', { name: copy.sameApply(1) }));
    expect(await priceBox('Codo')).toHaveValue('2');
    expect(await priceBox('Hombro')).toHaveValue('');
    // La suma que se propone es solo la de las clases que se venden
    expect(screen.getAllByText(/^Suma de sus clases 2 MXN/)).toHaveLength(2);
  });
});
