// @vitest-environment jsdom
// Mis cursos. Avance, vencimiento con aviso a 30 días, pagos en espera, vacío y fallos
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import type { ExpiredAccess, MyOrder } from '@/data/catalog/myCourses';
import { examLaneText } from '@/i18n/lanes/exam';
import { TWO_SUBJECTS } from '@/features/catalog/testCatalog';
import { recordLocalWatch } from '@/features/video/localWatch';
import { t } from '@/i18n/es-MX';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { myCoursesText } from '@/i18n/lanes/myCourses';
import { shellNavText } from '@/i18n/lanes/shellNav';
import type { LoadUnitGrades } from './loaders';
import { MyCoursesScreen, type MyCoursesScreenProps } from './MyCoursesScreen';
import { CATALOG, IDS, myCourses, NOW } from './testFixtures';

afterEach(() => {
  cleanup();
  localStorage.clear();
  usePreferences.setState(DEFAULT_PREFERENCES);
  useCloud.getState().set({ status: 'off' });
});

const text = contentLaneText.myCourses;
const courses = (endsAt?: string) => () =>
  Promise.resolve({ ok: true as const, courses: myCourses(endsAt) });
const orders = (list: MyOrder[]) => () => Promise.resolve({ ok: true as const, orders: list });
const order = (patch: Partial<MyOrder> = {}): MyOrder => ({
  id: IDS.order,
  productId: IDS.blockProduct,
  kind: 'block',
  title: 'Bloque uno',
  listPriceMxn: 1,
  creditsAppliedMxn: 0,
  chargedMxn: 1,
  method: 'oxxo',
  status: 'pending',
  createdAt: '2027-01-14T12:00:00Z',
  paidAt: null,
  expiresAt: '2027-01-20T12:00:00Z',
  ...patch,
});

const renderMine = (props: MyCoursesScreenProps = {}) =>
  render(
    <MemoryRouter initialEntries={[contentLaneText.paths.myCourses]}>
      <MyCoursesScreen
        loadCourseLessons={courses()}
        loadOrders={orders([])}
        loadCatalog={() => Promise.resolve({ ok: false as const, reason: 'failed' as const })}
        loadAccess={() => Promise.resolve({ ok: false as const, reason: 'failed' as const })}
        loadExpiredAccess={() => Promise.resolve({ ok: true as const, expired: [] })}
        loadUnitGrades={() => Promise.resolve({ ok: false as const, reason: 'failed' as const })}
        supportEnabled={false}
        removedEnabled={false}
        now={() => NOW}
        {...props}
      />
    </MemoryRouter>,
  );

/** La tabla Tus clases. En jsdom no hay matchMedia, así que sale como en el teléfono */
const lessons = () => within(screen.getByRole('region', { name: myCoursesText.lessons.title }));

/** Abre Más opciones de un curso y devuelve su menú */
const openMore = async (course = 'Materia de prueba') => {
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('button', { name: myCoursesText.card.moreOptionsFor(course) }),
  );
  return within(await screen.findByRole('menu'));
};

