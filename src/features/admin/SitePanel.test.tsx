// @vitest-environment jsdom
// Sitio y registros, el panel que rescata dos tarjetas que estaban en pantallas del ENARM sin ruta. Aquí se prueba que
// las dos salen y leen con la cuenta de la nube de un admin. Lo que hace cada una por dentro tiene su propia prueba
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCloud } from '@/app/cloudState';
import { adminText } from '@/i18n/admin';
import { t } from '@/i18n/es-MX';
import { SitePanel } from './SitePanel';

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

const errors = adminText.clientErrors;
const sources = t.accounts.admin.sources;

const errorRow = {
  day: '2027-01-12',
  fingerprint: 'aaaaaaaa11111111',
  kind: 'render',
  message: 'Error de prueba al abrir una clase',
  stack: 'at f (https://ejemplo.mx/assets/a.js:10:200)',
  screen: '/cursos',
  version: 'abc1234',
  occurrences: 3,
  first_seen: '2027-01-12T10:00:00Z',
  last_seen: '2027-01-12T11:00:00Z',
};

function fakeCloud(rpcError: { code: string } | null = null) {
  const limit = vi.fn(() => Promise.resolve({ data: [errorRow], error: null }));
  const rpc = vi.fn((name: string) =>
    Promise.resolve(
      rpcError
        ? { data: null, error: rpcError }
        : {
            data:
              name === 'admin_signup_source_counts'
                ? [{ channel: 'friend', total: 4 }]
                : [{ code: 'PRUEBA', total: 2 }],
            error: null,
          },
    ),
  );
  holder.cloud = { from: () => ({ select: () => ({ order: () => ({ limit }) }) }), rpc };
  return { limit, rpc };
}

beforeEach(() => {
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: 'a', email: 'a@ejemplo.mx', role: 'admin', alias: null },
    },
  });
});
afterEach(() => {
  cleanup();
  holder.cloud = null;
  useCloud.setState({ state: { status: 'off' } });
});

describe('SitePanel', () => {
  it('muestra los errores del navegador y cómo nos conocieron, cada uno con lo que leyó', async () => {
    const { limit, rpc } = fakeCloud();
    render(<SitePanel />);
    const errorsCard = screen.getByRole('region', { name: errors.title });
    expect(
      await within(errorsCard).findByText('Error de prueba al abrir una clase'),
    ).toBeInTheDocument();
    expect(within(errorsCard).getByText(errors.kinds.render)).toBeInTheDocument();
    const sourcesCard = screen.getByRole('region', { name: sources.title });
    expect(await within(sourcesCard).findByText(sources.people(4))).toBeInTheDocument();
    expect(within(sourcesCard).getByText('PRUEBA')).toBeInTheDocument();
    expect(limit).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls.map(([name]) => name).sort()).toEqual([
      'admin_influencer_code_counts',
      'admin_signup_source_counts',
    ]);
  });

  it('si una lectura falla, esa tarjeta lo dice y la otra sigue', async () => {
    fakeCloud({ code: '42501' });
    render(<SitePanel />);
    const sourcesCard = screen.getByRole('region', { name: sources.title });
    expect(await within(sourcesCard).findByRole('alert')).toBeInTheDocument();
    const errorsCard = screen.getByRole('region', { name: errors.title });
    expect(
      await within(errorsCard).findByText('Error de prueba al abrir una clase'),
    ).toBeInTheDocument();
  });

  it('sin la cuenta de la nube los errores explican qué falta, sin romper el panel', () => {
    useCloud.setState({ state: { status: 'off' } });
    render(<SitePanel />);
    expect(screen.getByText(errors.needsCloud)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: sources.title })).toBeInTheDocument();
  });
});
