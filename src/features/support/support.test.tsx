// @vitest-environment jsdom
// Seguimiento por WhatsApp y Meet, del lado del alumno y del staff, con la API inyectada y sin red
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CourseSupportApi,
  MySubjectSupport,
  PublicSupport,
  StaffStudyGroup,
  StaffSupportSettings,
} from '@/data/catalog/courseSupport';
import type { AccessEntry } from '@/data/catalog/myCourses';
import { addToCart, resetCartMemory } from '@/data/commerce/cartStore';
import { indexProducts } from '@/features/catalog/next/CourseScreenModel';
import { BIO, COURSES } from '@/features/catalog/next/CourseScreenTestKit';
import { CartSupportMessages, CartTable } from '@/features/cart/CartPanel';
import { courseDetailLaneText } from '@/i18n/lanes/courseDetail';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { supportLaneText } from '@/i18n/lanes/support';
import { JoinGroupScreen } from './JoinGroupScreen';
import { MySupportSection } from './MySupportSection';
import { SupportPerks } from './SupportPerks';
import { SupportStaffScreen } from './SupportStaffScreen';

const text = supportLaneText;
const NOW = new Date('2026-12-16T00:00:00Z');
const first = COURSES.subjects[0];
if (!first) throw new Error('sin curso de prueba');
const subject = first;
const index = indexProducts(COURSES);

beforeEach(() => {
  localStorage.clear();
  resetCartMemory();
});
afterEach(() => {
  cleanup();
});

const publicSupport: PublicSupport = {
  replyHoursMin: 4,
  replyHoursMax: 6,
  serviceHours: 'de 8 a 22 h',
  liveThresholdPct: 50,
  hasLive: true,
  groupMax: 8,
  instructorName: 'Dra. Prueba',
  instructorCredential: 'Médica de prueba en Medicina Interna',
  liveSlot: { weekday: 4, time: '20:00', minutes: 60 },
};

function fakeApi(overrides: Partial<CourseSupportApi> = {}): CourseSupportApi {
  const no = () => Promise.resolve({ ok: false as const, reason: 'failed' as const });
  return {
    loadPublic: () => Promise.resolve({ ok: true, support: publicSupport }),
    loadMine: () => Promise.resolve({ ok: true, subjects: [] }),
    createGroup: no,
    previewGroup: no,
    joinGroup: no,
    leaveGroup: no,
    loadStaff: no,
    saveStaff: no,
    loadGroups: no,
    saveGroupLive: no,
    renameGroup: no,
    loadGroupMembers: no,
    removeGroupMember: no,
    dissolveGroup: no,
    ...overrides,
  };
}

const grant = (patch: Partial<AccessEntry>): AccessEntry => ({
  scope: 'lesson',
  subjectId: null,
  blockId: null,
  lessonId: BIO.lesson5,
  title: null,
  subjectTitle: null,
  startsAt: '2026-12-01T00:00:00Z',
  endsAt: '2027-12-01T00:00:00Z',
  source: 'purchase',
  ...patch,
});

function perks(access: AccessEntry[] = [], api = fakeApi()) {
  return render(
    <MemoryRouter>
      <SupportPerks subject={subject} access={access} now={NOW} index={index} api={api} />
    </MemoryRouter>,
  );
}

describe('la franja del seguimiento en la ficha', () => {
  it('vende los dos niveles con la ventana de respuesta, el horario y la sesión semanal', async () => {
    perks();
    const region = await screen.findByRole('region', { name: text.perks.title });
    expect(within(region).getByText(text.perks.tiers.whatsapp.title)).toBeVisible();
    expect(within(region).getByText(text.perks.tiers.group.title)).toBeVisible();
    expect(within(region).getByText(text.perks.tiers.group.badge(50))).toBeVisible();
    // Desde la lámina 3 del 16 de diciembre de 2026 la ficha ya no muestra la formación del instructor
    expect(within(region).queryByText(publicSupport.instructorCredential ?? '')).toBeNull();
    expect(within(region).getByText(text.perks.slot(4, '20:00'))).toBeVisible();
    expect(
      within(region).getByText(text.perks.tiers.whatsapp.body(4, 6), { exact: false }),
    ).toBeVisible();
    // Nunca un número de teléfono en lo público
    expect(region.textContent).not.toMatch(/\+52|wa\.me/);
  });

  it('sin seguimiento prendido no pinta nada', async () => {
    const api = fakeApi({ loadPublic: () => Promise.resolve({ ok: true, support: null }) });
    const { container } = perks([], api);
    await waitFor(() => {
      expect(container.querySelector('[data-support-perks]')).toBeNull();
    });
  });

  it('con una clase dice cuánto falta y con el carrito dice qué desbloquea', async () => {
    perks([grant({})]);
    expect(await screen.findByText(text.perks.status.whatsapp(30))).toBeVisible();
    cleanup();
    addToCart(BIO.unitAProduct);
    perks([grant({})]);
    expect(await screen.findByText(text.perks.cart.unlocks(100))).toBeVisible();
  });

  it('con la materia completa dice que ya tiene todo', async () => {
    perks([grant({ scope: 'subject', subjectId: BIO.subject, lessonId: null })]);
    expect(await screen.findByText(text.perks.status.group)).toBeVisible();
  });
});

