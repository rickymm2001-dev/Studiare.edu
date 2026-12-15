// @vitest-environment jsdom
// Perfiles de instructores, un panel de Administración. Publicar y despublicar, y la bandera apagada. Los perfiles son
// de prueba
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminProfileView, ProfileAdminApi } from '@/features/instructors/loaders';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { InstructorProfilesAdminScreen } from './InstructorProfilesAdminScreen';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const copy = instructorsLaneText.admin;
const PROFILE: AdminProfileView = {
  userId: '11111111-1111-4111-8111-111111111111',
  slug: 'instructora-de-prueba',
  displayName: 'Instructora de prueba',
  tagline: 'Línea de relleno',
  bio: '',
  photoUrl: null,
  published: false,
  updatedAt: '2027-01-10T12:00:00.000Z',
};

const fakeApi = (over: Partial<ProfileAdminApi> = {}): ProfileAdminApi => ({
  list: vi.fn(() => Promise.resolve({ ok: true as const, profiles: [PROFILE] })),
  publish: vi.fn(() => Promise.resolve({ ok: true as const, changed: true })),
  ...over,
});
const show = (api: ProfileAdminApi, enabled = true) =>
  render(
    <MemoryRouter>
      <InstructorProfilesAdminScreen api={api} enabled={enabled} />
    </MemoryRouter>,
  );

describe('InstructorProfilesAdminScreen', () => {
  it('con la bandera apagada no pinta ni pide nada', () => {
    const api = fakeApi();
    const { container } = show(api, false);
    expect(container).toBeEmptyDOMElement();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('publica el perfil que espera revisión y lo dice', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    show(api);
    expect(await screen.findByText(copy.reviewBadge)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: copy.publishFor(PROFILE.displayName) }));
    await waitFor(() => {
      expect(api.publish).toHaveBeenCalledWith(PROFILE.userId, true);
    });
    expect(await screen.findByText(copy.published)).toBeInTheDocument();
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('una falla de la lista se dice y se reintenta', async () => {
    const list = vi
      .fn<ProfileAdminApi['list']>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValue({ ok: true, profiles: [] });
    const user = userEvent.setup();
    show(fakeApi({ list }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.errorBody);
    await user.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByText(copy.empty)).toBeInTheDocument();
  });
});