describe('Mis cursos', () => {
  it('un curso eliminado se conserva con su marca y no ofrece comprarlo otra vez', async () => {
    renderMine({
      loadCourseLessons: courses('2027-01-20T12:00:00Z'),
      removedEnabled: true,
      loadRemovedCourses: () => Promise.resolve(new Set([IDS.subject])),
    });
    const card = within(await screen.findByRole('region', { name: 'Materia de prueba' }));
    expect(card.getByText(courseDeletionText.student.badge)).toBeVisible();
    expect(card.getByText(text.soonBadge)).toBeVisible();
    expect(card.queryByText(text.buyAgainWhenExpired)).toBeNull();
    expect(card.queryByRole('link', { name: text.seeCourseFor('Materia de prueba') })).toBeNull();
    expect(lessons().getByRole('link', { name: 'Clase uno' })).toBeVisible();
    // Tampoco lleva a su página, que ya no existe
    const menu = await openMore();
    expect(menu.queryByRole('menuitem', { name: text.seeCourse })).toBeNull();
  });

  it('la marca no se pide con la bandera apagada, y si falla los cursos se ven igual', async () => {
    const loadRemovedCourses = vi.fn(() => Promise.reject(new Error('red')));
    renderMine({ loadRemovedCourses });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(loadRemovedCourses).not.toHaveBeenCalled();
    cleanup();
    renderMine({ loadRemovedCourses, removedEnabled: true });
    expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
    expect(screen.queryByText(courseDeletionText.student.badge)).toBeNull();
  });

  it('una tarjeta por curso con el anillo de avance, sus clases en la tabla y el vencimiento', async () => {
    renderMine();
    expect(screen.getByRole('status')).toHaveTextContent(text.loading);
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(lessons().getByRole('link', { name: 'Clase uno' })).toHaveAttribute(
      'href',
      `/clase/${IDS.lesson1}`,
    );
    expect(lessons().getByRole('link', { name: 'Clase dos' })).toBeVisible();
    // El avance se reparte entre las clases que tiene. 50 % de una de dos es 25 %. Sin catálogo no se sabe si tiene
    // el curso entero, así que el anillo dice que es de lo comprado
    expect(
      within(subject).getByRole('img', { name: text.ringLabelOwned('Materia de prueba', 25) }),
    ).toBeVisible();
    expect(within(subject).getByText(text.ringBottomOwned)).toBeInTheDocument();
    expect(subject).toHaveTextContent('Tienes acceso a 2 clases. Vence el 9 de diciembre de 2027.');
    expect(screen.queryByText(text.soonBadge)).toBeNull();
    // Las compras son la otra pestaña de Mis cursos
    const tabs = screen.getByRole('navigation', { name: shellNavText.myCoursesTabs.label });
    expect(
      within(tabs).getByRole('link', { name: shellNavText.myCoursesTabs.courses }),
    ).toHaveAttribute('aria-current', 'page');
    const purchases = within(tabs).getByRole('link', {
      name: shellNavText.myCoursesTabs.purchases,
    });
    expect(purchases).toHaveAttribute('href', '/cuenta/compras');
    expect(purchases).not.toHaveAttribute('aria-current');
  });

  it('Más opciones, junto a las pestañas, lleva a la tienda y a pedir una devolución', async () => {
    const user = userEvent.setup();
    renderMine();
    await user.click(await screen.findByRole('button', { name: myCoursesText.moreOptions }));
    const menu = within(await screen.findByRole('menu'));
    expect(menu.getByRole('menuitem', { name: text.moreCourses })).toHaveAttribute(
      'href',
      '/cursos',
    );
    // Las devoluciones se piden en Mis compras
    expect(menu.getByRole('menuitem', { name: text.refundsLink })).toHaveAttribute(
      'href',
      '/cuenta/compras',
    );
  });

  /** Un catálogo con el curso de prueba y estas clases publicadas en su única unidad */
  const catalogWith = (ids: readonly string[]) => () =>
    Promise.resolve({
      ok: true as const,
      catalog: {
        subjects: [
          {
            id: IDS.subject,
            slug: 'materia-de-prueba',
            title: 'Materia de prueba',
            description: '',
            position: 0,
            offer: null,
            blocks: [
              {
                id: IDS.block1,
                subjectId: IDS.subject,
                slug: 'bloque-uno',
                title: 'Bloque uno',
                description: '',
                position: 0,
                offer: null,
                lessons: ids.map((id) => ({
                  id,
                  blockId: IDS.block1,
                  title: id,
                  description: '',
                  durationSeconds: null,
                  position: 0,
                  isFreeSample: false,
                  offer: null,
                })),
              },
            ],
          },
        ],
      },
    });

  it('con una parte del curso dice cuántas clases tiene y cuenta el avance sobre lo comprado', async () => {
    renderMine({ loadCatalog: catalogWith(['a', 'b', 'c', 'd']) });
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(subject).toHaveTextContent('Tienes acceso a 2 de 4 clases. Vence el 9 de diciembre');
    // 50 % de una de las dos clases compradas es 25 %. Antes se repartía entre las cuatro y daba 13 %
    expect(
      within(subject).getByRole('img', { name: text.ringLabelOwned('Materia de prueba', 25) }),
    ).toBeVisible();
    expect(within(subject).getByText(text.ringBottomOwned)).toBeInTheDocument();
    expect(within(subject).queryByText(text.ringBottom)).toBeNull();
  });

  it('quien compró solo una unidad llega al 100 % al ver todas sus clases', async () => {
    const data = myCourses();
    for (const lesson of data.subjects[0]?.blocks[0]?.lessons ?? []) lesson.watchedPercent = 100;
    renderMine({
      loadCourseLessons: () => Promise.resolve({ ok: true as const, courses: data }),
      loadCatalog: catalogWith(['a', 'b', 'c', 'd', 'e', 'f']),
    });
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(
      within(subject).getByRole('img', { name: text.ringLabelOwned('Materia de prueba', 100) }),
    ).toBeVisible();
  });

  it('con el curso entero el anillo dice que el avance es del curso', async () => {
    renderMine({ loadCatalog: catalogWith([IDS.lesson1, IDS.lesson2]) });
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(subject).toHaveTextContent('Tienes acceso a 2 de 2 clases. Vence el 9 de diciembre');
    expect(
      within(subject).getByRole('img', { name: text.ringLabel('Materia de prueba', 25) }),
    ).toBeVisible();
    expect(within(subject).getByText(text.ringBottom)).toBeInTheDocument();
    expect(within(subject).queryByText(text.ringBottomOwned)).toBeNull();
  });

  it('avisa cuando faltan 30 días o menos', async () => {
    // 20 días después de NOW
    renderMine({ loadCourseLessons: courses('2027-02-04T12:00:00Z') });
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent(text.soonBadge);
    expect(note).toHaveTextContent('Tu acceso vence en 20 días, el 4 de febrero de 2027');
  });

  it('con 31 días todavía no avisa', async () => {
    renderMine({ loadCourseLessons: courses('2027-02-15T12:00:00Z') });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('pagos en espera arriba, con forma de pago, fecha límite y enlace a la orden', async () => {
    renderMine({ loadOrders: orders([order(), order({ id: 'x', status: 'paid' })]) });
    const section = await screen.findByRole('region', { name: text.pendingTitle });
    expect(within(section).getAllByRole('listitem')).toHaveLength(1);
    expect(section).toHaveTextContent('Bloque uno');
    expect(section).toHaveTextContent(t.lanes.commerce.purchase.methods.oxxo.label);
    expect(section).toHaveTextContent('Paga antes del 20 de enero de 2027');
    expect(
      within(section).getByRole('link', { name: text.pendingSeeStatusFor('Bloque uno') }),
    ).toHaveAttribute('href', `/compra/resultado?orden=${IDS.order}`);
  });

  it('con el enlace guardado, el pago en espera trae el botón que abre la ficha en otra pestaña', async () => {
    const loadPaymentInstructions = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        instructions: [
          {
            orderId: IDS.order,
            kind: 'oxxo' as const,
            url: 'https://payments.stripe.com/oxxo/voucher/prueba',
            expiresAt: null,
          },
        ],
      }),
    );
    renderMine({ loadOrders: orders([order()]), loadPaymentInstructions });
    const section = await screen.findByRole('region', { name: text.pendingTitle });
    const slip = within(section).getByRole('link', {
      name: new RegExp(t.lanes.commerce.result.openSlip.oxxo),
    });
    expect(slip).toHaveAttribute('href', 'https://payments.stripe.com/oxxo/voucher/prueba');
    expect(slip).toHaveAttribute('target', '_blank');
    expect(slip).toHaveAttribute('rel', 'noopener noreferrer');
    expect(section).not.toHaveTextContent(text.pendingNoSlip);
    expect(loadPaymentInstructions).toHaveBeenCalledTimes(1);
  });

  it('sin enlace guardado no promete mostrar cómo pagar, dice dónde están los datos', async () => {
    renderMine({
      loadOrders: orders([order()]),
      loadPaymentInstructions: () => Promise.resolve({ ok: true as const, instructions: [] }),
    });
    const section = await screen.findByRole('region', { name: text.pendingTitle });
    expect(section).toHaveTextContent(text.pendingNoSlip);
    expect(section).not.toHaveTextContent(/cómo pagar/i);
    expect(
      within(section).queryByRole('link', {
        name: new RegExp(t.lanes.commerce.result.openSlip.oxxo),
      }),
    ).toBeNull();
    expect(within(section).getByRole('link', { name: /Ver estado del pago/ })).toBeVisible();
  });

  it('si falla la lectura de la ficha el pago en espera se ve igual, y sin pagos en espera no se pide', async () => {
    renderMine({
      loadOrders: orders([order()]),
      loadPaymentInstructions: () => Promise.reject(new Error('sin red')),
    });
    expect(await screen.findByRole('region', { name: text.pendingTitle })).toHaveTextContent(
      text.pendingNoSlip,
    );
    cleanup();
    const loadPaymentInstructions = vi.fn(() =>
      Promise.resolve({ ok: true as const, instructions: [] }),
    );
    renderMine({ loadOrders: orders([order({ status: 'paid' })]), loadPaymentInstructions });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(loadPaymentInstructions).not.toHaveBeenCalled();
  });

  it('una ficha de Mercado Pago vencida o sin pagos en espera no muestra la sección', async () => {
    renderMine({
      loadOrders: orders([order({ method: 'mercadopago', expiresAt: '2027-01-10T12:00:00Z' })]),
    });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByText(text.pendingTitle)).toBeNull();
  });

  it('una transferencia SPEI de Stripe sigue en espera después de su fecha guardada, sin decir una fecha pasada', async () => {
    // La transferencia guarda el fin de la sesión, un día después de abrirla, pero su CLABE no vence
    renderMine({
      loadOrders: orders([order({ method: 'spei', expiresAt: '2027-01-10T12:00:00Z' })]),
    });
    const section = await screen.findByRole('region', { name: text.pendingTitle });
    expect(within(section).getAllByRole('listitem')).toHaveLength(1);
    expect(section).toHaveTextContent(t.lanes.commerce.purchase.methods.spei.label);
    expect(section).not.toHaveTextContent('Paga antes del');
  });

  it('un pago que se quedó a medias, con tarjeta o con Mercado Pago sin ficha, no sale como pago en espera', async () => {
    renderMine({
      loadOrders: orders([
        order({ method: 'card' }),
        // La preferencia de Mercado Pago que nadie pagó vence a los 60 minutos de abrirse
        order({ id: 'x', method: 'mercadopago', expiresAt: '2027-01-14T13:00:00Z' }),
        order({ id: 'y', method: null, expiresAt: null }),
      ]),
      now: () => new Date('2027-01-14T12:10:00Z'),
    });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByText(text.pendingTitle)).toBeNull();
  });

  it('una ficha sacada en Mercado Pago sí sale como pago en espera', async () => {
    renderMine({ loadOrders: orders([order({ method: 'mercadopago' })]) });
    const section = await screen.findByRole('region', { name: text.pendingTitle });
    expect(within(section).getAllByRole('listitem')).toHaveLength(1);
  });

  it('si fallan los pagos, los cursos se ven igual', async () => {
    renderMine({ loadOrders: () => Promise.resolve({ ok: false, reason: 'failed' }) });
    expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
  });

  it('a quien da cursos y no ha comprado ninguno le ofrece primero su panel', async () => {
    usePreferences.setState({ role: 'instructor' });
    renderMine({
      loadCourseLessons: () => Promise.resolve({ ok: true, courses: { subjects: [] } }),
    });
    expect(await screen.findByText(myCoursesText.teacher.title)).toBeVisible();
    const panel = screen.getByRole('link', { name: myCoursesText.teacher.toPanel });
    const store = screen.getByRole('link', { name: text.goToStore });
    expect(panel).toHaveAttribute('href', '/instructor');
    expect(store).toHaveAttribute('href', '/cursos');
    // La tienda queda de segunda
    expect(panel.compareDocumentPosition(store)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.queryByText(text.emptyTitle)).toBeNull();
  });

  it('sin cursos invita a la tienda', async () => {
    renderMine({
      loadCourseLessons: () => Promise.resolve({ ok: true, courses: { subjects: [] } }),
    });
    expect(await screen.findByText(text.emptyTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.goToStore })).toHaveAttribute('href', '/cursos');
    expect(screen.queryByRole('link', { name: myCoursesText.teacher.toPanel })).toBeNull();
    // Quien ya pagó y no ve lo suyo tiene a dónde ir
    const empty = screen.getAllByRole('link', { name: text.missingPurchases });
    expect(empty).toHaveLength(2);
    for (const link of empty) expect(link).toHaveAttribute('href', '/cuenta/compras');
    expect(screen.getByRole('link', { name: text.missingHelp })).toHaveAttribute('href', '/ayuda');
  });

  it('Recomendados para ti va al final, solo con lo que no tiene, y si el catálogo falla no sale', async () => {
    renderMine({ loadCatalog: () => Promise.resolve({ ok: true, catalog: TWO_SUBJECTS }) });
    const recommended = await screen.findByRole('region', { name: text.recommended.title });
    const cards = within(recommended).getAllByRole('article');
    expect(cards).toHaveLength(1);
    expect(cards[0]).toHaveAccessibleName('Alfa del corazón');
    expect(
      within(recommended).getByRole('link', { name: /Ver curso.*Alfa del corazón/ }),
    ).toHaveAttribute('href', '/cursos/otra-materia/alfa');
    expect(within(recommended).getByRole('link', { name: /Ver todos los cursos/ })).toHaveAttribute(
      'href',
      '/cursos',
    );
    cleanup();
    renderMine();
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByRole('region', { name: text.recommended.title })).toBeNull();
  });

  it('en otro dispositivo manda a Configuración, Dispositivos', async () => {
    renderMine({ loadCourseLessons: () => Promise.resolve({ ok: false, reason: 'device' }) });
    expect(await screen.findByText(text.deviceTitle)).toBeVisible();
    expect(screen.getByRole('link', { name: text.devicesLink })).toHaveAttribute(
      'href',
      '/acceso/dispositivos',
    );
  });

  it('un fallo reintenta', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce({ ok: true, courses: myCourses() });
    renderMine({ loadCourseLessons: load });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.errorTitle);
    fireEvent.click(within(alert).getByRole('button'));
    expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
  });
});