describe('un curso sin enlace de sesión guardado', () => {
  const noLive = () =>
    fakeApi({
      loadPublic: () =>
        Promise.resolve({ ok: true, support: { ...publicSupport, hasLive: false } }),
    });

  it('la ficha solo ofrece el WhatsApp, sin la tarjeta ni el horario de la sesión', async () => {
    perks([], noLive());
    const region = await screen.findByRole('region', { name: text.perks.title });
    expect(within(region).getByText(text.perks.tiers.whatsapp.title)).toBeVisible();
    expect(region.querySelector('[data-tier="group"]')).toBeNull();
    expect(within(region).queryByText(text.perks.tiers.group.title)).toBeNull();
    expect(within(region).queryByText(text.perks.slot(4, '20:00'))).toBeNull();
    expect(within(region).getByText(text.perks.fineNoLive)).toBeVisible();
    expect(region.textContent).not.toMatch(/en vivo|Meet/i);
  });

  it('con una clase, con el carrito y con todo el curso nunca empuja a la sesión', async () => {
    perks([grant({})], noLive());
    expect(await screen.findByText(text.perks.status.whatsappOnly)).toBeVisible();
    cleanup();
    addToCart(BIO.unitAProduct);
    perks([], noLive());
    expect(await screen.findByText(text.perks.cart.whatsappOnly)).toBeVisible();
    cleanup();
    perks([grant({ scope: 'subject', subjectId: BIO.subject, lessonId: null })], noLive());
    const region = await screen.findByRole('region', { name: text.perks.title });
    expect(within(region).getByText(text.perks.status.whatsappOnly)).toBeVisible();
    expect(region.textContent).not.toMatch(/en vivo|Meet/i);
  });

  it('el carrito lleva el renglón del WhatsApp y ningún mensaje de la sesión', () => {
    const note = {
      subjectId: 'S1',
      subjectTitle: 'Biología de prueba',
      tier: 'whatsapp' as const,
      message: null,
    };
    const { container } = render(
      <>
        <h2 id="carrito">Tu carrito</h2>
        <CartTable headingId="carrito" rows={[]} notes={[note]} />
        <CartSupportMessages notes={[note]} />
      </>,
    );
    const cart = courseDetailLaneText.cart;
    expect(screen.getByText(cart.perks.whatsapp)).toBeVisible();
    expect(screen.queryByText(cart.perks.live)).toBeNull();
    expect(container.querySelector('[data-cart-support]')).toBeNull();
  });

  it('en Mis cursos no invita a completar el curso para una sesión que no existe', async () => {
    mySection(
      fakeApi({
        loadMine: () => Promise.resolve({ ok: true, subjects: [mine({ hasLive: false })] }),
      }),
    );
    expect(
      await screen.findByRole('link', {
        name: text.mine.whatsappLabel('Dra. Prueba', 'Biología de prueba'),
      }),
    ).toBeVisible();
    expect(screen.queryByText(text.mine.upsell(30))).toBeNull();
    expect(screen.queryByRole('link', { name: text.mine.upsellLink })).toBeNull();
  });

  it('con el porcentaje de la sesión dice Sin sesión semanal y no promete un enlace', async () => {
    mySection(
      fakeApi({
        loadMine: () =>
          Promise.resolve({
            ok: true,
            subjects: [mine({ coveragePct: 80, tier: 'group', hasLive: false })],
          }),
      }),
    );
    expect(await screen.findByText(text.staff.status.noLive)).toBeVisible();
    expect(screen.queryByText(text.mine.live.pending)).toBeNull();
    // El día y la hora de una sesión sin enlace tampoco se anuncian
    expect(screen.queryByText(text.slot(4, '20:00'), { exact: false })).toBeNull();
    expect(
      screen.queryByRole('link', { name: text.mine.live.joinLabel('Biología de prueba') }),
    ).toBeNull();
  });
});

const mine = (patch: Partial<MySubjectSupport> = {}): MySubjectSupport => ({
  subjectId: BIO.subject,
  subjectSlug: 'biologia-de-prueba',
  subjectTitle: 'Biología de prueba',
  instructorName: 'Dra. Prueba',
  instructorCredential: null,
  coveragePct: 20,
  liveThresholdPct: 50,
  tier: 'whatsapp',
  whatsapp: '+525512345678',
  replyHoursMin: 4,
  replyHoursMax: 6,
  serviceHours: null,
  liveUrl: null,
  liveSlot: { weekday: 4, time: '20:00', minutes: 60 },
  hasLive: true,
  groupMax: 3,
  group: null,
  ...patch,
});

function mySection(api: CourseSupportApi) {
  return render(
    <MemoryRouter>
      <MySupportSection api={api} now={() => NOW} origin="https://studiare.test" />
    </MemoryRouter>,
  );
}

