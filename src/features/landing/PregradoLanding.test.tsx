// @vitest-environment jsdom
// Portada de venta de pregrado (G1). Sin ENARM, sin precios, con el espacio del catálogo y los dos botones
// que llevan a las pantallas de acceso
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { LANDING_INSTRUCTORS } from './instructors';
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
    expect(headings[0]).toHaveTextContent(text.title);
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

  it('donde la bandera está prendida dice quién da clase, con una tarjeta por instructor', () => {
    renderLanding();
    // En desarrollo y en las vistas previas landingInstructors nace prendida. En producción, apagada
    const section = screen.getByRole('region', { name: text.instructors.title });
    expect(within(section).getAllByRole('listitem')).toHaveLength(LANDING_INSTRUCTORS.length);
    for (const instructor of LANDING_INSTRUCTORS) {
      expect(
        within(section).getByRole('heading', { level: 3, name: instructor.name }),
      ).toBeVisible();
    }
  });

  it('la barra lleva a las secciones de la misma página', () => {
    renderLanding();
    const nav = screen.getByRole('navigation', { name: text.nav.label });
    // El logo lleva al héroe (#inicio) y la barra a las cuatro secciones del rediseño
    expect(document.getElementById('inicio')).not.toBeNull();
    for (const id of ['catalogo', 'metodo', 'incluye', 'preguntas']) {
      expect(nav.querySelector(`a[href="#${id}"]`)).not.toBeNull();
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it('las preguntas frecuentes no prometen calificaciones', () => {
    renderLanding();
    const grade = text.faq.find(([question]) => question.includes('calificación'));
    expect(grade?.[1]).toMatch(/^No\./);
    expect(screen.getByText(grade?.[0] ?? '')).toBeVisible();
  });

  it('no promete lo que todavía no existe, como asesorías, créditos o recompensas', () => {
    const { container } = renderLanding();
    expect(container.textContent).not.toMatch(/asesor|crédito|recompensa|testimoni/i);
  });

  it('la ilustración del héroe va marcada como ilustración y enlaza la política de devoluciones', () => {
    renderLanding();
    expect(screen.getByText(text.levelsArt.note)).toBeVisible();
    for (const link of screen.getAllByRole('link', { name: text.refundsLink })) {
      expect(link).toHaveAttribute('href', '/devoluciones');
    }
  });
});
