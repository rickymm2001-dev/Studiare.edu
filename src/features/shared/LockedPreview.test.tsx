// @vitest-environment jsdom
// Los candados en pregrado. Sin planes a la venta dicen que llegan pronto, y con ellos llevan al catálogo. Nunca a la
// suscripción del ENARM ni a su prueba gratis, aunque la cuenta todavía la tenga. Los del ENARM se prueban en
// tests/enarm-en-pausa
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { writeStoredFlags } from '@/config/featureFlags';
import {
  resetAnalytics,
  setAnalyticsConsent,
  setAnalyticsSink,
  type AnalyticsRecord,
} from '@/data/analytics/catalog';
import { t } from '@/i18n/es-MX';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { LockedNote, LockedPreview } from './LockedPreview';

// El botón del ENARM como lo vería una cuenta con la prueba disponible
vi.mock('./useLockedCta', () => ({
  useLockedCta: () => ({ label: 'Prueba 7 días gratis', path: '/suscripcion?plan=mensual' }),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetAnalytics();
});

const preview = (
  <LockedPreview
    id="candado"
    title="Función de prueba"
    intro="Qué es"
    points={['Lo que trae']}
    feature="import_decks"
  />
);
const note = <LockedNote feature="catalog">Aviso corto de prueba</LockedNote>;

describe.runIf(isPregradoBuild())('los candados en pregrado', () => {
  it.each([
    ['la vista previa', preview],
    ['el aviso corto', note],
  ])('%s dice que los planes llegan pronto, sin ningún botón', (_label, lock) => {
    render(<MemoryRouter>{lock}</MemoryRouter>);
    expect(screen.getByText(t.freePlan.soon)).toBeVisible();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['la vista previa', preview],
    ['el aviso corto', note],
  ])('con los planes a la venta %s lleva al catálogo', (_label, lock) => {
    writeStoredFlags({ coursePlans: true });
    render(<MemoryRouter>{lock}</MemoryRouter>);
    expect(screen.getByRole('link', { name: t.billing.featureSeePlans })).toHaveAttribute(
      'href',
      shellNavText.paths.catalog,
    );
    expect(screen.queryByText(t.freePlan.soon)).toBeNull();
  });

  it('la vista previa es una región con su nombre y lo que trae la función', () => {
    render(<MemoryRouter>{preview}</MemoryRouter>);
    expect(screen.getByRole('region', { name: 'Función de prueba' })).toBeVisible();
    expect(screen.getByRole('listitem')).toHaveTextContent('Lo que trae');
  });

  it('se miden una vez cada uno, con solo cuál es, aunque no haya planes a la venta', () => {
    const seen: AnalyticsRecord[] = [];
    setAnalyticsSink((record) => seen.push(record));
    setAnalyticsConsent(true);
    render(
      <MemoryRouter>
        {preview}
        {note}
      </MemoryRouter>,
    );
    expect(seen.map((record) => [record.event, record.properties])).toEqual([
      ['paywall_viewed', { feature: 'import_decks' }],
      ['paywall_viewed', { feature: 'catalog' }],
    ]);
  });
});