describe('Agendar asesoría (G3)', () => {
  const link = {
    subjectId: IDS.subject as string,
    subjectTitle: 'Materia de prueba',
    instructorName: 'Profesora de prueba',
    url: 'https://citas.ejemplo.mx/profesora',
  };
  const links = (list: (typeof link)[]) => () =>
    Promise.resolve({ ok: true as const, links: list });

  it('con la bandera prendida y una dirección, el botón abre la página de citas en otra pestaña', async () => {
    renderMine({ bookingEnabled: true, loadBookingLinks: links([link]) });
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    const button = within(subject).getByRole('link', {
      name: /Agendar asesoría con Profesora de prueba/,
    });
    expect(button).toHaveAttribute('href', 'https://citas.ejemplo.mx/profesora');
    expect(button).toHaveAttribute('target', '_blank');
    expect(button).toHaveAttribute('rel', 'noopener noreferrer');
    expect(button).toHaveTextContent(contentLaneText.booking.button);
  });

  it('sin dirección para la materia, el botón no aparece', async () => {
    renderMine({ bookingEnabled: true, loadBookingLinks: links([]) });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByText(contentLaneText.booking.button)).toBeNull();
  });

  it('una dirección de otra materia no sale en esta', async () => {
    renderMine({
      bookingEnabled: true,
      loadBookingLinks: links([{ ...link, subjectId: '99999999-9999-4999-8999-999999999999' }]),
    });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(screen.queryByText(contentLaneText.booking.button)).toBeNull();
  });

  it('con la bandera apagada no pide nada y no pinta el botón', async () => {
    const load = vi.fn(links([link]));
    renderMine({ bookingEnabled: false, loadBookingLinks: load });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByText(contentLaneText.booking.button)).toBeNull();
  });

  it('si fallan las asesorías, los cursos se ven igual', async () => {
    renderMine({
      bookingEnabled: true,
      loadBookingLinks: () => Promise.resolve({ ok: false, reason: 'failed' }),
    });
    expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
    expect(screen.queryByText(contentLaneText.booking.button)).toBeNull();
  });
});