describe('Tu instructor en Mis cursos', () => {
  it('con WhatsApp abre el chat con el mensaje escrito e invita a completar el curso', async () => {
    mySection(fakeApi({ loadMine: () => Promise.resolve({ ok: true, subjects: [mine()] }) }));
    const chat = await screen.findByRole('link', {
      name: text.mine.whatsappLabel('Dra. Prueba', 'Biología de prueba'),
    });
    expect(chat.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/525512345678\?text=/);
    expect(screen.getByText(text.mine.upsell(30))).toBeVisible();
    expect(screen.getByRole('link', { name: text.mine.upsellLink })).toHaveAttribute(
      'href',
      '/cursos/biologia-de-prueba',
    );
    expect(screen.queryByText(text.mine.live.title)).toBeNull();
  });

  it('con la sesión en vivo da Meet y Google Calendar, y arma un grupo', async () => {
    const createGroup = vi.fn(() => Promise.resolve({ ok: true as const, code: 'ABCD2345' }));
    const loadMine = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        subjects: [
          mine({
            coveragePct: 80,
            tier: 'group',
            liveUrl: 'https://meet.google.com/abc-defg-hij',
          }),
        ],
      }),
    );
    mySection(fakeApi({ loadMine, createGroup }));
    expect(
      await screen.findByRole('link', { name: text.mine.live.joinLabel('Biología de prueba') }),
    ).toHaveAttribute('href', 'https://meet.google.com/abc-defg-hij');
    const calendar = screen.getByRole('link', {
      name: text.mine.live.calendarLabel('Biología de prueba'),
    });
    expect(calendar.getAttribute('href')).toContain('calendar.google.com');
    expect(
      screen.getByText(text.mine.live.next('17 de diciembre'), { exact: false }),
    ).toBeVisible();

    fireEvent.change(screen.getByLabelText(text.mine.group.nameLabel), {
      target: { value: 'ab' },
    });
    fireEvent.click(screen.getByRole('button', { name: text.mine.group.create }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.mine.errors.invalid_name);
    fireEvent.change(screen.getByLabelText(text.mine.group.nameLabel), {
      target: { value: 'Los Mitocondrios' },
    });
    fireEvent.click(screen.getByRole('button', { name: text.mine.group.create }));
    await waitFor(() => {
      expect(createGroup).toHaveBeenCalledWith(BIO.subject, 'Los Mitocondrios');
    });
    await waitFor(() => {
      expect(loadMine).toHaveBeenCalledTimes(2);
    });
  });

  it('en su grupo invita por WhatsApp con el enlace y puede salir', async () => {
    const leaveGroup = vi.fn(() => Promise.resolve({ ok: true as const }));
    mySection(
      fakeApi({
        leaveGroup,
        loadMine: () =>
          Promise.resolve({
            ok: true,
            subjects: [
              mine({
                coveragePct: 100,
                tier: 'group',
                group: {
                  id: 'g1',
                  name: 'Los Mitocondrios',
                  code: 'ABCD2345',
                  members: ['Ana', 'Alumno'],
                  isMine: true,
                  liveUrl: null,
                  liveSlot: null,
                },
              }),
            ],
          }),
      }),
    );
    const invite = await screen.findByRole('link', { name: text.mine.group.invite });
    expect(decodeURIComponent(invite.getAttribute('href') ?? '')).toContain(
      'https://studiare.test/grupo/ABCD2345',
    );
    // En lo angosto el grupo empieza plegado
    fireEvent.click(screen.getByText(text.mine.group.title));
    expect(screen.getByText(text.mine.group.members(2, 3))).toBeVisible();
    expect(screen.getByText(text.mine.live.pending)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.mine.group.leave }));
    fireEvent.click(screen.getByRole('button', { name: text.mine.group.leaveYes }));
    await waitFor(() => {
      expect(leaveGroup).toHaveBeenCalledWith(BIO.subject);
    });
  });

  it('sin cursos con seguimiento no pinta nada', async () => {
    const { container } = mySection(fakeApi());
    await waitFor(() => {
      expect(container.querySelector('[data-my-support]')).toBeNull();
    });
  });
});

function joinAt(api: CourseSupportApi, code = 'abcd2345') {
  return render(
    <MemoryRouter initialEntries={[`/grupo/${code}`]}>
      <Routes>
        <Route path="/grupo/:code" element={<JoinGroupScreen api={api} enabled />} />
      </Routes>
    </MemoryRouter>,
  );
}

const preview = {
  groupName: 'Los Mitocondrios',
  subjectId: BIO.subject,
  subjectSlug: 'biologia-de-prueba',
  subjectTitle: 'Biología de prueba',
  members: 2,
  groupMax: 8,
  liveThresholdPct: 50,
  myCoveragePct: 80,
  alreadyMember: false,
  full: false,
};

