// @vitest-environment jsdom
// El contacto de la Ayuda y del pie de la app con la configuración real de la página publicada. Si VITE_SUPPORT_WHATSAPP
// viene vacía, el contacto es el correo de VITE_SUPPORT_EMAIL, y el Contacto del pie lleva a él. Sin ninguno de los dos
// no se inventa nada. Los correos y números son de prueba
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppFooter } from '@/app/layout/AppFooter';
import { helpLaneText } from '@/i18n/lanes/help';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { HelpScreen } from './HelpScreen';

const text = helpLaneText.contact;
const EMAIL = 'ayuda@studiare.example';
const mailto = `mailto:${EMAIL}?subject=${encodeURIComponent(text.mailSubject)}`;

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function configure(email: string, whatsapp: string) {
  vi.stubEnv('VITE_SUPPORT_EMAIL', email);
  vi.stubEnv('VITE_SUPPORT_WHATSAPP', whatsapp);
}

/** La Ayuda sin props, como la pinta la app, con lo que diga la configuración */
function openHelp() {
  const router = createMemoryRouter([{ path: '*', element: <HelpScreen /> }], {
    initialEntries: [shellNavText.paths.help],
  });
  render(<RouterProvider router={router} />);
  return within(screen.getByRole('region', { name: text.title }));
}

describe('contacto de la Ayuda con la configuración publicada', () => {
  it.each([
    ['vacía', ''],
    ['con puros espacios', '   '],
    ['con un número mal escrito', '9990000000'],
  ])('con VITE_SUPPORT_WHATSAPP %s muestra el correo de soporte', (_how, whatsapp) => {
    configure(EMAIL, whatsapp);
    const contact = openHelp();
    expect(contact.getByRole('link', { name: text.email })).toHaveAttribute('href', mailto);
    expect(contact.getByText(text.emailLine(EMAIL))).toBeVisible();
    expect(contact.getByText(text.intro)).toBeVisible();
    expect(contact.queryByText(text.none)).toBeNull();
    expect(contact.queryByRole('link', { name: new RegExp(text.whatsapp) })).toBeNull();
  });

  it('con los dos configurados ofrece el correo y el WhatsApp', () => {
    configure(EMAIL, '+52 999 000-0000');
    const contact = openHelp();
    expect(contact.getByRole('link', { name: text.email })).toHaveAttribute('href', mailto);
    expect(contact.getByRole('link', { name: new RegExp(text.whatsapp) })).toHaveAttribute(
      'href',
      `https://wa.me/529990000000?text=${encodeURIComponent(text.whatsappMessage)}`,
    );
  });

  it('sin ninguno de los dos no inventa un contacto y dice a quién pedir ayuda', () => {
    configure('', '');
    const contact = openHelp();
    expect(contact.getByText(text.none)).toBeVisible();
    expect(contact.queryByRole('link')).toBeNull();
  });
});

describe('Contacto del pie de la app', () => {
  it('sin WhatsApp lleva a la Ayuda, donde está el correo de soporte', async () => {
    configure(EMAIL, '');
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        { path: '/', element: <AppFooter /> },
        { path: shellNavText.paths.help, element: <HelpScreen /> },
      ],
      { initialEntries: ['/'] },
    );
    render(<RouterProvider router={router} />);
    const footer = within(screen.getByRole('navigation', { name: shellNavText.footer.label }));
    await user.click(footer.getByRole('link', { name: shellNavText.footer.contact }));
    expect(router.state.location.hash).toBe('#contacto');
    const contact = within(await screen.findByRole('region', { name: text.title }));
    expect(contact.getByRole('link', { name: text.email })).toHaveAttribute('href', mailto);
    expect(contact.getByText(text.emailLine(EMAIL))).toBeVisible();
    expect(contact.queryByText(text.none)).toBeNull();
  });
});
