// @vitest-environment jsdom
// Mi perfil del instructor. Los datos nuevos, cómo va cada parte y lo que le pidió un administrador
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyProfileLoaded, ProfilePanelApi } from '@/features/instructors/loaders';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { profilePreviewText } from '@/i18n/lanes/panels/instructorPeople';
import { InstructorProfileScreen } from './ProfileScreen';

afterEach(cleanup);

const copy = instructorsLaneText.panel;

const profile = {
  slug: 'ana-de-prueba',
  displayName: 'Ana de Prueba',
  tagline: 'Fisióloga',
  bio: 'Semblanza de prueba',
  photoPath: '11111111-1111-4111-8111-111111111111/photo.jpg',
  photoUrl: null,
  discipline: 'Fisiología',
  license: '12345678',
  university: null,
  extras: {},
  birthDate: '1980-05-04',
  bioState: 'review' as const,
  photoState: 'approved' as const,
  published: true,
};

const loaded = (over: Partial<Extract<MyProfileLoaded, { ok: true }>> = {}): MyProfileLoaded => ({
  ok: true,
  profile,
  requests: { bio: false, photo: false },
  ...over,
});

const makeApi = (over: Partial<ProfilePanelApi> = {}) => ({
  load: vi.fn(() => Promise.resolve(loaded())),
  save: vi.fn<ProfilePanelApi['save']>(() => Promise.resolve({ ok: true, approved: false })),
  uploadPhoto: vi.fn<ProfilePanelApi['uploadPhoto']>(() =>
    Promise.resolve({ ok: true, approved: false }),
  ),
  removePhoto: vi.fn<ProfilePanelApi['removePhoto']>(() =>
    Promise.resolve({ ok: true, approved: true }),
  ),
  ...over,
});