describe('invitación a un grupo', () => {
  it('con el porcentaje entra con un toque', async () => {
    const joinGroup = vi.fn(() => Promise.resolve({ ok: true as const, subjectId: BIO.subject }));
    const previewGroup = vi.fn(() => Promise.resolve({ ok: true as const, preview }));
    joinAt(fakeApi({ previewGroup, joinGroup }));
    fireEvent.click(await screen.findByRole('button', { name: text.join.joinButton }));
    expect(await screen.findByText(text.join.joined)).toBeVisible();
    expect(previewGroup).toHaveBeenCalledWith('ABCD2345');
    expect(joinGroup).toHaveBeenCalledWith('ABCD2345');
  });

  it('sin el porcentaje invita a completar el curso', async () => {
    joinAt(
      fakeApi({
        previewGroup: () =>
          Promise.resolve({ ok: true, preview: { ...preview, myCoveragePct: 20 } }),
      }),
    );
    expect(await screen.findByText(text.join.needsMore(50, 20))).toBeVisible();
    expect(screen.getByRole('link', { name: text.join.goToCourse })).toHaveAttribute(
      'href',
      '/cursos/biologia-de-prueba',
    );
    expect(screen.queryByRole('button', { name: text.join.joinButton })).toBeNull();
  });

  it('un código que no existe lo dice', async () => {
    joinAt(fakeApi({ previewGroup: () => Promise.resolve({ ok: true, preview: null }) }));
    expect(await screen.findByText(text.join.notFound)).toBeVisible();
  });

  it('si no se pudo leer el grupo lo dice y Reintentar lo vuelve a pedir', async () => {
    const previewGroup = vi
      .fn<CourseSupportApi['previewGroup']>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValueOnce({ ok: true, preview });
    joinAt(fakeApi({ previewGroup }));
    expect(await screen.findByText(text.mine.errors.failed)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.join.joinButton })).toBeNull();
    // La base contestó que falló
    fireEvent.click(screen.getByRole('button', { name: text.mine.errors.retry }));
    await waitFor(() => {
      expect(previewGroup).toHaveBeenCalledTimes(2);
    });
    // La red se cayó. Sigue habiendo cómo reintentar
    fireEvent.click(await screen.findByRole('button', { name: text.mine.errors.retry }));
    expect(await screen.findByRole('button', { name: text.join.joinButton })).toBeVisible();
    expect(previewGroup).toHaveBeenCalledTimes(3);
    expect(screen.queryByText(text.mine.errors.failed)).toBeNull();
  });
});

const settings: StaffSupportSettings = {
  active: false,
  whatsapp: '',
  replyHoursMin: 4,
  replyHoursMax: 6,
  serviceHours: '',
  liveThresholdPct: 50,
  liveUrl: '',
  liveWeekday: null,
  liveTime: '',
  liveMinutes: 60,
  groupMax: 8,
  instructorCredential: '',
};

