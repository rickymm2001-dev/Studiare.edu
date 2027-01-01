// @vitest-environment jsdom
// La barra, el inicio y el recorrido de la portada de pregrado. Qué lleva cada uno, el menú del teléfono con su foco, y las
// pestañas que pasan solas y se detienen al elegir, con el puntero, con el foco y con su botón
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { Bar } from './Bar';
import { Hero } from './Hero';
import { barLinks, SECTION_IDS } from './sections';
import { SHOTS } from './shots';
import { Tour } from './Tour';

const text = landingLaneText.pregrado;
const FLAGS_OFF = { plans: false, invite: false, blog: false };

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  usePreferences.setState(DEFAULT_PREFERENCES);
  delete document.documentElement.dataset.motion;
  window.scrollY = 0;
});

describe('barra de la portada', () => {
  const renderBar = (flags = FLAGS_OFF) =>
    render(
      <MemoryRouter>
        <Bar links={barLinks(flags)} />
        <p>Afuera</p>
      </MemoryRouter>,
    );
  const openMenu = () => {
    fireEvent.click(screen.getByRole('button', { name: text.nav.openMenu }));
    return screen.getByRole('navigation', { name: text.nav.menuLabel });
  };

  it('se encoge en píldora al bajar y regresa al subir', () => {
    renderBar();
    const bar = screen.getByRole('banner');
    expect(bar).not.toHaveAttribute('data-shrunk');
    window.scrollY = 400;
    fireEvent.scroll(window);
    expect(bar).toHaveAttribute('data-shrunk');
    window.scrollY = 0;
    fireEvent.scroll(window);
    expect(bar).not.toHaveAttribute('data-shrunk');
  });

  it('el menú del teléfono trae las mismas secciones, el cambio de modo y Crear cuenta gratis', () => {
    renderBar({ ...FLAGS_OFF, blog: true });
    expect(screen.queryByRole('navigation', { name: text.nav.menuLabel })).toBeNull();
    const opener = screen.getByRole('button', { name: text.nav.openMenu });
    expect(opener).toHaveAttribute('aria-expanded', 'false');
    const menu = openMenu();
    expect(opener).toHaveAttribute('aria-expanded', 'true');
    expect(opener).toHaveAccessibleName(text.nav.closeMenu);
    const names = (nav: HTMLElement) =>
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent);
    expect(names(menu)).toEqual(names(screen.getByRole('navigation', { name: text.nav.label })));
    const panel = document.getElementById(opener.getAttribute('aria-controls') ?? '');
    expect(panel).toContainElement(menu);
    const inside = within(panel as HTMLElement);
    expect(inside.getByRole('button', { name: t.theme.toDark })).toBeVisible();
    expect(inside.getByRole('link', { name: text.cta })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
  });

  it('Escape cierra el menú y regresa el foco a su botón', () => {
    renderBar();
    const menu = openMenu();
    within(menu).getByRole('link', { name: text.nav.subjects }).focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('navigation', { name: text.nav.menuLabel })).toBeNull();
    expect(screen.getByRole('button', { name: text.nav.openMenu })).toHaveFocus();
  });

  it('el menú también se cierra al elegir una sección y al tocar fuera', () => {
    renderBar();
    fireEvent.click(within(openMenu()).getByRole('link', { name: text.nav.subjects }));
    expect(screen.queryByRole('navigation', { name: text.nav.menuLabel })).toBeNull();
    openMenu();
    fireEvent.pointerDown(screen.getByText('Afuera'));
    expect(screen.queryByRole('navigation', { name: text.nav.menuLabel })).toBeNull();
  });
});