describe('Mis cursos, continuar y primer vencimiento', () => {
  it('ofrece continuar en la primera clase con avance menor a 100 %', async () => {
    renderMine();
    const link = await screen.findByRole('link', {
      name: text.continueFor('Materia de prueba'),
    });
    expect(link).toHaveAttribute('href', `/clase/${IDS.lesson1}`);
  });

  it('una clase vista al 90 % o marcada a mano sale como vista, con el umbral del temario', async () => {
    const data = myCourses();
    const owned = data.subjects[0]?.blocks[0]?.lessons ?? [];
    if (owned[0]) owned[0].watchedPercent = 90;
    if (owned[1]) owned[1].seenMarked = true;
    renderMine({ loadCourseLessons: () => Promise.resolve({ ok: true as const, courses: data }) });
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(lessons().getAllByText(text.lessonDone)).toHaveLength(2);
    // 90 de la primera y 100 de la segunda por la marca, entre dos clases
    expect(
      within(subject).getByRole('img', { name: text.ringLabelOwned('Materia de prueba', 95) }),
    ).toBeVisible();
  });

  it('con 89 % todavía no sale como vista', async () => {
    const data = myCourses();
    const owned = data.subjects[0]?.blocks[0]?.lessons ?? [];
    if (owned[0]) owned[0].watchedPercent = 89;
    renderMine({ loadCourseLessons: () => Promise.resolve({ ok: true as const, courses: data }) });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(lessons().queryByText(text.lessonDone)).toBeNull();
  });

  it('lo visto en este dispositivo completa lo que el servidor no tiene, y no baja lo que sí tiene', async () => {
    const viewer = 'alumno-de-prueba';
    usePreferences.setState({ sessionUserId: viewer });
    // La clase dos no tiene nada en el servidor y aquí se vio casi completa. La uno lleva 50 en el servidor y 10 aquí
    recordLocalWatch(viewer, IDS.lesson2, 1, 1750, 1800);
    recordLocalWatch(viewer, IDS.lesson1, 1, 60, 600);
    renderMine();
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(lessons().getAllByText(text.lessonDone)).toHaveLength(1);
    // 50 del servidor en la primera y 97 de este dispositivo en la segunda, entre dos clases
    expect(
      within(subject).getByRole('img', { name: text.ringLabelOwned('Materia de prueba', 74) }),
    ).toBeVisible();
  });

  it('lo guardado por otra cuenta en este navegador no cuenta', async () => {
    usePreferences.setState({ sessionUserId: 'alumno-de-prueba' });
    recordLocalWatch('otra-cuenta', IDS.lesson2, 1, 1750, 1800);
    renderMine();
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(
      within(subject).getByRole('img', { name: text.ringLabelOwned('Materia de prueba', 25) }),
    ).toBeVisible();
  });

  it('con fechas distintas muestra la más próxima y no la más lejana', async () => {
    const mixed = myCourses('2027-12-09T12:00:00Z');
    const first = mixed.subjects[0]?.blocks[0]?.lessons[0];
    if (!first) throw new Error('fixture sin clases');
    first.endsAt = '2027-06-10T12:00:00Z';
    renderMine({ loadCourseLessons: () => Promise.resolve({ ok: true as const, courses: mixed }) });
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(subject).toHaveTextContent('Tu primer acceso vence el 10 de junio de 2027.');
  });

  it('el aviso de por vencer no ofrece renovar, dice que se puede comprar otra vez al vencer y lleva a ese curso', async () => {
    renderMine({ loadCourseLessons: courses('2027-02-04T12:00:00Z') });
    const note = await screen.findByRole('note');
    expect(note).not.toHaveTextContent(/Renueva|Renovar/);
    expect(note).toHaveTextContent(text.buyAgainWhenExpired);
    // Lleva a la página de ese curso, no al catálogo en general
    expect(
      within(note).getByRole('link', { name: text.seeCourseFor('Materia de prueba') }),
    ).toHaveAttribute('href', '/cursos/materia-de-prueba');
  });
});