describe('Mi perfil', () => {
  it('dice cómo va la página y cada parte', async () => {
    render(<InstructorProfileScreen enabled api={makeApi()} />);
    const states = within(await screen.findByRole('list', { name: copy.statusLabel }));
    const [page, bio, photo] = states.getAllByRole('listitem');
    expect(page).toHaveTextContent(copy.statusPublished);
    expect(bio).toHaveTextContent(copy.states.review);
    expect(photo).toHaveTextContent(copy.states.approved);
    expect(screen.queryByRole('region', { name: copy.requestLabel })).toBeNull();
  });

  it('guarda los datos nuevos y el aviso se queda después de volver a leer', async () => {
    const typing = userEvent.setup();
    const api = makeApi();
    render(<InstructorProfileScreen enabled api={api} />);
    const license = await screen.findByLabelText(copy.licenseLabel);
    expect(screen.getByLabelText(copy.birthDateLabel)).toHaveValue('1980-05-04');
    await typing.clear(license);
    await typing.type(license, '12 AB');
    await typing.click(screen.getByRole('button', { name: copy.save }));
    expect(await screen.findByText(copy.failures.invalid_license)).toBeVisible();
    expect(api.save).not.toHaveBeenCalled();

    await typing.clear(license);
    await typing.type(license, '876 543-21');
    await typing.type(screen.getByLabelText(copy.universityLabel), 'Universidad de Prueba');
    await typing.click(screen.getByRole('button', { name: copy.save }));
    expect(api.save).toHaveBeenCalledWith({
      slug: 'ana-de-prueba',
      displayName: 'Ana de Prueba',
      tagline: 'Fisióloga',
      bio: 'Semblanza de prueba',
      discipline: 'Fisiología',
      license: '87654321',
      university: 'Universidad de Prueba',
      birthDate: '1980-05-04',
    });
    expect(await screen.findByText(copy.savedReview)).toBeVisible();
    expect(await screen.findByLabelText(copy.licenseLabel)).toBeVisible();
    expect(screen.getByText(copy.savedReview)).toBeVisible();
    expect(api.load).toHaveBeenCalledTimes(2);
  });

  it('los seis datos del perfil viajan solo si cambian, limpios al guardarse (lámina 7)', async () => {
    const typing = userEvent.setup();
    const api = makeApi();
    render(<InstructorProfileScreen enabled api={api} />);
    const labels = instructorsLaneText.page.extras;
    const education = await screen.findByLabelText(labels.education);
    expect(screen.getByLabelText(labels.availability)).toHaveValue('');
    // Sin tocarlos, guardar no los manda
    await typing.click(screen.getByRole('button', { name: copy.save }));
    const first = vi.mocked(api.save).mock.calls.at(-1)?.[0];
    expect(first && 'extras' in first).toBe(false);
    await typing.type(await screen.findByLabelText(labels.education), 'Medicina, UNAM');
    await typing.click(screen.getByRole('button', { name: copy.save }));
    expect(api.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ extras: { education: 'Medicina, UNAM' } }),
    );
    expect(education).toBeDefined();
  });

  it('Quitar foto pregunta antes, y Cancelar deja la foto como estaba', async () => {
    const typing = userEvent.setup();
    const api = makeApi();
    render(<InstructorProfileScreen enabled api={api} />);
    await typing.click(await screen.findByRole('button', { name: copy.photoRemove }));
    const dialog = await screen.findByRole('alertdialog', { name: copy.photoRemoveTitle });
    expect(within(dialog).getByText(copy.photoRemoveBody)).toBeVisible();
    // Un solo toque ya no borra la foto pública
    expect(api.removePhoto).not.toHaveBeenCalled();
    await typing.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.removePhoto).not.toHaveBeenCalled();
    expect(screen.queryByText(copy.photoRemoved)).toBeNull();
  });

  it('Quitar foto la quita solo después de confirmar', async () => {
    const typing = userEvent.setup();
    const api = makeApi();
    render(<InstructorProfileScreen enabled api={api} />);
    await typing.click(await screen.findByRole('button', { name: copy.photoRemove }));
    const dialog = await screen.findByRole('alertdialog', { name: copy.photoRemoveTitle });
    await typing.click(within(dialog).getByRole('button', { name: copy.photoRemoveConfirm }));
    expect(api.removePhoto).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(copy.photoRemoved)).toBeVisible();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('muestra arriba lo que le pidieron, aunque todavía no tenga perfil', async () => {
    const api = makeApi({
      load: () => Promise.resolve(loaded({ profile: null, requests: { bio: true, photo: true } })),
    });
    render(<InstructorProfileScreen enabled api={api} />);
    const notice = within(await screen.findByRole('region', { name: copy.requestLabel }));
    expect(notice.getByText(copy.requestBio)).toBeVisible();
    expect(notice.getByText(copy.requestPhoto)).toBeVisible();
    expect(screen.getByText(copy.statusNew)).toBeVisible();
  });

  it('Ver mi página abre lo autorizado, sin pedirlo antes', async () => {
    const loadPublic = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        instructor: {
          ...profile,
          displayName: 'Ana Autorizada',
          university: 'Universidad de Prueba',
          extras: { education: 'Medicina, de prueba' },
          courses: [
            {
              subjectSlug: 'fisiologia',
              subjectTitle: 'Fisiología',
              blockSlug: 'renal',
              blockTitle: 'Renal',
            },
          ],
        },
      }),
    );
    const user = userEvent.setup();
    render(<InstructorProfileScreen enabled api={makeApi()} loadPublic={loadPublic} />);
    const open = await screen.findByRole('button', { name: profilePreviewText.open });
    expect(loadPublic).not.toHaveBeenCalled();
    await user.click(open);
    const drawer = within(await screen.findByRole('dialog', { name: profilePreviewText.title }));
    expect(await drawer.findByText('Ana Autorizada')).toBeVisible();
    // Los mismos títulos y los mismos datos que la página pública
    const { aboutTitle, factsTitle, coursesTitle } = instructorsLaneText.page;
    for (const name of [aboutTitle, factsTitle, coursesTitle]) {
      expect(drawer.getByRole('heading', { name })).toBeVisible();
    }
    expect(drawer.getByRole('img', { name: instructorsLaneText.verified })).toBeVisible();
    const facts = drawer.getAllByRole('definition').map((item) => item.textContent);
    expect(facts).toEqual([
      'Medicina, de prueba',
      'Fisiología',
      '12345678',
      'Universidad de Prueba',
    ]);
    expect(drawer.getByText('Renal', { selector: 'li' })).toBeVisible();
    // La línea no sale en esa página, así que se dice dónde se ve
    expect(drawer.getByText(profilePreviewText.taglineWhere)).toBeVisible();
    expect(loadPublic).toHaveBeenCalledWith('ana-de-prueba');
    expect(
      drawer.getByRole('link', { name: new RegExp(profilePreviewText.openPublic) }),
    ).toHaveAttribute('href', '/instructores/ana-de-prueba');
  });

  it('si no se puede leer el perfil lo dice así, sin hablar de guardar, y deja intentar otra vez', async () => {
    const user = userEvent.setup();
    const load = vi
      .fn<ProfilePanelApi['load']>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValueOnce({ ok: false, reason: 'unauthorized' })
      .mockResolvedValue(loaded());
    render(<InstructorProfileScreen enabled api={makeApi({ load })} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.loadFailed);
    expect(screen.queryByText(copy.failures.failed)).toBeNull();
    await user.click(screen.getByRole('button', { name: copy.retry }));
    // Los fallos con nombre siguen diciendo el suyo
    expect(await screen.findByText(copy.failures.unauthorized)).toBeVisible();
    await user.click(screen.getByRole('button', { name: copy.retry }));
    expect(await screen.findByLabelText(copy.nameLabel)).toHaveValue('Ana de Prueba');
  });

  it('con la bandera apagada no pide nada', () => {
    const api = makeApi();
    const { container } = render(<InstructorProfileScreen enabled={false} api={api} />);
    expect(container).toBeEmptyDOMElement();
    expect(api.load).not.toHaveBeenCalled();
  });
});
