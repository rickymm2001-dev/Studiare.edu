// @vitest-environment jsdom
// Tarjeta de Inicio. Su carga, su falla con Reintentar aunque la lectura truene, lo que el servidor todavía no tiene y su
// enlace. Una que falla no se lleva a la de al lado
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Receipt } from 'lucide-react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { panelFrameText } from '@/i18n/lanes/panelFrame';
import { HomeCard, type HomeResult } from './HomeCard';

afterEach(cleanup);
const text = panelFrameText.card;
type Load = () => Promise<HomeResult<string>>;

const card = (title: string, load: Load, version = 0) => (
  <HomeCard
    title={title}
    period="Últimos 7 días"
    icon={Receipt}
    link={{ to: '/panel/ventas', label: `Ir a ${title}` }}
    load={load}
    version={version}
  >
    {(value) => <p>{value}</p>}
  </HomeCard>
);
const region = (title: string) => within(screen.getByRole('region', { name: title }));

describe('HomeCard', () => {
  it('dice su periodo y a dónde lleva desde que carga', () => {
    render(<MemoryRouter>{card('Uno', () => new Promise(() => undefined))}</MemoryRouter>);
    const one = region('Uno');
    expect(one.getByText('Últimos 7 días')).toBeVisible();
    expect(one.getByText(text.loading('Uno'))).toBeInTheDocument();
    expect(one.getByRole('link', { name: 'Ir a Uno' })).toHaveAttribute('href', '/panel/ventas');
  });

  it('una que truena lo dice y se reintenta sola, sin tocar a la otra', async () => {
    const broken = vi
      .fn<Load>()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue({ ok: true, value: 'Ya cargó' });
    const fine = vi.fn<Load>(() => Promise.resolve({ ok: true, value: 'Todo bien' }));
    render(
      <MemoryRouter>
        {card('Uno', broken)}
        {card('Dos', fine)}
      </MemoryRouter>,
    );
    expect(await region('Uno').findByRole('alert')).toHaveTextContent(text.failed);
    expect(await region('Dos').findByText('Todo bien')).toBeVisible();
    await userEvent.setup().click(screen.getByRole('button', { name: text.retryFor('Uno') }));
    expect(await region('Uno').findByText('Ya cargó')).toBeVisible();
    expect(fine).toHaveBeenCalledTimes(1);
  });

  it('lo que el servidor todavía no tiene no es una falla ni se reintenta', async () => {
    render(
      <MemoryRouter>
        {card('Uno', () => Promise.resolve({ ok: false, missing: true }))}
      </MemoryRouter>,
    );
    expect(await screen.findByText(text.missing)).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('volver a leer no quita lo que ya se veía', async () => {
    const load = vi
      .fn<Load>()
      .mockResolvedValueOnce({ ok: true, value: 'Primero' })
      .mockImplementation(() => new Promise(() => undefined));
    const view = render(<MemoryRouter>{card('Uno', load)}</MemoryRouter>);
    expect(await screen.findByText('Primero')).toBeVisible();
    view.rerender(<MemoryRouter>{card('Uno', load, 1)}</MemoryRouter>);
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Primero')).toBeVisible();
  });
});