describe('el panel del staff', () => {
  it('el instructor prende y apaga con un clic, y la base pide antes el WhatsApp', async () => {
    const saveStaff = vi
      .fn<CourseSupportApi['saveStaff']>()
      .mockResolvedValueOnce({ ok: false, reason: 'needs_whatsapp' })
      .mockResolvedValue({ ok: true });
    render(
      <SupportStaffScreen
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () => Promise.resolve({ ok: true, settings }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
          saveStaff,
        })}
      />,
    );
    const on = await screen.findByRole('button', { name: text.staff.on });
    expect(screen.getByRole('button', { name: text.staff.off })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText(text.staff.offHint)).toBeVisible();
    // Prender sin WhatsApp lo rechaza la base y lo dice
    fireEvent.click(on);
    expect(await screen.findByText(text.staff.errors.needs_whatsapp)).toBeVisible();
    // Se escribe el WhatsApp, se guarda y ya se puede prender
    fireEvent.change(screen.getByLabelText(text.staff.whatsapp), {
      target: { value: '+52 55 1234 5678' },
    });
    fireEvent.change(screen.getByLabelText(text.staff.liveDay), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText(text.staff.liveTime), { target: { value: '20:00' } });
    expect(screen.getByText(text.staff.unsaved)).toBeVisible();
    // Con algo sin guardar la fila se queda fija abajo, y al guardar vuelve a su lugar
    const row = screen.getByRole('button', { name: text.staff.save }).parentElement;
    expect(row).toHaveClass('sticky', 'lg:bottom-0');
    fireEvent.click(screen.getByRole('button', { name: text.staff.save }));
    expect(await screen.findByText(text.staff.saved)).toBeVisible();
    expect(row).not.toHaveClass('sticky');
    expect(saveStaff).toHaveBeenLastCalledWith(
      BIO.subject,
      expect.objectContaining({
        active: false,
        whatsapp: '+52 55 1234 5678',
        liveWeekday: 4,
        liveTime: '20:00',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: text.staff.on }));
    expect(await screen.findByText(text.staff.turnedOn)).toBeVisible();
    expect(saveStaff).toHaveBeenLastCalledWith(
      BIO.subject,
      expect.objectContaining({ active: true, whatsapp: '+52 55 1234 5678' }),
    );
    expect(screen.getByRole('button', { name: text.staff.on })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // La lista de cursos dice el estado nuevo
    expect(
      within(screen.getByRole('navigation', { name: text.staff.coursesLabel })).getByText(
        text.staff.status.on,
      ),
    ).toBeVisible();
    // Apagar también es un clic
    fireEvent.click(screen.getByRole('button', { name: text.staff.off }));
    expect(await screen.findByText(text.staff.turnedOff)).toBeVisible();
    expect(saveStaff).toHaveBeenLastCalledWith(
      BIO.subject,
      expect.objectContaining({ active: false }),
    );
    expect(await screen.findByText(text.staff.groups.empty)).toBeVisible();
  });

  it('abierto por el admin le habla al admin, no como si fuera el instructor del curso', async () => {
    const saveStaff = vi
      .fn<CourseSupportApi['saveStaff']>()
      .mockResolvedValueOnce({ ok: false, reason: 'needs_whatsapp' })
      .mockResolvedValue({ ok: true });
    const view = render(
      <SupportStaffScreen
        audience="admin"
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () =>
            Promise.resolve({ ok: true, settings: { ...settings, whatsapp: '+525512345678' } }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
          saveStaff,
        })}
      />,
    );
    expect(await screen.findByText(text.staffAdmin.description)).toBeVisible();
    expect(screen.queryByText(text.staff.description)).toBeNull();
    expect(screen.getByRole('navigation', { name: text.staffAdmin.coursesLabel })).toBeVisible();
    expect(screen.queryByRole('navigation', { name: text.staff.coursesLabel })).toBeNull();
    expect(screen.getByText(text.staffAdmin.offHint)).toBeVisible();
    // El formulario tampoco le habla como si él contestara las dudas
    expect(screen.getByLabelText(text.staffAdmin.serviceHours)).toBeVisible();
    expect(screen.queryByLabelText(text.staff.serviceHours)).toBeNull();
    expect(screen.getByText(text.staffAdmin.credentialHint)).toBeVisible();
    expect(screen.getByText(text.staffAdmin.liveUrlHint)).toBeVisible();
    expect(screen.queryByText(text.staff.liveUrlHint)).toBeNull();
    // Si la base pide antes el WhatsApp, se lo dice sin tu WhatsApp
    fireEvent.click(screen.getByRole('button', { name: text.staff.on }));
    expect(await screen.findByText(text.staffAdmin.errors.needs_whatsapp)).toBeVisible();
    expect(screen.queryByText(text.staff.errors.needs_whatsapp)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: text.staff.on }));
    expect(await screen.findByText(text.staffAdmin.turnedOn)).toBeVisible();
    // Ningún texto propio del admin le dice tu ni tus, ni le habla como a quien contesta
    const lines = (value: unknown): string[] =>
      typeof value === 'string'
        ? [value]
        : Object.values(value as Record<string, unknown>).flatMap(lines);
    for (const line of lines(text.staffAdmin)) {
      expect(line).not.toMatch(/\btus?\b/i);
      expect(line).not.toMatch(/\b(respondes|contestas)\b/i);
    }
    view.unmount();
    render(
      <SupportStaffScreen
        audience="admin"
        loadSubjects={() => Promise.resolve([])}
        api={fakeApi()}
      />,
    );
    expect(await screen.findByText(text.staffAdmin.noSubjects)).toBeVisible();
  });

  it('dice lo que leerá el alumno con las horas escritas, y con el mismo número a los dos lados dice uno', async () => {
    render(
      <SupportStaffScreen
        audience="admin"
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () => Promise.resolve({ ok: true, settings }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
        })}
      />,
    );
    expect(await screen.findByText(text.staffAdmin.replyPreview('4 a 6 horas'))).toBeVisible();
    const min = screen.getByLabelText(text.staff.replyMin);
    fireEvent.change(min, { target: { value: '6' } });
    expect(screen.getByText(text.staffAdmin.replyPreview('6 horas'))).toBeVisible();
    // Un plazo que no se puede guardar no se enseña, ni al revés ni fuera de 1 a 72
    for (const value of ['8', '0']) {
      fireEvent.change(min, { target: { value } });
      expect(screen.queryByText(/Recibe respuesta en/)).toBeNull();
    }
  });

  it('prendido y sin enlace de Meet avisa que los alumnos no ven la sesión en vivo', async () => {
    const saveStaff = vi.fn<CourseSupportApi['saveStaff']>().mockResolvedValue({ ok: true });
    render(
      <SupportStaffScreen
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () =>
            Promise.resolve({
              ok: true,
              settings: { ...settings, active: true, whatsapp: '+525512345678' },
            }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
          saveStaff,
        })}
      />,
    );
    expect(await screen.findByText(text.staff.noLiveNotice)).toBeVisible();
    // Al guardar el enlace el aviso se va
    fireEvent.change(screen.getByLabelText(text.staff.liveUrl), {
      target: { value: 'https://meet.google.com/abc-defg-hij' },
    });
    expect(screen.getByText(text.staff.noLiveNotice)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: text.staff.save }));
    expect(await screen.findByText(text.staff.saved)).toBeVisible();
    expect(screen.queryByText(text.staff.noLiveNotice)).toBeNull();
  });

  it('apagado, o con el enlace ya guardado, no sale el aviso', async () => {
    const view = render(
      <SupportStaffScreen
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () => Promise.resolve({ ok: true, settings }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
        })}
      />,
    );
    expect(await screen.findByText(text.staff.offHint)).toBeVisible();
    expect(screen.queryByText(text.staff.noLiveNotice)).toBeNull();
    view.unmount();
    render(
      <SupportStaffScreen
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () =>
            Promise.resolve({
              ok: true,
              settings: {
                ...settings,
                active: true,
                whatsapp: '+525512345678',
                liveUrl: 'https://meet.google.com/abc-defg-hij',
              },
            }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
        })}
      />,
    );
    expect(await screen.findByText(text.staff.groups.empty)).toBeVisible();
    expect(screen.queryByText(text.staff.noLiveNotice)).toBeNull();
  });
});

