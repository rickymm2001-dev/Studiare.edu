// @vitest-environment jsdom
// La sección Instructores de la portada. Una tarjeta por persona, con foto o iniciales, y nada si está apagada
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FEATURE_FLAGS, isFeatureEnabled } from '@/config/featureFlags';
import { landingLaneText } from '@/i18n/lanes/landing';
import { InstructorsSection } from './InstructorsSection';
import { initialsOf, LANDING_INSTRUCTORS, type LandingInstructor } from './instructors';

afterEach(cleanup);
const text = landingLaneText.pregrado.instructors;

const SAMPLE: LandingInstructor[] = [
  { id: 'uno', name: 'Persona de Prueba', area: 'Materia de prueba' },
  {
    id: 'dos',
    name: 'Otra Persona',
    area: 'Otra materia de prueba',
    photo: { file: 'instructores/otra.webp', alt: 'Retrato de Otra Persona' },
  },
];

describe('InstructorsSection', () => {
  it('pinta una tarjeta por persona con su nombre y su materia', () => {
    render(<InstructorsSection instructors={SAMPLE} enabled />);
    const section = screen.getByRole('region', { name: text.title });
    const cards = within(section).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    const [first, second] = cards;
    if (!first || !second) throw new Error('faltan tarjetas');
    expect(
      within(first).getByRole('heading', { level: 3, name: 'Persona de Prueba' }),
    ).toBeVisible();
    expect(within(first).getByText('Materia de prueba')).toBeVisible();
    // Sin foto van las iniciales, escondidas del lector de pantalla porque el nombre ya se lee
    expect(within(first).getByText('PP')).toHaveAttribute('aria-hidden', 'true');
    expect(within(first).queryByRole('img')).toBeNull();
    expect(within(second).getByRole('img', { name: 'Retrato de Otra Persona' })).toHaveAttribute(
      'src',
      expect.stringContaining('portada/instructores/otra.webp'),
    );
  });

  it.each([
    ['apagada', { instructors: SAMPLE, enabled: false }],
    ['sin nadie en la lista', { instructors: [], enabled: true }],
  ])('%s no pinta nada', (_name, props) => {
    const { container } = render(<InstructorsSection {...props} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('la bandera landingInstructors', () => {
  it('nace prendida en los tres entornos, en producción como en el servidor, y solo en pregrado', () => {
    expect(FEATURE_FLAGS.landingInstructors.defaults).toEqual({
      development: true,
      demo: true,
      production: true,
    });
    const at = (appEnv: 'demo' | 'production', audience: 'pregrado' | 'enarm') =>
      isFeatureEnabled('landingInstructors', { appEnv, stored: null, audience });
    expect(at('production', 'pregrado')).toBe(true);
    expect(at('demo', 'pregrado')).toBe(true);
    expect(at('demo', 'enarm')).toBe(false);
  });
});

describe('la lista de instructores', () => {
  it('trae nombre y materia de cada quien, sin repetidos y sin palabras de otra audiencia', () => {
    expect(LANDING_INSTRUCTORS.length).toBeGreaterThan(0);
    expect(new Set(LANDING_INSTRUCTORS.map((one) => one.id)).size).toBe(LANDING_INSTRUCTORS.length);
    for (const one of LANDING_INSTRUCTORS) {
      expect(one.name.trim()).not.toBe('');
      expect(one.area.trim()).not.toBe('');
      expect(`${one.name} ${one.area}`).not.toMatch(/enarm|residen|especialidad/i);
      if (one.photo) expect(one.photo.alt.trim()).not.toBe('');
    }
  });

  it.each([
    ['Jos Millet', 'JM'],
    ['Noé Ceballos', 'NC'],
    ['Ricardo', 'R'],
    ['  ana maría del   valle ', 'AV'],
    ['', ''],
  ])('las iniciales de %j son %j', (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});
