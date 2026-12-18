// @vitest-environment jsdom
// Dar acceso a varios, en Personas. Pegar correos, elegir qué se abre y hasta cuándo, la vista previa de cuántos son
// válidos, la confirmación con el número de cuentas y la tabla con lo que pasó con cada correo. Los datos son de prueba
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { fakeApi, ok } from '../courseAdminFakeApi';
import { endOfDayIso, usualEnd } from '../courseAdminDates';
import { BatchAccess } from './BatchAccess';
import { UNAVAILABLE, done, fakeOpeningApi } from './openingFakeApi';

vi.setConfig({ testTimeout: 30_000 });

const asked = vi.hoisted(() => ({ secondFactor: vi.fn() }));
vi.mock('../../physician/secondFactor', () => ({ askSecondFactor: asked.secondFactor }));

const text = openingToolsText;
const copy = text.batch;
const access = panelsLaneText.courseAdmin.access;
const S1 = 'a0000000-0000-4000-8000-000000000001';
const B1 = 'b0000000-0000-4000-8000-000000000001';

const courses = () =>
  fakeApi({
    listSubjects: () =>
      Promise.resolve(
        ok([
          {
            id: S1,
            title: 'Anatomía',
            status: 'published',
            instructorId: null,
            instructorAlias: null,
          },
        ]),
      ),
    listBlocks: () => Promise.resolve(ok([{ id: B1, title: 'Tórax', status: 'published' }])),
  });