const staffGroup: StaffStudyGroup = {
  id: 'a0000000-0000-4000-8000-000000000001',
  name: 'Los Mitocondrios',
  code: 'ABCD2345',
  createdAt: '2026-12-10T00:00:00Z',
  liveUrl: '',
  liveWeekday: null,
  liveTime: '',
  members: ['Ana', 'Beto'],
};

describe('el equipo corrige un grupo', () => {
  const manage = text.staff.groups.manage;

  function staffWith(overrides: Partial<CourseSupportApi>) {
    const loadGroups = vi.fn<CourseSupportApi['loadGroups']>(() =>
      Promise.resolve({ ok: true, groups: [staffGroup] }),
    );
    render(
      <SupportStaffScreen
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () => Promise.resolve({ ok: true, settings }),
          loadGroups,
          ...overrides,
        })}
      />,
    );
    return { loadGroups };
  }

  /** Las tres acciones viven en el menú de tres puntos del grupo. El cuadro se abre cuando el menú ya cerró */
  const choose = async (name: string) => {
    await userEvent.click(
      await screen.findByRole('button', { name: manage.menuFor('Los Mitocondrios') }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name }));
    return screen.findByRole('alertdialog');
  };

  const typeNote = (dialog: HTMLElement, value: string) => {
    fireEvent.change(within(dialog).getByLabelText(manage.noteLabel), { target: { value } });
  };

  it('renombra con confirmación y nota, y vuelve a leer los grupos', async () => {
    const renameGroup = vi
      .fn<CourseSupportApi['renameGroup']>()
      .mockResolvedValueOnce({ ok: true, changed: false })
      .mockResolvedValue({ ok: true, changed: true });
    const loadGroupMembers = vi.fn<CourseSupportApi['loadGroupMembers']>();
    const { loadGroups } = staffWith({ renameGroup, loadGroupMembers });
    const dialog = await choose(manage.renameFor('Los Mitocondrios'));
    expect(dialog).toHaveAccessibleName(manage.renameTitle('Los Mitocondrios'));
    expect(dialog).toHaveFocus();
    const name = within(dialog).getByLabelText(manage.nameLabel);
    expect(name).toHaveValue('Los Mitocondrios');
    // Sin nota no sale nada a la base
    fireEvent.click(within(dialog).getByRole('button', { name: manage.renameConfirm }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(manage.errors.invalid_note);
    // Un nombre de dos letras tampoco
    fireEvent.change(name, { target: { value: 'ab' } });
    typeNote(dialog, 'Nombre ofensivo');
    fireEvent.click(within(dialog).getByRole('button', { name: manage.renameConfirm }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(manage.errors.invalid_name);
    expect(renameGroup).not.toHaveBeenCalled();
    // El mismo nombre lo dice la base y el panel sigue abierto
    fireEvent.change(name, { target: { value: ' Los Mitocondrios ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: manage.renameConfirm }));
    expect(await within(dialog).findByText(manage.sameName)).toBeVisible();
    fireEvent.change(name, { target: { value: 'Los Ribosomas' } });
    fireEvent.click(within(dialog).getByRole('button', { name: manage.renameConfirm }));
    expect(await screen.findByText(manage.renamed('Los Ribosomas'))).toBeVisible();
    expect(renameGroup).toHaveBeenLastCalledWith(staffGroup.id, 'Los Ribosomas', 'Nombre ofensivo');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => {
      expect(loadGroups).toHaveBeenCalledTimes(2);
    });
    // Renombrar no pide los integrantes
    expect(loadGroupMembers).not.toHaveBeenCalled();
  });

  it('saca a un integrante que elige de la lista, que solo se pide al abrir el panel', async () => {
    const loadGroupMembers = vi.fn<CourseSupportApi['loadGroupMembers']>(() =>
      Promise.resolve({
        ok: true,
        members: [
          { key: 'k1', alias: 'Ana', joinedAt: '2026-12-10T00:00:00Z', isCreator: true },
          { key: 'k2', alias: 'Beto', joinedAt: '2026-12-11T00:00:00Z', isCreator: false },
        ],
      }),
    );
    const removeGroupMember = vi
      .fn<CourseSupportApi['removeGroupMember']>()
      .mockResolvedValue({ ok: true, removed: true });
    const { loadGroups } = staffWith({ loadGroupMembers, removeGroupMember });
    await screen.findByRole('button', { name: manage.menuFor('Los Mitocondrios') });
    expect(loadGroupMembers).not.toHaveBeenCalled();
    const dialog = await choose(manage.removeFor('Los Mitocondrios'));
    expect(dialog).toHaveAccessibleName(manage.removeTitle('Los Mitocondrios'));
    const member = await within(dialog).findByLabelText(manage.memberLabel);
    expect(loadGroupMembers).toHaveBeenCalledWith(staffGroup.id);
    expect(
      within(member).getByRole('option', { name: manage.memberCreator('Ana') }),
    ).toBeInTheDocument();
    typeNote(dialog, 'Ya no cursa la materia');
    // Sin elegir a nadie no sale nada a la base
    fireEvent.click(within(dialog).getByRole('button', { name: manage.removeConfirm }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(manage.pickMember);
    expect(removeGroupMember).not.toHaveBeenCalled();
    fireEvent.change(member, { target: { value: 'k2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: manage.removeConfirm }));
    expect(await screen.findByText(manage.removed('Beto'))).toBeVisible();
    expect(removeGroupMember).toHaveBeenCalledWith(staffGroup.id, 'k2', 'Ya no cursa la materia');
    await waitFor(() => {
      expect(loadGroups).toHaveBeenCalledTimes(2);
    });
  });

  it('deshace el grupo diciendo cuántos salen, y Cancelar no hace nada', async () => {
    const dissolveGroup = vi
      .fn<CourseSupportApi['dissolveGroup']>()
      .mockResolvedValue({ ok: true, members: 2 });
    const { loadGroups } = staffWith({ dissolveGroup });
    let dialog = await choose(manage.dissolveFor('Los Mitocondrios'));
    expect(dialog).toHaveAccessibleName(manage.dissolveTitle('Los Mitocondrios'));
    expect(within(dialog).getByText(manage.dissolveBody(2))).toBeVisible();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(dissolveGroup).not.toHaveBeenCalled();
    // El foco vuelve a los tres puntos
    expect(screen.getByRole('button', { name: manage.menuFor('Los Mitocondrios') })).toHaveFocus();
    dialog = await choose(manage.dissolveFor('Los Mitocondrios'));
    typeNote(dialog, '  Grupo duplicado  ');
    fireEvent.click(within(dialog).getByRole('button', { name: manage.dissolveConfirm }));
    expect(await screen.findByText(manage.dissolved('Los Mitocondrios'))).toBeVisible();
    expect(dissolveGroup).toHaveBeenCalledWith(staffGroup.id, 'Grupo duplicado');
    await waitFor(() => {
      expect(loadGroups).toHaveBeenCalledTimes(2);
    });
  });

  it('sin la migración dice que llega con la próxima actualización del servidor', async () => {
    const unavailable = () =>
      Promise.resolve({ ok: false as const, reason: 'unavailable' as const });
    const { loadGroups } = staffWith({
      renameGroup: unavailable,
      loadGroupMembers: unavailable,
      dissolveGroup: unavailable,
    });
    let dialog = await choose(manage.dissolveFor('Los Mitocondrios'));
    typeNote(dialog, 'Grupo duplicado');
    fireEvent.click(within(dialog).getByRole('button', { name: manage.dissolveConfirm }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(manage.errors.unavailable);
    expect(manage.errors.unavailable).toContain('próxima actualización del servidor');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    // La lista de integrantes tampoco existe todavía
    dialog = await choose(manage.removeFor('Los Mitocondrios'));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(manage.errors.unavailable);
    expect(within(dialog).queryByLabelText(manage.memberLabel)).toBeNull();
    // Nada cambió, así que los grupos no se vuelven a leer
    expect(loadGroups).toHaveBeenCalledTimes(1);
  });
});

const group: StaffStudyGroup = {
  id: '5f0c2f3a-7c1d-4f43-9d55-0d2f3f6a1b10',
  name: 'Grupo de prueba',
  code: 'ABC123',
  createdAt: '2026-12-10T00:00:00Z',
  liveUrl: '',
  liveWeekday: null,
  liveTime: '',
  members: ['Ana', 'Beto'],
};

describe('el panel del staff, día y hora juntos y lo escrito sin guardar', () => {
  it('junto al día y la hora dice que se repite y que el cambio vale para todas las semanas', async () => {
    render(
      <SupportStaffScreen
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () => Promise.resolve({ ok: true, settings }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
        })}
      />,
    );
    const day = await screen.findByLabelText(text.staff.liveDay);
    for (const field of [day, screen.getByLabelText(text.staff.liveTime)])
      expect(field).toHaveAccessibleDescription(/todas las semanas.*vale para todas/);
  });

  it('un día sin hora, o una hora sin día, no se guarda y dice Elige día y hora juntos', async () => {
    const saveStaff = vi.fn<CourseSupportApi['saveStaff']>().mockResolvedValue({ ok: true });
    render(
      <SupportStaffScreen
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () => Promise.resolve({ ok: true, settings }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
          saveStaff,
        })}
      />,
    );
    // Día sin hora
    fireEvent.change(await screen.findByLabelText(text.staff.liveDay), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: text.staff.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Elige día y hora juntos.');
    expect(screen.queryByText(text.staff.errors.invalid)).toBeNull();
    expect(saveStaff).not.toHaveBeenCalled();
    // Hora sin día
    fireEvent.change(screen.getByLabelText(text.staff.liveDay), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(text.staff.liveTime), { target: { value: '20:00' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: text.staff.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.staff.errors.day_and_time);
    expect(saveStaff).not.toHaveBeenCalled();
    // Con los dos sí se guarda
    fireEvent.change(screen.getByLabelText(text.staff.liveDay), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: text.staff.save }));
    expect(await screen.findByText(text.staff.saved)).toBeVisible();
    expect(saveStaff).toHaveBeenCalledTimes(1);
    expect(saveStaff).toHaveBeenLastCalledWith(
      BIO.subject,
      expect.objectContaining({ liveWeekday: 4, liveTime: '20:00' }),
    );
  });

  it('la sesión de un grupo también pide día y hora juntos antes de guardar', async () => {
    const saveGroupLive = vi
      .fn<CourseSupportApi['saveGroupLive']>()
      .mockResolvedValue({ ok: true });
    render(
      <SupportStaffScreen
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () => Promise.resolve({ ok: true, settings }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [group] }),
          saveGroupLive,
        })}
      />,
    );
    const row = (await screen.findByRole('rowheader', { name: /Grupo de prueba/ })).closest('tr');
    if (!row) throw new Error('sin renglón del grupo');
    fireEvent.change(within(row).getByLabelText(text.staff.liveTime), {
      target: { value: '19:00' },
    });
    fireEvent.click(
      within(row).getByRole('button', { name: text.staff.groups.saveFor(group.name) }),
    );
    expect(await within(row).findByRole('alert')).toHaveTextContent(text.staff.errors.day_and_time);
    expect(saveGroupLive).not.toHaveBeenCalled();
    fireEvent.change(within(row).getByLabelText(text.staff.liveDay), { target: { value: '2' } });
    fireEvent.click(
      within(row).getByRole('button', { name: text.staff.groups.saveFor(group.name) }),
    );
    expect(await within(row).findByText(text.staff.groups.saved)).toBeVisible();
    expect(saveGroupLive).toHaveBeenCalledWith(group.id, '', 2, '19:00');
  });

  it('con algo tecleado y sin guardar, elegir otro curso pregunta antes de tirarlo', async () => {
    const other = '7a1c0f1e-6b4a-4d2a-9d55-6f2f3f6a1b11';
    render(
      <SupportStaffScreen
        loadSubjects={() =>
          Promise.resolve([
            { id: BIO.subject, title: 'Biología de prueba' },
            { id: other, title: 'Histología de prueba' },
          ])
        }
        api={fakeApi({
          loadStaff: () => Promise.resolve({ ok: true, settings }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
        })}
      />,
    );
    const unsaved = panelsLaneText.instructor.unsaved;
    const courses = await screen.findByRole('navigation', { name: text.staff.coursesLabel });
    const pick = (name: string) => {
      fireEvent.click(within(courses).getByRole('button', { name: new RegExp(name) }));
    };
    const sheet = (name: string) => screen.queryByRole('heading', { level: 3, name });
    expect(sheet('Biología de prueba')).toBeVisible();
    fireEvent.change(screen.getByLabelText(text.staff.serviceHours), {
      target: { value: 'de 9 a 21 h' },
    });
    // Se pregunta, y Seguir editando deja el curso y lo escrito como estaban
    pick('Histología');
    const dialog = await screen.findByRole('alertdialog', { name: unsaved.title });
    // Con el aviso abierto lo de atrás queda escondido para el lector de pantalla, pero sigue ahí
    expect(
      screen.getByRole('heading', { level: 3, name: 'Biología de prueba', hidden: true }),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: unsaved.stay }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(screen.getByLabelText(text.staff.serviceHours)).toHaveValue('de 9 a 21 h');
    // Salir sin guardar abre el otro curso, que llega limpio
    pick('Histología');
    fireEvent.click(
      within(await screen.findByRole('alertdialog', { name: unsaved.title })).getByRole('button', {
        name: unsaved.leave,
      }),
    );
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Histología de prueba' }),
    ).toBeVisible();
    expect(sheet('Biología de prueba')).toBeNull();
    expect(screen.getByLabelText(text.staff.serviceHours)).toHaveValue('');
    // Sin cambios el curso se abre directo, sin preguntar
    pick('Biología');
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Biología de prueba' }),
    ).toBeVisible();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('con cambios sin guardar el navegador pregunta antes de cerrar o recargar', async () => {
    render(
      <SupportStaffScreen
        loadSubjects={() => Promise.resolve([{ id: BIO.subject, title: 'Biología de prueba' }])}
        api={fakeApi({
          loadStaff: () => Promise.resolve({ ok: true, settings }),
          loadGroups: () => Promise.resolve({ ok: true, groups: [] }),
        })}
      />,
    );
    const leaving = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const hours = await screen.findByLabelText(text.staff.serviceHours);
    expect(leaving()).toBe(false);
    fireEvent.change(hours, { target: { value: 'de 9 a 21 h' } });
    await waitFor(() => {
      expect(leaving()).toBe(true);
    });
  });
});