describe('Mis cursos, calificaciones y simulador', () => {
  const catalog = () => Promise.resolve({ ok: true as const, catalog: CATALOG });
  /** El alumno tiene las tres clases de la unidad, que es toda la unidad del catálogo de prueba */
  const wholeUnit = () => {
    const owned = myCourses();
    const lessons = owned.subjects[0]?.blocks[0]?.lessons;
    const second = lessons?.[1];
    if (!lessons || !second) throw new Error('fixture sin clases');
    lessons.push({ ...second, id: IDS.lesson3, title: 'Clase tres', position: 2 });
    return () => Promise.resolve({ ok: true as const, courses: owned });
  };
  const exam = { name: examLaneText.blockLink };

  it('con una sola unidad Más opciones lleva a Mis calificaciones de esa unidad y a la página del curso', async () => {
    renderMine();
    const menu = await openMore();
    expect(menu.getByRole('menuitem', { name: text.grades })).toHaveAttribute(
      'href',
      `/calificaciones/${IDS.block1}`,
    );
    expect(menu.getByRole('menuitem', { name: text.seeCourse })).toHaveAttribute(
      'href',
      '/cursos/materia-de-prueba',
    );
  });

  it('con varias unidades hay un enlace de calificaciones por unidad', async () => {
    const owned = myCourses();
    const first = owned.subjects[0]?.blocks[0];
    if (!first) throw new Error('fixture sin unidades');
    owned.subjects[0]?.blocks.push({
      ...first,
      id: IDS.block2,
      slug: 'bloque-dos',
      title: 'Bloque dos',
      position: 1,
      lessons: first.lessons.map((lesson) => ({ ...lesson, id: IDS.lesson3 })).slice(0, 1),
    });
    renderMine({ loadCourseLessons: () => Promise.resolve({ ok: true as const, courses: owned }) });
    const menu = await openMore();
    expect(menu.getByRole('menuitem', { name: text.gradesOfUnit('Bloque uno') })).toHaveAttribute(
      'href',
      `/calificaciones/${IDS.block1}`,
    );
    expect(menu.getByRole('menuitem', { name: text.gradesOfUnit('Bloque dos') })).toHaveAttribute(
      'href',
      `/calificaciones/${IDS.block2}`,
    );
  });

  it('con la unidad completa ofrece Simular un parcial', async () => {
    renderMine({ loadCourseLessons: wholeUnit(), loadCatalog: catalog, examEnabled: true });
    const menu = await openMore();
    expect(menu.getByRole('menuitem', exam)).toHaveAttribute(
      'href',
      expect.stringContaining(IDS.block1),
    );
  });

  it('con solo algunas clases de la unidad no ofrece Simular un parcial, que el servidor rechazaría', async () => {
    renderMine({ loadCatalog: catalog, examEnabled: true });
    const menu = await openMore();
    expect(menu.queryByRole('menuitem', exam)).toBeNull();
  });

  it('sin catálogo no se sabe si la unidad está completa y el botón no sale', async () => {
    renderMine({ loadCourseLessons: wholeUnit(), examEnabled: true });
    const menu = await openMore();
    expect(menu.queryByRole('menuitem', exam)).toBeNull();
  });

  it('con la bandera apagada no sale aunque tenga la unidad completa', async () => {
    renderMine({ loadCourseLessons: wholeUnit(), loadCatalog: catalog, examEnabled: false });
    const menu = await openMore();
    expect(menu.queryByRole('menuitem', exam)).toBeNull();
  });
});

