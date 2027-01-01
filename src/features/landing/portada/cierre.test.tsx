// @vitest-environment jsdom
// La segunda mitad de la portada. Estudia donde quieras, las cifras, invita y gana, las preguntas, la llamada final y el
// pie, cada una por separado. El armado completo y el orden se prueban en PregradoLanding.test.tsx
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { screenPath } from '@/app/screens';
import { TWO_SUBJECTS } from '@/features/catalog/testCatalog';
import { catalogPath } from '@/features/store/paths';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { legalText } from '@/i18n/legal';
import { Anywhere } from './Anywhere';
import { Faq } from './Faq';
import { catalogFigures } from './figures';
import { FinalCall } from './FinalCall';
import { Footer } from './Footer';
import { Invite } from './Invite';
import { footerLinks, SECTION_IDS } from './sections';
import { Stats } from './Stats';

const text = landingLaneText.pregrado;
const show = (node: ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);

/** jsdom no trae matchMedia. Responde que sí solo a la consulta que se le pida */
const stubMedia = (matching: string) => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === matching,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('estudia donde quieras', () => {
  const devices = text.anywhere.devices;
  const tab = (name: string) => screen.getByRole('tab', { name });
  const front = (container: HTMLElement) =>
    container.querySelector<HTMLElement>('[data-current]')?.dataset.current;
  const shown = (container: HTMLElement) =>
    container.querySelector('[role="tabpanel"][data-active="true"]')?.textContent;

  it('enseña la misma clase en los tres, con capturas perezosas y su lugar reservado', () => {
    const { container } = show(<Anywhere />);
    const shots = [...container.querySelectorAll<HTMLImageElement>('img[data-shot]')];
    expect(shots.map((shot) => shot.dataset.shot)).toEqual([
      'clase-pc',
      'clase-tableta',
      'clase-tel',
    ]);
    for (const shot of shots) {
      expect(shot).toHaveAttribute('loading', 'lazy');
      expect(shot.alt.length).toBeGreaterThan(10);
      expect(Number(shot.getAttribute('height'))).toBeGreaterThan(0);
    }
    expect(screen.getAllByText(text.shotsNote)).toHaveLength(1);
    for (const [title] of text.anywhere.facts) {
      expect(screen.getByRole('heading', { level: 3, name: title })).toBeVisible();
    }
  });

  it('abre en la computadora y el selector cambia quién va al frente y qué dice', () => {
    const { container } = show(<Anywhere />);
    expect(screen.getByRole('tablist', { name: text.anywhere.tabsLabel })).toBeVisible();
    expect(front(container)).toBe('computer');
    expect(tab(devices.computer.label)).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(tab(devices.phone.label));
    expect(front(container)).toBe('phone');
    expect(tab(devices.phone.label)).toHaveAttribute('aria-selected', 'true');
    expect(tab(devices.computer.label)).toHaveAttribute('aria-selected', 'false');
    expect(shown(container)).toContain(devices.phone.text);
  });

  it('en una pantalla angosta abre en el teléfono', () => {
    stubMedia('(max-width: 759px)');
    const { container } = show(<Anywhere />);
    expect(front(container)).toBe('phone');
  });

  it('con teclado se recorre con las flechas, Inicio y Fin, y solo la elegida entra al orden de Tab', () => {
    const { container } = show(<Anywhere />);
    const press = (key: string) => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key });
    };
    tab(devices.computer.label).focus();
    press('ArrowLeft');
    expect(tab(devices.phone.label)).toHaveFocus();
    press('ArrowRight');
    expect(tab(devices.computer.label)).toHaveFocus();
    press('ArrowRight');
    expect(tab(devices.tablet.label)).toHaveFocus();
    expect(front(container)).toBe('tablet');
    press('End');
    expect(tab(devices.phone.label)).toHaveFocus();
    press('Home');
    expect(tab(devices.computer.label)).toHaveFocus();
    expect(screen.getAllByRole('tab').map((node) => node.tabIndex)).toEqual([0, -1, -1]);
  });

  it('tocar un dispositivo también lo trae al frente', () => {
    const { container } = show(<Anywhere />);
    const tablet = container.querySelector('[data-device="tablet"]');
    expect(tablet).not.toBeNull();
    fireEvent.click(tablet as Element);
    expect(front(container)).toBe('tablet');
  });
});

