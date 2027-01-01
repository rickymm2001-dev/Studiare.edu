// @vitest-environment jsdom
// La página de Ayuda. Cada pregunta lleva a una pantalla que ya existe, y el contacto solo muestra lo que está
// configurado. Sin correo ni WhatsApp no inventa ninguno
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePreferences } from '@/app/preferences';
import { routes } from '@/app/router';
import { isPublicScreenPath } from '@/app/screens';
import { useTourRequest } from '@/features/tour/tourRequest';
import { tourAvailable } from '@/features/tour/tourState';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { helpLaneText } from '@/i18n/lanes/help';
import { HelpScreen, type HelpScreenProps } from './HelpScreen';
import { HELP_PATHS } from './paths';

const text = helpLaneText;

vi.mock('@/features/tour/tourState', () => ({ tourAvailable: vi.fn(() => true) }));

afterEach(() => {
  cleanup();
  usePreferences.setState({ sessionUserId: null, role: 'student' });
  useTourRequest.getState().clear();
  vi.mocked(tourAvailable).mockReturnValue(true);
});

/** El renglón plegable de una pregunta */
function question(name: string): HTMLDetailsElement {
  const row = screen.getByRole('heading', { level: 3, name }).closest('details');
  if (!row) throw new Error(`Sin renglón para ${name}`);
  return row;
}