describe('Mis cursos, clases y cuestionarios', () => {
  it('pide los cuestionarios una vez por unidad y dice cómo va cada clase', async () => {
    const loadUnitGrades = vi.fn<LoadUnitGrades>((id) =>
      Promise.resolve({
        ok: true,
        grades: {
          course: { id, title: 'Bloque uno', subjectTitle: 'Materia de prueba' },
          quizzes: [
            {
              id: 'q1',
              title: 'Cuestionario uno',
              scope: 'lesson',
              lessonId: IDS.lesson1,
              lessonTitle: 'Clase uno',
              questionCount: 4,
              timeLimitSeconds: null,
              canOpen: true,
              attemptCount: 1,
              bestScore: 75,
              lastScore: 75,
              lastAt: null,
              attempts: [],
            },
          ],
        },
      }),
    );
    renderMine({ loadUnitGrades });
    expect(
      await screen.findByRole('link', { name: myCoursesText.lessons.quizBestFor(75, 'Clase uno') }),
    ).toHaveAttribute('href', `/calificaciones/${IDS.block1}`);
    expect(lessons().getByText(myCoursesText.lessons.quizNone)).toBeVisible();
    expect(loadUnitGrades.mock.calls).toEqual([[IDS.block1]]);
  });

  it('los cuestionarios no detienen la lista, y si fallan la columna no sale y deja reintentar', async () => {
    renderMine({ loadUnitGrades: () => new Promise(() => undefined) });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(lessons().getAllByText(myCoursesText.lessons.quizLoading)).toHaveLength(1);
    cleanup();
    const loadUnitGrades = vi
      .fn<LoadUnitGrades>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockImplementation((id) =>
        Promise.resolve({
          ok: true,
          grades: {
            course: { id, title: 'Bloque uno', subjectTitle: 'Materia de prueba' },
            quizzes: [],
          },
        }),
      );
    renderMine({ loadUnitGrades });
    await screen.findByRole('region', { name: 'Materia de prueba' });
    await waitFor(() => {
      expect(lessons().queryByText(myCoursesText.lessons.quizLoading)).toBeNull();
    });
    expect(lessons().queryByText(myCoursesText.lessons.quizNone)).toBeNull();
    expect(lessons().getByRole('link', { name: 'Clase uno' })).toBeVisible();
    fireEvent.click(lessons().getByRole('button', { name: myCoursesText.lessons.quizRetry }));
    expect(await lessons().findAllByText(myCoursesText.lessons.quizNone)).toHaveLength(2);
    expect(lessons().queryByText(myCoursesText.lessons.quizFailed)).toBeNull();
    expect(loadUnitGrades).toHaveBeenCalledTimes(2);
  });

  it('la tarjeta dice en qué clase va y cuánto lleva visto', async () => {
    renderMine();
    const subject = await screen.findByRole('region', { name: 'Materia de prueba' });
    expect(subject).toHaveTextContent('Vas en Clase uno, visto 50 %');
  });
});