describe('inicio de la portada', () => {
  const renderHero = () =>
    render(
      <MemoryRouter>
        <Hero />
      </MemoryRouter>,
    );

  it('lleva la frase como único titular, el isotipo sin anunciarse y los dos botones', () => {
    const { container } = renderHero();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      text.hero.titleLines.join(' '),
    );
    expect(container.querySelector('.po-hero__mark')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('link', { name: text.cta })).toBeVisible();
    expect(screen.getByRole('link', { name: text.catalogCta })).toHaveAttribute('href', '/cursos');
  });

  it('la ventana pide una sola captura del visor, la del teléfono o la de computadora, y la oscura en oscuro', () => {
    const { container } = renderHero();
    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute('src', SHOTS['clase-pc'].small);
    expect(images[0]).toHaveAttribute('fetchpriority', 'high');
    const phone = container.querySelector('source');
    expect(phone?.srcset).toContain(SHOTS['clase-tel'].small);
    expect(Number(phone?.getAttribute('width'))).toBe(SHOTS['clase-tel'].width);
    act(() => {
      usePreferences.setState({ theme: 'dark' });
    });
    expect(container.querySelector('img')).toHaveAttribute('src', SHOTS['clase-pc-oscuro'].small);
  });

  it('la primera pantalla se mide con svh y la ventana asoma lo que mide su encabezado, sin un alto fijo', () => {
    const css = readFileSync(resolve(__dirname, 'portada-inicio.css'), 'utf8');
    const rule = (selector: string) =>
      new RegExp(`\\n${selector.replace('.', '\\.')} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    expect(rule('.po-hero__screen')).toMatch(/min-height: 100svh/);
    expect(rule('.po-hero__window')).toMatch(/margin: calc\(-1 \* var\(--po-hero-peek\)/);
    expect(css).not.toMatch(/100vh/);
  });

  it('los recuadros del recorrido van en color sólido', () => {
    const css = readFileSync(resolve(__dirname, 'portada-inicio.css'), 'utf8');
    const rules = [...css.matchAll(/([^{}]*\.po-tour[^{}]*)\{([^{}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(5);
    for (const [, selector, body] of rules) expect(body, selector).not.toMatch(/-gradient\(/);
  });
});

describe('recorrido por dentro', () => {
  const labels = Object.values(text.tour.screens).map((screenText) => screenText.label);
  const selected = () => screen.getByRole('tab', { selected: true });
  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    // Con matchMedia y sin la preferencia de reducir movimiento, como en un navegador
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });

  it('es un grupo de pestañas con una pantalla por recuadro y su panel dice cuál se ve', () => {
    const { container } = render(<Tour />);
    const list = screen.getByRole('tablist', { name: text.tour.tabsLabel });
    const tabs = within(list).getAllByRole('tab');
    expect(tabs.map((tab) => tab.getAttribute('aria-labelledby'))).toHaveLength(labels.length);
    labels.forEach((label, index) => {
      expect(tabs[index]).toHaveAccessibleName(label);
    });
    expect(selected()).toHaveAccessibleName(labels[0] ?? '');
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName(labels[0] ?? '');
    // Al entrar solo se piden la que se ve y la que sigue
    expect(container.querySelectorAll('img[data-shot]')).toHaveLength(2);
    expect(screen.getByText(text.shotsNote)).toBeVisible();
  });

  it('avanza sola y al final vuelve a empezar', () => {
    render(<Tour />);
    for (const label of [...labels.slice(1), labels[0]]) {
      wait(6000);
      expect(selected()).toHaveAccessibleName(label ?? '');
    }
  });

  it('espera con el puntero encima y con el foco adentro, y sigue al salir', () => {
    render(<Tour />);
    const panel = screen.getByRole('tabpanel');
    fireEvent.pointerEnter(panel, { pointerType: 'mouse' });
    wait(20000);
    expect(selected()).toHaveAccessibleName(labels[0] ?? '');
    fireEvent.pointerLeave(panel, { pointerType: 'mouse' });
    fireEvent.focus(selected());
    wait(20000);
    expect(selected()).toHaveAccessibleName(labels[0] ?? '');
    fireEvent.blur(selected());
    wait(6000);
    expect(selected()).toHaveAccessibleName(labels[1] ?? '');
  });

  it('elegir una pantalla la enseña y detiene el recorrido, y el botón lo reanuda', () => {
    render(<Tour />);
    fireEvent.click(screen.getByRole('tab', { name: labels[2] }));
    expect(selected()).toHaveAccessibleName(labels[2] ?? '');
    wait(20000);
    expect(selected()).toHaveAccessibleName(labels[2] ?? '');
    fireEvent.click(screen.getByRole('button', { name: text.tour.play }));
    wait(6000);
    expect(selected()).not.toHaveAccessibleName(labels[2] ?? '');
    fireEvent.click(screen.getByRole('button', { name: text.tour.pause }));
    const stopped = selected();
    wait(20000);
    expect(selected()).toBe(stopped);
  });

  it('las flechas, Inicio y Fin cambian de pantalla y llevan el foco', () => {
    render(<Tour />);
    const last = labels.at(-1) ?? '';
    selected().focus();
    fireEvent.keyDown(selected(), { key: 'ArrowDown' });
    expect(selected()).toHaveAccessibleName(labels[1] ?? '');
    expect(selected()).toHaveFocus();
    fireEvent.keyDown(selected(), { key: 'End' });
    expect(selected()).toHaveAccessibleName(last);
    fireEvent.keyDown(selected(), { key: 'ArrowDown' });
    expect(selected()).toHaveAccessibleName(labels[0] ?? '');
    fireEvent.keyDown(selected(), { key: 'ArrowUp' });
    expect(selected()).toHaveAccessibleName(last);
    fireEvent.keyDown(selected(), { key: 'Home' });
    expect(selected()).toHaveAccessibleName(labels[0] ?? '');
    expect(screen.getAllByRole('tab').filter((tab) => tab.tabIndex === 0)).toHaveLength(1);
  });

  it('con reducir movimiento no avanza y el botón de pausa no sale', () => {
    document.documentElement.dataset.motion = 'off';
    render(<Tour />);
    wait(30000);
    expect(selected()).toHaveAccessibleName(labels[0] ?? '');
    expect(screen.queryByRole('button', { name: text.tour.pause })).toBeNull();
  });

  it('todas las pantallas de los textos tienen su captura', () => {
    render(<Tour />);
    expect(screen.getAllByRole('tab')).toHaveLength(Object.keys(text.tour.screens).length);
    expect(SECTION_IDS.tour).toBe('producto');
  });
});
