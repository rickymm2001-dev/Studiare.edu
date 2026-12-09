// @vitest-environment jsdom
// Portada de venta de pregrado (G1). Sin ENARM, sin precios, con el espacio del catálogo y los dos botones
// que llevan a las pantallas de acceso
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { LandingScreen } from './LandingScreen';

afterEach(cleanup);

const text = landingLaneText.pregrado;

const renderLanding = () =>
  render(
    <MemoryRouter>
      <LandingScreen />
    </MemoryRouter>,
  );

describe('portada de venta de pregrado', () => {
  it('con la audiencia de hoy pinta la portada de pregrado, con un solo h1', () => {
    renderLanding();
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(`${text.titleTop} ${text.titleHighlight}`);
  });

  it('no habla del ENARM, de residencia ni de especialidad', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(/enarm|residen|especialidad/i);
  });

  it('no escribe ningún precio, porque viven en product_prices', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(/\$\s?\d|\d\s?(MXN|pesos)/i);
  });

  it('crear cuenta y entrar llevan a las pantallas de acceso', () => {
    renderLanding();
    for (const link of screen.getAllByRole('link', { name: text.cta })) {
      expect(link).toHaveAttribute('href', accessLaneText.paths.signUp);
    }
    for (const link of screen.getAllByRole('link', { name: text.login })) {
      expect(link).toHaveAttribute('href', accessLaneText.paths.signIn);
    }
    for (const link of screen.getAllByRole('link', { name: text.nav.login })) {
      expect(link).toHaveAttribute('href', accessLaneText.paths.signIn);
    }
  });

  it('deja un espacio claro para el catálogo, sin productos inventados', () => {
    renderLanding();
    const section = screen.getByRole('region', { name: text.catalog.title });
    expect(within(section).getByText(text.catalog.placeholderBadge)).toBeVisible();
    expect(within(section).getByText(text.catalog.placeholderTitle)).toBeVisible();
    expect(section.querySelector('[data-catalog-slot]')).not.toBeNull();
  });

  it('la barra lleva a las secciones de la misma página', () => {
    renderLanding();
    const nav = screen.getByRole('navigation', { name: text.nav.label });
    for (const id of ['inicio', 'incluye', 'metodo', 'catalogo']) {
      expect(nav.querySelector(`a[href="#${id}"]`)).not.toBeNull();
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it('las preguntas frecuentes no prometen calificaciones', () => {
    renderLanding();
    expect(screen.getByText(text.faq[2][0])).toBeVisible();
  });
});
