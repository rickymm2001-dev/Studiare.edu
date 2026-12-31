// @vitest-environment jsdom
// La página pública del registro anticipado. Las condiciones salen de los números del servidor
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { t } from '@/i18n/es-MX';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { WaitlistScreen } from './WaitlistScreen';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const text = waitlistLaneText;
const course = (patch: Partial<UpcomingCourse> = {}): UpcomingCourse => ({
  slug: 'investigacion',
  title: 'Investigación',
  blurb: 'Metodología de prueba.',
  discountPct: 35,
  discountDays: 9,
  terms: 'Texto de condiciones del servidor.',
  ...patch,
});

const renderAt = (
  path: string,
  courses: UpcomingCourse[],
  supportEmail: string | null = null,
  loadUpcoming: () => Promise<UpcomingCourse[]> = () => Promise.resolve(courses),
) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/proximamente/:slug"
          element={<WaitlistScreen loadUpcoming={loadUpcoming} supportEmail={supportEmail} />}
        />
      </Routes>
    </MemoryRouter>,
  );

describe('WaitlistScreen', () => {
  it('muestra el curso, el texto de condiciones y el porcentaje del servidor y el formulario', async () => {
    renderAt('/proximamente/investigacion', [course()]);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Investigación');
    const conditions = screen.getByRole('region', { name: text.page.conditionsTitle });
    expect(conditions).toHaveTextContent('Texto de condiciones del servidor.');
    expect(conditions).toHaveTextContent('35 %');
    const form = screen.getByRole('form', { name: text.form.title });
    expect(form).toBeVisible();
    // Se leen antes de registrarse
    expect(
      conditions.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText(text.page.badge)).toBeVisible();
  });

  it('no escribe ninguna condición comercial propia, solo muestra lo que manda el servidor', async () => {
    renderAt('/proximamente/investigacion', [
      course({ discountPct: 10, terms: 'Otro texto del servidor.' }),
    ]);
    const conditions = await screen.findByRole('region', { name: text.page.conditionsTitle });
    expect(conditions).toHaveTextContent('Otro texto del servidor.');
    expect(conditions).toHaveTextContent('10 %');
    expect(conditions).not.toHaveTextContent('35');
    expect(document.body).not.toHaveTextContent('una sola vez');
    expect(document.body).not.toHaveTextContent('no se suma');
    expect(document.body).not.toHaveTextContent('vigente');
  });

  it('con descuento en cero no promete ninguno', async () => {
    renderAt('/proximamente/investigacion', [course({ discountPct: 0, discountDays: 0 })]);
    const conditions = await screen.findByRole('region', { name: text.page.conditionsTitle });
    expect(conditions).not.toHaveTextContent('%');
    expect(conditions).toHaveTextContent('Texto de condiciones del servidor.');
  });

  it('sin texto de condiciones no hay bloque de condiciones, pero sí la baja y el formulario', async () => {
    renderAt('/proximamente/investigacion', [course({ terms: '   ' })]);
    expect(await screen.findByRole('form', { name: text.form.title })).toBeVisible();
    expect(screen.queryByRole('region', { name: text.page.conditionsTitle })).toBeNull();
    expect(screen.queryByText(text.page.conditionsTitle)).toBeNull();
    expect(screen.getByText(text.page.removal)).toBeVisible();
  });

  it('la baja lleva al correo de soporte de la app, y sin él no inventa uno', async () => {
    const first = renderAt('/proximamente/investigacion', [course()], 'ayuda@ejemplo.mx');
    const link = await screen.findByRole('link', { name: 'ayuda@ejemplo.mx' });
    expect(link.getAttribute('href')).toMatch(/^mailto:ayuda@ejemplo\.mx\?subject=/);
    first.unmount();
    renderAt('/proximamente/investigacion', [course()], null);
    expect(await screen.findByText(text.page.removal)).toBeVisible();
    expect(screen.queryByRole('link', { name: /@/ })).toBeNull();
  });

  it('si no se pudo leer lo dice, sin afirmar que no está disponible, y deja volver a intentar', async () => {
    const load = vi
      .fn<() => Promise<UpcomingCourse[]>>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue([course()]);
    renderAt('/proximamente/investigacion', [], null, load);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text.page.failedTitle);
    expect(screen.queryByText(text.page.notFoundTitle)).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: t.states.error.retry }));
    expect(await screen.findByRole('form', { name: text.form.title })).toBeVisible();
  });

  it.each([
    ['otro curso', '/proximamente/otro', [course()]],
    ['el servidor no devuelve cursos', '/proximamente/investigacion', []],
  ])(
    'con %s dice que no está disponible y no muestra el formulario',
    async (_name, path, courses) => {
      renderAt(path, courses);
      expect(await screen.findByText(text.page.notFoundTitle)).toBeVisible();
      expect(screen.queryByRole('form')).toBeNull();
    },
  );
});