function open(props: HelpScreenProps = { email: null, whatsapp: null }, path = '/ayuda') {
  const router = createMemoryRouter([{ path: '*', element: <HelpScreen {...props} /> }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
}

/** Todas las direcciones con ruta en la app, con sus parámetros como comodín */
function routePatterns(): RegExp[] {
  const paths: string[] = [];
  const walk = (list: typeof routes, base: string) => {
    for (const route of list) {
      const path = route.path?.startsWith('/')
        ? route.path
        : `${base.replace(/\/$/, '')}/${route.path ?? ''}`;
      if (route.path !== undefined && route.path !== '*') paths.push(path);
      if (route.children) walk(route.children, route.path ? path : base);
    }
  };
  walk(routes, '/');
  return paths.map(
    (path) => new RegExp(`^${path.replace(/:[^/]+/g, '[^/]+').replace(/\/$/, '')}/?$`),
  );
}

describe('página de Ayuda', () => {
  it('trae el título y las preguntas de cómo veo mi clase, devolución, factura y cambio de dispositivo', () => {
    open();
    expect(screen.getByRole('heading', { level: 1, name: text.title })).toBeVisible();
    const questions = screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(questions).toEqual(text.topics.map((topic) => topic.question));
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([text.topicsLabel, text.contact.title]);
    expect(text.topics.map((topic) => topic.id)).toEqual([
      'clase',
      'otra-persona',
      'devolucion',
      'factura',
      'dispositivo',
      'contrasena',
    ]);
  });

  it('empieza con la primera pregunta abierta y las demás plegadas en el mismo grupo', () => {
    open();
    const rows = text.topics.map((topic) => question(topic.question));
    expect(rows.map((row) => row.open)).toEqual(text.topics.map((_, index) => index === 0));
    // El mismo nombre es lo que hace que el navegador cierre la que estaba abierta
    expect(new Set(rows.map((row) => row.getAttribute('name')))).toEqual(new Set(['ayuda']));
  });

  it('un enlace a una pregunta la abre', async () => {
    open(undefined, '/ayuda#factura');
    const factura = text.topics.find((topic) => topic.id === 'factura');
    await waitFor(() => {
      expect(question(factura?.question ?? '').open).toBe(true);
    });
  });

  it('la devolución nombra el botón que sale en cada compra de Mis compras', () => {
    const answer = text.topics.find((topic) => topic.id === 'devolucion')?.answer.join(' ');
    expect(answer).toContain(commerceLaneText.refunds.ask);
    expect(answer).not.toContain('sección');
  });

  it('con sesión ofrece ver el recorrido otra vez y lo pide', async () => {
    usePreferences.setState({ sessionUserId: 'alumno-1', role: 'student' });
    open();
    const card = within(screen.getByRole('region', { name: text.tour.title }));
    await userEvent.click(card.getByRole('button', { name: text.tour.button }));
    expect(useTourRequest.getState().trigger).toBe('settings');
  });

  it('sin sesión, o si el recorrido no existe para ese rol, no lo ofrece', () => {
    open();
    expect(screen.queryByRole('button', { name: text.tour.button })).toBeNull();
    cleanup();
    vi.mocked(tourAvailable).mockReturnValue(false);
    usePreferences.setState({ sessionUserId: 'alumno-1' });
    open();
    expect(screen.queryByRole('button', { name: text.tour.button })).toBeNull();
  });

  it('cada respuesta enlaza a su pantalla', () => {
    open();
    for (const topic of text.topics) {
      const row = question(topic.question);
      row.open = true;
      const card = within(row);
      for (const paragraph of topic.answer) expect(card.getByText(paragraph)).toBeVisible();
      for (const link of topic.links) {
        expect(card.getByRole('link', { name: link.label })).toHaveAttribute(
          'href',
          HELP_PATHS[link.target],
        );
      }
    }
    expect(HELP_PATHS).toMatchObject({
      myCourses: '/mis-cursos',
      purchases: '/cuenta/compras',
      refundsPolicy: '/devoluciones',
      invoices: '/configuracion#facturas',
      devices: '/acceso/dispositivos',
    });
  });

  it('todas las pantallas a las que manda existen en la app', () => {
    const patterns = routePatterns();
    for (const path of Object.values(HELP_PATHS)) {
      const pathname = path.replace(/#.*$/, '');
      expect(
        patterns.some((pattern) => pattern.test(pathname)),
        pathname,
      ).toBe(true);
    }
  });

  it('cambiar de dispositivo no promete un bloqueo ni una espera que el servidor no aplica', () => {
    const topic = text.topics.find((item) => item.id === 'dispositivo');
    const answer = topic?.answer.join(' ') ?? '';
    expect(answer).not.toBe('');
    expect(answer).not.toMatch(/esperar|se protege|muchas veces|bloque/i);
  });

  it('se lee sin sesión, como los textos legales', () => {
    expect(isPublicScreenPath('/ayuda')).toBe(true);
  });

  it('sin contacto configurado no inventa ninguno y dice a quién pedir ayuda', () => {
    open({ email: null, whatsapp: null });
    const contact = within(screen.getByRole('region', { name: text.contact.title }));
    expect(contact.getByText(text.contact.none)).toBeVisible();
    expect(contact.queryByRole('link')).toBeNull();
    expect(document.body.textContent).not.toMatch(/@|wa\.me|\+52/);
  });

  it('con el correo configurado ofrece escribir y deja la dirección a la vista, sin línea de WhatsApp', () => {
    open({ email: 'ayuda@studiare.example', whatsapp: null });
    const contact = within(screen.getByRole('region', { name: text.contact.title }));
    expect(contact.getByRole('link', { name: text.contact.email })).toHaveAttribute(
      'href',
      `mailto:ayuda@studiare.example?subject=${encodeURIComponent(text.contact.mailSubject)}`,
    );
    expect(contact.getByText(text.contact.emailLine('ayuda@studiare.example'))).toBeVisible();
    expect(contact.queryByRole('link', { name: new RegExp(text.contact.whatsapp) })).toBeNull();
    expect(contact.queryByText(text.contact.none)).toBeNull();
  });

  it('con el WhatsApp configurado abre el chat en otra pestaña con el mensaje ya escrito, sin línea de correo', () => {
    open({ email: null, whatsapp: '+529990000000' });
    const contact = within(screen.getByRole('region', { name: text.contact.title }));
    const link = contact.getByRole('link', { name: new RegExp(text.contact.whatsapp) });
    expect(link).toHaveAttribute(
      'href',
      `https://wa.me/529990000000?text=${encodeURIComponent(text.contact.whatsappMessage)}`,
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(contact.queryByRole('link', { name: text.contact.email })).toBeNull();
  });

  it('un número mal escrito no arma ningún enlace', () => {
    open({ email: null, whatsapp: '9990000000' });
    const contact = within(screen.getByRole('region', { name: text.contact.title }));
    expect(contact.queryByRole('link')).toBeNull();
    expect(contact.getByText(text.contact.none)).toBeVisible();
  });
});

describe('textos de la Ayuda', () => {
  it('van sin dos puntos ni signos de exclamación, y sin correos ni teléfonos escritos', () => {
    const all = [
      text.title,
      text.topicsLabel,
      ...text.topics.flatMap((topic) => [
        topic.question,
        ...topic.answer,
        ...topic.links.map((link) => link.label),
      ]),
      ...Object.values(text.tour),
      ...Object.values(text.contact).filter((value) => typeof value === 'string'),
    ];
    for (const value of all) {
      expect(value).not.toMatch(/[:!¡]/);
      expect(value).not.toMatch(/@|\+?\d{8,}/);
      expect(value).not.toMatch(/ENARM/i);
    }
  });
});