describe('Mis cursos, vencidos', () => {
  const expired = (patch: Partial<ExpiredAccess> = {}): ExpiredAccess => ({
    scope: 'subject',
    subjectId: '99999999-9999-4999-8999-999999999991',
    subjectSlug: 'curso-vencido',
    subjectTitle: 'Curso vencido',
    blockId: null,
    blockTitle: null,
    lessonId: null,
    lessonTitle: null,
    endedAt: '2026-11-10T18:00:00Z',
    state: 'expired',
    listed: true,
    ...patch,
  });
  const expiredWith = (list: ExpiredAccess[]) => () =>
    Promise.resolve({ ok: true as const, expired: list });
  const noCourses = () => Promise.resolve({ ok: true as const, courses: { subjects: [] } });

  it('lo vencido sale al final con su fecha y Volver a comprar lleva a la ficha del curso', async () => {
    renderMine({ loadExpiredAccess: expiredWith([expired()]) });
    const section = await screen.findByRole('region', { name: text.expiredTitle });
    expect(section).toHaveTextContent('Curso vencido');
    expect(section).toHaveTextContent('Curso completo. Venció el 10 de noviembre de 2026');
    expect(
      within(section).getByRole('link', { name: text.buyAgainFor('Curso vencido') }),
    ).toHaveAttribute('href', '/cursos/curso-vencido');
    expect(within(section).getByRole('link')).toHaveTextContent(text.buyAgain);
    // Va después de los cursos vigentes
    const active = screen.getByRole('region', { name: 'Materia de prueba' });
    expect(active.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('dice si lo vencido era una unidad o una clase y de qué curso', async () => {
    renderMine({
      loadExpiredAccess: expiredWith([
        expired({
          scope: 'block',
          blockId: IDS.block2,
          blockTitle: 'Unidad vencida',
          endedAt: '2026-11-12T18:00:00Z',
        }),
        expired({
          subjectId: '99999999-9999-4999-8999-999999999992',
          subjectSlug: 'otro-curso',
          subjectTitle: 'Otro curso',
          scope: 'lesson',
          blockId: IDS.block1,
          blockTitle: 'Bloque',
          lessonId: IDS.lesson3,
          lessonTitle: 'Clase vencida',
        }),
      ]),
    });
    const section = await screen.findByRole('region', { name: text.expiredTitle });
    const items = within(section).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Unidad vencida');
    expect(items[0]).toHaveTextContent(
      'Unidad de Curso vencido. Venció el 12 de noviembre de 2026',
    );
    expect(items[1]).toHaveTextContent('Clase de Otro curso. Venció el 10 de noviembre de 2026');
    expect(
      within(section).getByRole('link', { name: text.buyAgainFor('Clase vencida') }),
    ).toHaveAttribute('href', '/cursos/otro-curso');
  });

  it('lo devuelto dice Devuelto y no se ofrece como Volver a comprar', async () => {
    renderMine({ loadExpiredAccess: expiredWith([expired({ state: 'refunded' })]) });
    const section = await screen.findByRole('region', { name: text.expiredTitle });
    expect(within(section).getByText(text.refundedBadge)).toBeVisible();
    expect(section).toHaveTextContent('Se devolvió el 10 de noviembre de 2026');
    expect(section).not.toHaveTextContent(text.buyAgain);
    expect(section).not.toHaveTextContent('Venció');
    expect(
      within(section).getByRole('link', { name: text.seeCourseFor('Curso vencido') }),
    ).toHaveAttribute('href', '/cursos/curso-vencido');
  });

  it('un acceso retirado lo dice, sin motivo y sin ofrecer nada', async () => {
    renderMine({ loadExpiredAccess: expiredWith([expired({ state: 'revoked' })]) });
    const section = await screen.findByRole('region', { name: text.expiredTitle });
    expect(within(section).getByText(text.revokedBadge)).toBeVisible();
    expect(section).toHaveTextContent('Terminó el 10 de noviembre de 2026');
    expect(within(section).queryByRole('link')).toBeNull();
  });

  it('un curso que ya no está a la venta no lleva a una página que no existe', async () => {
    renderMine({ loadExpiredAccess: expiredWith([expired({ listed: false })]) });
    const section = await screen.findByRole('region', { name: text.expiredTitle });
    expect(section).toHaveTextContent(text.notOnSale);
    expect(within(section).queryByRole('link')).toBeNull();
  });

  it('sin cursos vigentes los vencidos salen igual, y no dice que nunca tuvo cursos', async () => {
    renderMine({ loadCourseLessons: noCourses, loadExpiredAccess: expiredWith([expired()]) });
    expect(await screen.findByText(text.endedTitle)).toBeVisible();
    expect(screen.queryByText(text.emptyTitle)).toBeNull();
    expect(await screen.findByRole('region', { name: text.expiredTitle })).toBeVisible();
  });

  it('sin nada vencido, si falla o si el servidor todavía no tiene la función, la sección no sale', async () => {
    for (const loadExpiredAccess of [
      expiredWith([]),
      () => Promise.resolve({ ok: false as const, reason: 'failed' as const }),
      () => Promise.reject(new Error('sin red')),
    ]) {
      renderMine({ loadExpiredAccess });
      expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
      await Promise.resolve();
      expect(screen.queryByRole('region', { name: text.expiredTitle })).toBeNull();
      expect(screen.queryByText(text.expiredTitle)).toBeNull();
      cleanup();
    }
  });

  it('los vencidos no detienen a los cursos mientras cargan', async () => {
    renderMine({ loadExpiredAccess: () => new Promise(() => undefined) });
    expect(await screen.findByRole('region', { name: 'Materia de prueba' })).toBeVisible();
    expect(screen.queryByText(text.expiredTitle)).toBeNull();
  });

  it('en otro dispositivo o sin sesión no se piden los vencidos', async () => {
    const loadExpiredAccess = vi.fn(expiredWith([expired()]));
    renderMine({
      loadCourseLessons: () => Promise.resolve({ ok: false as const, reason: 'device' as const }),
      loadExpiredAccess,
    });
    expect(await screen.findByText(text.deviceTitle)).toBeVisible();
    expect(loadExpiredAccess).not.toHaveBeenCalled();
  });
});

// FA-11 y RV-10. A quien nunca entró le decía que su sesión terminó
describe('Mis cursos sin sesión', () => {
  const noSession = () => Promise.resolve({ ok: false as const, reason: 'unauthorized' as const });
  const from = { from: contentLaneText.paths.myCourses };

  /** Lo que lleva la ruta a la que se llegó */
  function RouteState() {
    const location = useLocation();
    const route = { pathname: location.pathname, state: location.state as unknown };
    return <span data-testid="ruta">{JSON.stringify(route)}</span>;
  }
  const renderSignedOut = async () => {
    render(
      <MemoryRouter initialEntries={[contentLaneText.paths.myCourses]}>
        <MyCoursesScreen
          loadCourseLessons={noSession}
          loadOrders={noSession}
          loadCatalog={() => Promise.resolve({ ok: false as const, reason: 'failed' as const })}
          loadAccess={noSession}
          supportEnabled={false}
          removedEnabled={false}
          now={() => NOW}
        />
        <RouteState />
      </MemoryRouter>,
    );
    await screen.findByText(text.unauthorizedTitle);
  };
  const route = () => JSON.parse(screen.getByTestId('ruta').textContent || 'null') as unknown;

  it('a quien nunca entró lo invita a entrar o a crear su cuenta, y regresa aquí', async () => {
    useCloud.getState().set({ status: 'signed-out' });
    await renderSignedOut();
    expect(screen.getByText(text.signedOutBody)).toBeVisible();
    expect(screen.queryByText(text.unauthorizedBody)).toBeNull();
    expect(screen.getByRole('link', { name: text.signUp })).toHaveAttribute(
      'href',
      '/acceso/registro',
    );
    fireEvent.click(screen.getByRole('link', { name: text.signIn }));
    expect(route()).toEqual({ pathname: '/acceso/entrar', state: from });
  });

  it('Crear cuenta también regresa aquí', async () => {
    useCloud.getState().set({ status: 'signed-out' });
    await renderSignedOut();
    fireEvent.click(screen.getByRole('link', { name: text.signUp }));
    expect(route()).toEqual({ pathname: '/acceso/registro', state: from });
  });

  it('si otro equipo cerró la sesión sí dice que terminó, y solo ofrece entrar', async () => {
    useCloud.getState().set({ status: 'signed-out', reason: 'other_device' });
    await renderSignedOut();
    expect(screen.getByText(text.unauthorizedBody)).toBeVisible();
    expect(screen.queryByText(text.signedOutBody)).toBeNull();
    expect(screen.queryByRole('link', { name: text.signUp })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: text.signIn }));
    expect(route()).toEqual({ pathname: '/acceso/entrar', state: from });
  });

  it('con la sesión guardada en este equipo y vencida en el servidor también dice que terminó', async () => {
    useCloud.getState().set({ status: 'checking' });
    usePreferences.setState({ sessionUserId: 'alumna' });
    await renderSignedOut();
    expect(screen.getByText(text.unauthorizedBody)).toBeVisible();
    // La app termina de revisar y cierra la sesión guardada. El aviso no cambia de versión
    act(() => {
      usePreferences.setState({ sessionUserId: null });
      useCloud.getState().set({ status: 'signed-out' });
    });
    expect(screen.getByText(text.unauthorizedBody)).toBeVisible();
    expect(screen.queryByText(text.signedOutBody)).toBeNull();
  });
});
