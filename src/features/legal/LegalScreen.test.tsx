// @vitest-environment jsdom
// El aviso de privacidad y los términos se leen sin sesión, dicen que son un borrador y llevan el
// correo del responsable como enlace cuando está configurado.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCREENS } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { BRAND } from '@/config/brand';
import { legalText } from '@/i18n/legal';
import { legalLaneText } from '@/i18n/lanes/legal';
import { legalDocs } from '@/i18n/legalDocs';
import { t } from '@/i18n/es-MX';
import { legalRoutes } from '@/app/routes/legal';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { anchorOf } from './fillLegal';
import { PrivacyNoticeScreen, RefundsScreen, TermsScreen } from './LegalScreen';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function open(path: string) {
  const router = createMemoryRouter(
    [
      { path: SCREENS.privacyNotice.path, Component: PrivacyNoticeScreen },
      { path: SCREENS.terms.path, Component: TermsScreen },
      { path: '/devoluciones', Component: RefundsScreen },
      { path: '/', element: <p>inicio</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
}

describe('páginas legales', () => {
  it('el aviso se lee sin sesión, con el borrador a la vista y todas sus secciones', () => {
    stubViewport('wide');
    open(SCREENS.privacyNotice.path);
    expect(
      screen.getByRole('heading', { level: 1, name: t.screens.privacyNotice.title }),
    ).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(legalText.draftNotice);
    for (const section of legalDocs.privacy.sections) {
      expect(screen.getByRole('heading', { level: 2, name: section.title })).toBeInTheDocument();
    }
    // El índice lleva a cada sección
    const index = screen.getByRole('navigation', { name: legalText.links.contents });
    const links = within(index).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      legalDocs.privacy.sections.map((section) => `#${section.id}`),
    );
    for (const section of legalDocs.privacy.sections) {
      expect(document.getElementById(section.id)).not.toBeNull();
    }
  });

  // La página del ENARM no se pliega
  it.runIf(isPregradoBuild())(
    'en el teléfono las secciones van plegadas, con la primera abierta, y un enlace abre la suya',
    async () => {
      const { sections } = legalDocs.terms;
      const last = sections.at(-1)?.id ?? '';
      open(`${SCREENS.terms.path}#${last}`);
      const rows = sections.map((section) => document.getElementById(anchorOf(section.id)));
      expect(rows.every((row) => row instanceof HTMLDetailsElement)).toBe(true);
      await waitFor(() => {
        expect(
          rows.filter((row) => (row as HTMLDetailsElement).open).map((row) => row?.id),
        ).toEqual([sections[0]?.id, last]);
      });
    },
  );

  it('el texto de cada sección sale completo, también con el principio de los puntos en negritas', () => {
    // La página del ENARM deja el nombre de cada sección como viene en el documento
    const idOf = (id: string) => (isPregradoBuild() ? anchorOf(id) : id);
    for (const kind of ['wide', 'narrow'] as const) {
      stubViewport(kind);
      open(SCREENS.terms.path);
      for (const section of legalDocs.terms.sections) {
        const shown = document.getElementById(idOf(section.id))?.textContent ?? '';
        for (const line of [...(section.paragraphs ?? []), ...(section.bullets ?? [])]) {
          if (!/[[\]{}]/.test(line)) expect(shown).toContain(line);
        }
      }
      cleanup();
    }
  });

  it('ninguna sección se llama como la parte principal de la app, que ya usa contenido', () => {
    for (const doc of Object.values(legalDocs)) {
      const anchors = doc.sections.map((section) => anchorOf(section.id));
      expect(new Set(anchors).size).toBe(anchors.length);
      expect(anchors).not.toContain('contenido');
    }
  });

  // La página del ENARM no tiene pestañas, lleva los otros documentos al pie
  it.runIf(isPregradoBuild())('las pestañas marcan el documento que se lee', () => {
    open('/devoluciones');
    const tabs = within(screen.getByRole('navigation', { name: legalText.links.legal }));
    expect(tabs.getAllByRole('link')).toHaveLength(3);
    expect(tabs.getByRole('link', { current: 'page' })).toHaveAttribute('href', '/devoluciones');
  });

  it('sin datos del responsable no muestra marcas de pendiente ni inventa nada (B16)', () => {
    for (const name of [
      'VITE_LEGAL_NAME',
      'VITE_LEGAL_ADDRESS',
      'VITE_PRIVACY_EMAIL',
      'VITE_SUPPORT_EMAIL',
    ]) {
      vi.stubEnv(name, '');
    }
    for (const path of [SCREENS.privacyNotice.path, SCREENS.terms.path, '/devoluciones']) {
      open(path);
      const page = document.body.textContent;
      expect(page).not.toMatch(/[[\]{}]/);
      expect(page).not.toMatch(/\bpendiente/i);
      expect(page).not.toMatch(/Ana Pérez/i);
      expect(page).not.toContain('@');
      if (path !== '/devoluciones') expect(page).toContain('la persona que opera Studiare');
      expect(page).toContain('al equipo de Studiare por el medio donde te dieron acceso');
      // El borrador sigue a la vista
      expect(screen.getByRole('note')).toHaveTextContent(legalText.draftNotice);
      cleanup();
    }
  });

  it('con VITE_LEGAL_NAME, el domicilio y los dos correos, cada uno va en su lugar (respuestas 42 y 43)', () => {
    stubViewport('wide');
    vi.stubEnv('VITE_LEGAL_NAME', 'Ana Pérez López');
    vi.stubEnv('VITE_LEGAL_ADDRESS', 'Calle 60 número 100, Centro, 97000 Mérida, Yucatán');
    vi.stubEnv('VITE_PRIVACY_EMAIL', 'privacidad@studiare.example');
    vi.stubEnv('VITE_SUPPORT_EMAIL', 'soporte@studiare.example');
    open(SCREENS.privacyNotice.path);
    const responsible = screen.getByRole('heading', { level: 2, name: 'Quién es el responsable' });
    const card = responsible.parentElement ?? document.body;
    expect(card).toHaveTextContent('El responsable de tus datos personales es Ana Pérez López');
    expect(card).toHaveTextContent(
      'Su domicilio es Calle 60 número 100, Centro, 97000 Mérida, Yucatán.',
    );
    expect(within(card).getByRole('link', { name: 'privacidad@studiare.example' })).toHaveAttribute(
      'href',
      'mailto:privacidad@studiare.example',
    );
    expect(screen.queryByRole('link', { name: 'soporte@studiare.example' })).toBeNull();
    cleanup();

    open(SCREENS.terms.path);
    expect(screen.getAllByText(/Ana Pérez López/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'soporte@studiare.example' })[0]).toHaveAttribute(
      'href',
      'mailto:soporte@studiare.example',
    );
  });

  it('con el correo configurado lo muestra como enlace para escribir', () => {
    vi.stubEnv('VITE_SUPPORT_EMAIL', 'privacidad@studiare.example');
    vi.stubEnv('VITE_LEGAL_NAME', 'Studiare Educación SA de CV');
    open(SCREENS.privacyNotice.path);
    const links = screen.getAllByRole('link', { name: 'privacidad@studiare.example' });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toHaveAttribute('href', 'mailto:privacidad@studiare.example');
    expect(screen.getAllByText(/Studiare Educación SA de CV/).length).toBeGreaterThan(0);
  });

  it('los términos llevan su propio encabezado y se enlazan con el aviso', () => {
    open(SCREENS.terms.path);
    expect(
      screen.getByRole('heading', { level: 1, name: t.screens.terms.title }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: legalText.links.privacy })).toHaveAttribute(
      'href',
      SCREENS.privacyNotice.path,
    );
  });

  it('la política de devoluciones se lee con su borrador, sus secciones y enlaces a los otros textos', () => {
    open('/devoluciones');
    expect(
      screen.getByRole('heading', { level: 1, name: legalLaneText.refunds.title }),
    ).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(legalText.draftNotice);
    for (const section of legalDocs.refunds.sections) {
      expect(screen.getByRole('heading', { level: 2, name: section.title })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: legalText.links.terms })).toHaveAttribute(
      'href',
      SCREENS.terms.path,
    );
  });

  it('el aviso y los términos enlazan con la política de devoluciones', () => {
    for (const path of [SCREENS.privacyNotice.path, SCREENS.terms.path]) {
      open(path);
      expect(screen.getByRole('link', { name: legalLaneText.links.refunds })).toHaveAttribute(
        'href',
        '/devoluciones',
      );
      cleanup();
    }
  });

  it('cada página legal dice su propia dirección y descripción a un buscador, y al salir las quita', () => {
    // Las tres están en el sitemap (scripts/site-files.ts). Sin canonical propio heredarían el de la portada
    const pages = [
      [SCREENS.privacyNotice.path, legalLaneText.seo.privacy(BRAND.name)],
      [SCREENS.terms.path, legalLaneText.seo.terms(BRAND.name)],
      ['/devoluciones', legalLaneText.seo.refunds(BRAND.name)],
    ] as const;
    const canonical = () =>
      document.head.querySelector('link[rel="canonical"]')?.getAttribute('href');
    const description = () =>
      document.head.querySelector('meta[name="description"]')?.getAttribute('content');
    for (const [path, text] of pages) {
      open(path);
      expect(canonical()).toBe(`${window.location.origin}${path}`);
      expect(description()).toBe(text);
      expect(text).toContain(BRAND.name);
      expect(text.length).toBeLessThanOrEqual(160);
      expect(text).not.toContain(':');
      cleanup();
      expect(canonical()).toBeUndefined();
      expect(description()).toBeUndefined();
    }
    expect(new Set(pages.map(([, text]) => text)).size).toBe(pages.length);
  });

  it('la ruta de la política está registrada en el carril legal y carga la pantalla', async () => {
    // La primera es la política. En pregrado el carril suma la Ayuda, que tiene su prueba en routes/legal.test.ts
    expect(legalRoutes.map((route) => route.path)[0]).toBe('/devoluciones');
    expect(legalRoutes.map((route) => route.path).filter((path) => path !== '/ayuda')).toEqual([
      '/devoluciones',
    ]);
    const route = legalRoutes[0];
    const loaded = await (route?.lazy as () => Promise<{ Component: unknown }>)();
    expect(loaded.Component).toBe(RefundsScreen);
  });
});
