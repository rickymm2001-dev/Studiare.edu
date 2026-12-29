// Los cargadores del registro anticipado con la nube caída. La portada y la tienda se quedan sin cursos próximos, y la
// página del registro se entera del fallo para dejar volver a intentar
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultLoadUpcoming, loadUpcomingOrThrow } from './loaders';

const holder = vi.hoisted((): { cloud: unknown; configured: boolean } => ({
  cloud: null,
  configured: true,
}));
vi.mock('@/app/cloudState', () => ({ whenSessionChecked: () => Promise.resolve() }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  loadCloud: () => Promise.resolve(holder.cloud),
  cloudConfigured: () => holder.configured,
}));

const cloudWith = (reply: { data: unknown; error: unknown }) => ({
  rpc: () => Promise.resolve(reply),
});

beforeEach(() => {
  holder.cloud = null;
  holder.configured = true;
});

describe('cargar los cursos próximos', () => {
  it('sin conexión, la página del registro lo sabe y las demás pantallas solo se quedan sin cursos', async () => {
    holder.cloud = cloudWith({ data: null, error: { message: 'Failed to fetch' } });
    await expect(loadUpcomingOrThrow()).rejects.toThrow();
    expect(await defaultLoadUpcoming()).toEqual([]);
  });

  it('no poder bajar el cliente de la nube también es un fallo', async () => {
    await expect(loadUpcomingOrThrow()).rejects.toThrow();
    expect(await defaultLoadUpcoming()).toEqual([]);
  });

  it('sin nube configurada, o con la lista vacía, de verdad no hay cursos', async () => {
    holder.configured = false;
    expect(await loadUpcomingOrThrow()).toEqual([]);
    holder.cloud = cloudWith({ data: [], error: null });
    expect(await loadUpcomingOrThrow()).toEqual([]);
  });
});