beforeEach(() => {
  asked.secondFactor.mockReset();
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openForm(api = fakeOpeningApi(), onGiven = vi.fn()) {
  const user = userEvent.setup();
  render(<BatchAccess api={api} courses={courses()} available onGiven={onGiven} />);
  await user.click(screen.getByText(copy.title));
  await screen.findByLabelText(copy.emailsLabel);
  return { user, api, onGiven };
}

const fill = async (user: ReturnType<typeof userEvent.setup>, emails: string) => {
  await user.type(screen.getByLabelText(copy.emailsLabel), emails);
  await user.selectOptions(await screen.findByLabelText(access.subjectLabel), S1);
  await user.type(screen.getByLabelText(copy.noteLabel), 'Grupo de enero');
};

describe('BatchAccess', () => {
  it('cuenta los correos válidos, los repetidos y los que no tienen forma de correo', async () => {
    const { user } = await openForm();
    await user.type(
      screen.getByLabelText(copy.emailsLabel),
      'ana@ejemplo.mx, Beto{Enter}ANA@ejemplo.mx{Enter}carla@ejemplo.mx',
    );
    const status = screen.getByText(new RegExp(`^${copy.count(2)}`));
    expect(status).toHaveTextContent(copy.countRepeated(1));
    expect(status).toHaveTextContent(copy.countInvalid(1));
    expect(screen.getByText(copy.invalidList('Beto'))).toBeInTheDocument();
  });

  it('no deja seguir sin correos, sin qué abrir o sin nota, y no llama a la base', async () => {
    const { user, api } = await openForm();
    await user.click(screen.getByRole('button', { name: copy.review }));
    expect(screen.getByText(copy.emailsNeeded)).toBeInTheDocument();
    expect(screen.getByText(copy.targetNeeded)).toBeInTheDocument();
    expect(screen.getByText(copy.noteNeeded)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.giveBatch).not.toHaveBeenCalled();
  });

  it('más de 200 correos no pasan', async () => {
    const { user, api } = await openForm();
    const many = Array.from({ length: 201 }, (_, n) => `a${String(n)}@ejemplo.mx`).join(',');
    await user.click(screen.getByLabelText(copy.emailsLabel));
    await user.paste(many);
    await user.selectOptions(await screen.findByLabelText(access.subjectLabel), S1);
    await user.type(screen.getByLabelText(copy.noteLabel), 'Grupo de enero');
    await user.click(screen.getByRole('button', { name: copy.review }));
    expect(screen.getByText(copy.tooMany(201))).toBeInTheDocument();
    expect(api.giveBatch).not.toHaveBeenCalled();
  });

  it('pide confirmar con el número de cuentas, da el lote y dice qué pasó con cada correo', async () => {
    const api = fakeOpeningApi({
      giveBatch: () =>
        Promise.resolve(
          done([
            { email: 'ana@ejemplo.mx', status: 'given' as const },
            { email: 'beto@ejemplo.mx', status: 'already' as const },
            { email: 'carla@ejemplo.mx', status: 'missing' as const },
          ]),
        ),
    });
    const { user, onGiven } = await openForm(api);
    await fill(user, 'ana@ejemplo.mx{Enter}beto@ejemplo.mx{Enter}carla@ejemplo.mx');
    await user.click(screen.getByRole('button', { name: copy.review }));
    const ask = within(screen.getByRole('alertdialog'));
    expect(ask.getByRole('heading', { name: copy.confirmTitle(3) })).toBeInTheDocument();
    expect(ask.getByText(/No se manda ningún correo/)).toBeInTheDocument();
    expect(api.giveBatch).not.toHaveBeenCalled();
    await user.click(ask.getByRole('button', { name: copy.confirm(3) }));
    expect(api.giveBatch).toHaveBeenCalledWith({
      emails: ['ana@ejemplo.mx', 'beto@ejemplo.mx', 'carla@ejemplo.mx'],
      scope: 'subject',
      targetId: S1,
      endsAt: endOfDayIso(usualEnd()),
      note: 'Grupo de enero',
    });
    expect(await screen.findByText(copy.done(1, 1, 1))).toBeInTheDocument();
    const table = screen.getByRole('table', { name: copy.resultsCaption });
    const row = (email: string) =>
      within(within(table).getByText(email).closest('tr') as HTMLElement);
    expect(row('ana@ejemplo.mx').getByText(copy.status.given)).toBeInTheDocument();
    expect(row('beto@ejemplo.mx').getByText(copy.status.already)).toBeInTheDocument();
    expect(row('carla@ejemplo.mx').getByText(copy.status.missing)).toBeInTheDocument();
    expect(onGiven).toHaveBeenCalledTimes(1);
    // El formulario queda listo para otro lote
    expect(screen.getByLabelText(copy.emailsLabel)).toHaveValue('');
  });

  it('el curso se acorta a una unidad', async () => {
    const { user, api } = await openForm();
    await fill(user, 'ana@ejemplo.mx');
    await user.selectOptions(await screen.findByLabelText(access.blockLabel), B1);
    await user.click(screen.getByRole('button', { name: copy.review }));
    await user.click(screen.getByRole('button', { name: copy.confirm(1) }));
    expect(api.giveBatch).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'block', targetId: B1, emails: ['ana@ejemplo.mx'] }),
    );
  });

  it('cancelar la confirmación no da nada', async () => {
    const { user, api } = await openForm();
    await fill(user, 'ana@ejemplo.mx');
    await user.click(screen.getByRole('button', { name: copy.review }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.giveBatch).not.toHaveBeenCalled();
  });

  it('si nadie recibió acceso nuevo, no pide volver a leer la página', async () => {
    const api = fakeOpeningApi({
      giveBatch: () =>
        Promise.resolve(done([{ email: 'ana@ejemplo.mx', status: 'already' as const }])),
    });
    const { user, onGiven } = await openForm(api);
    await fill(user, 'ana@ejemplo.mx');
    await user.click(screen.getByRole('button', { name: copy.review }));
    await user.click(screen.getByRole('button', { name: copy.confirm(1) }));
    expect(await screen.findByText(copy.done(0, 1, 0))).toBeInTheDocument();
    expect(onGiven).not.toHaveBeenCalled();
  });

  it('lo que la base rechaza se dice en palabras y conserva lo escrito', async () => {
    const api = fakeOpeningApi({
      giveBatch: () =>
        Promise.resolve({ ok: false as const, reason: 'invalid' as const, hint: 'too_many' }),
    });
    const { user } = await openForm(api);
    await fill(user, 'ana@ejemplo.mx');
    await user.click(screen.getByRole('button', { name: copy.review }));
    await user.click(screen.getByRole('button', { name: copy.confirm(1) }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.invalid.too_many as string);
    expect(screen.getByLabelText(copy.emailsLabel)).toHaveValue('ana@ejemplo.mx');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('sin permiso pide el segundo factor', async () => {
    const api = fakeOpeningApi({
      giveBatch: () => Promise.resolve({ ok: false as const, reason: 'forbidden' as const }),
    });
    const { user } = await openForm(api);
    await fill(user, 'ana@ejemplo.mx');
    await user.click(screen.getByRole('button', { name: copy.review }));
    await user.click(screen.getByRole('button', { name: copy.confirm(1) }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.forbidden);
    expect(asked.secondFactor).toHaveBeenCalledTimes(1);
  });

  it('si la función todavía no está en el servidor al dar el lote, dice que llega con la próxima actualización', async () => {
    const api = fakeOpeningApi({ giveBatch: () => Promise.resolve(UNAVAILABLE) });
    const { user } = await openForm(api);
    await fill(user, 'ana@ejemplo.mx');
    await user.click(screen.getByRole('button', { name: copy.review }));
    await user.click(screen.getByRole('button', { name: copy.confirm(1) }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.unavailable);
    expect(screen.queryByText(/conexión/i)).toBeNull();
  });

  it('cuando ya se sabe que el servidor no tiene las herramientas, no ofrece el formulario', async () => {
    const user = userEvent.setup();
    render(<BatchAccess api={fakeOpeningApi()} courses={courses()} available={false} />);
    expect(screen.getByText(text.unavailableSummary)).toBeInTheDocument();
    await user.click(screen.getByText(copy.title));
    expect(await screen.findByText(text.unavailable)).toBeInTheDocument();
    expect(screen.queryByLabelText(copy.emailsLabel)).toBeNull();
  });
});