describe('cifras', () => {
  const stat = (name: string) => document.querySelector(`[data-stat="${name}"]`);

  it('dice los años y los alumnos del equipo, y lo que se cuenta del catálogo', () => {
    show(<Stats catalog={TWO_SUBJECTS} now={new Date('2027-01-04T18:00:00Z')} />);
    const published = catalogFigures(TWO_SUBJECTS);
    expect(stat('years')).toHaveTextContent('5 años dando clase');
    expect(stat('students')).toHaveTextContent(`800 ${text.stats.students}`);
    expect(stat('lessons')).toHaveTextContent(String(published?.lessons));
    expect(stat('units')).toHaveTextContent(String(published?.units));
    expect(document.body.textContent).not.toMatch(/ejemplo|provisional/i);
  });

  it('el lector de pantalla oye la cifra final y el conteo queda oculto para él', () => {
    show(<Stats catalog={null} now={new Date('2027-01-04T18:00:00Z')} />);
    const students = stat('students') as HTMLElement;
    expect(students.querySelector('.sr-only')).toHaveTextContent(`800 ${text.stats.students}`);
    expect(students.querySelector('.po-stats__number')).toHaveAttribute('aria-hidden', 'true');
  });

  it('sin catálogo quedan las dos del equipo, sin un cero', () => {
    show(<Stats catalog={null} />);
    expect(document.querySelectorAll('[data-stat]')).toHaveLength(2);
    cleanup();
    show(<Stats catalog={{ subjects: [] }} />);
    expect(document.querySelectorAll('[data-stat]')).toHaveLength(2);
  });
});

describe('invita y gana', () => {
  it('tiene una sola acción, los tres pasos, las condiciones completas y el ejemplo marcado', () => {
    show(<Invite />);
    const section = within(screen.getByRole('region', { name: text.referral.title }));
    const links = section.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName(text.referral.cta);
    expect(links[0]).toHaveAttribute('href', accessLaneText.paths.signUp);
    // El texto trae un espacio que no se parte en 10 %, y Testing Library lee la página con espacios normales
    expect(section.getByText(text.referral.intro.replace(/\s+/g, ' '))).toBeVisible();
    for (const [title, description] of text.referral.steps) {
      expect(section.getByRole('heading', { level: 3, name: title })).toBeVisible();
      expect(section.getByText(description)).toBeVisible();
    }
    expect(section.getByText(text.referral.rules)).toBeVisible();
    expect(section.getByText(text.referral.mock.note)).toBeVisible();
    // El saldo dibujado dice lo mismo que su texto, con la cifra aparte
    const figure = section.getByRole('figure', { name: text.referral.mock.label });
    expect(figure).toHaveTextContent(text.referral.mock.balance);
  });
});

describe('antes de comprar', () => {
  it('trae las preguntas palabra por palabra, con la primera abierta y las demás cerradas', () => {
    const { container } = show(<Faq />);
    const items = [...container.querySelectorAll('details')];
    expect(items.map((item) => item.querySelector('summary')?.textContent)).toEqual(
      text.faq.items.map(([question]) => question),
    );
    expect(items.map((item) => item.querySelector('p')?.textContent)).toEqual(
      text.faq.items.map(([, answer]) => answer),
    );
    expect(items.map((item) => item.open)).toEqual(items.map((_, index) => index === 0));
  });

  it('enlaza la política de devoluciones y la Ayuda', () => {
    show(<Faq />);
    expect(screen.getByRole('link', { name: text.faq.refundsLink })).toHaveAttribute(
      'href',
      LEGAL_REFUNDS_PATH,
    );
    expect(screen.getByRole('link', { name: text.faq.helpLink })).toHaveAttribute(
      'href',
      shellNavText.paths.help,
    );
  });
});

describe('llamada final y pie', () => {
  it('invita a crear la cuenta o ver los cursos, con el inicio real en la computadora', () => {
    const { container } = show(<FinalCall />);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(text.final.title);
    expect(screen.getByRole('link', { name: text.cta })).toHaveAttribute(
      'href',
      accessLaneText.paths.signUp,
    );
    expect(screen.getByRole('link', { name: text.catalogCta })).toHaveAttribute(
      'href',
      catalogPath,
    );
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(container.querySelector('.po-laptop img')).toHaveAttribute('data-shot', 'inicio-pc');
    expect(screen.getByText(text.final.note)).toBeVisible();
  });

  it('el pie lleva el logotipo, el eslogan, las secciones, la cuenta, lo legal y volver arriba', () => {
    show(<Footer links={footerLinks({ plans: false, invite: true, blog: false })} />);
    const foot = within(screen.getByRole('contentinfo'));
    expect(foot.getByRole('img', { name: 'Studiare' })).toBeVisible();
    expect(foot.getByText('Impulsamos tu aprendizaje')).toBeVisible();
    for (const [name, href] of [
      [text.nav.subjects, `#${SECTION_IDS.subjects}`],
      [text.nav.invite, `#${SECTION_IDS.invite}`],
      [text.cta, accessLaneText.paths.signUp],
      [text.nav.login, accessLaneText.paths.signIn],
      [shellNavText.nav.help, shellNavText.paths.help],
      [legalText.links.privacy, screenPath('privacyNotice')],
      [legalText.links.terms, screenPath('terms')],
      [text.footer.refunds, LEGAL_REFUNDS_PATH],
      [text.footer.backToTop, `#${SECTION_IDS.hero}`],
    ] as const) {
      expect(foot.getByRole('link', { name }), name).toHaveAttribute('href', href);
    }
  });
});
