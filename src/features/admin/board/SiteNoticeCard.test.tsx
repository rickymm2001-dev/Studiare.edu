// @vitest-environment jsdom
// Aviso para todos, la segunda pestaña de Por revisar. El texto con su tope, el tono, prender con confirmación, la vista
// previa con la misma franja y lo que se dice mientras el servidor no tiene la función. Los textos son de prueba
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { siteNoticeTexts } from '@/i18n/siteNotice';
import { UNAVAILABLE, done, fakeOpeningApi } from '../people/openingFakeApi';
import { SiteNoticeCard } from './SiteNoticeCard';

vi.setConfig({ testTimeout: 30_000 });

const asked = vi.hoisted(() => ({ secondFactor: vi.fn() }));
vi.mock('../../physician/secondFactor', () => ({ askSecondFactor: asked.secondFactor }));

const text = openingToolsText;
const copy = text.notice;

beforeEach(() => {
  asked.secondFactor.mockReset();
});
afterEach(cleanup);

const saved = (
  patch: Partial<{ enabled: boolean; text: string; tone: 'notice' | 'urgent' }> = {},
) => done({ enabled: false, text: '', tone: 'notice' as const, updatedAt: null, ...patch });

async function show(api = fakeOpeningApi()) {
  const user = userEvent.setup();
  render(<SiteNoticeCard api={api} />);
  await screen.findByLabelText(copy.textLabel);
  return { user, api };
}

describe('SiteNoticeCard', () => {
  it('apagado y sin texto, lo dice y no deja guardar nada', async () => {
    await show();
    expect(screen.getByRole('region', { name: copy.title })).toBeInTheDocument();
    expect(screen.getByText(copy.stateOff)).toBeInTheDocument();
    expect(screen.getByText(copy.previewEmpty)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.save })).toBeDisabled();
    expect(screen.getByText(copy.textHint(280))).toBeInTheDocument();
  });

  it('la vista previa usa la franja, con el título del tono, y no se anuncia como aviso de verdad', async () => {
    const { user } = await show();
    await user.type(screen.getByLabelText(copy.textLabel), 'Mantenimiento hoy a las 10');
    expect(screen.getByText('Mantenimiento hoy a las 10', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText(siteNoticeTexts.title.notice)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: copy.tones.urgent }));
    expect(screen.getByRole('button', { name: copy.tones.urgent })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText(siteNoticeTexts.title.urgent)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: siteNoticeTexts.dismissLabel })).toBeNull();
    expect(
      screen.getByText(copy.textHint(280 - 'Mantenimiento hoy a las 10'.length)),
    ).toBeInTheDocument();
  });

  it('prender pide confirmar, y solo entonces guarda', async () => {
    const { user, api } = await show();
    await user.type(screen.getByLabelText(copy.textLabel), '  Volvemos   a las 10 ');
    await user.click(screen.getByLabelText(copy.enabledLabel));
    await user.click(screen.getByRole('button', { name: copy.save }));
    const ask = within(screen.getByRole('alertdialog'));
    expect(ask.getByRole('heading', { name: copy.confirmTitle })).toBeInTheDocument();
    expect(api.saveNotice).not.toHaveBeenCalled();
    await user.click(ask.getByRole('button', { name: copy.confirm }));
    expect(api.saveNotice).toHaveBeenCalledWith({
      text: 'Volvemos a las 10',
      enabled: true,
      tone: 'notice',
    });
    expect(await screen.findByText(copy.savedOn)).toBeInTheDocument();
    expect(screen.getByText(copy.stateOn)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.save })).toBeDisabled();
  });

  it('cancelar la confirmación no guarda', async () => {
    const { user, api } = await show();
    await user.type(screen.getByLabelText(copy.textLabel), 'Volvemos a las 10');
    await user.click(screen.getByLabelText(copy.enabledLabel));
    await user.click(screen.getByRole('button', { name: copy.save }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }),
    );
    expect(api.saveNotice).not.toHaveBeenCalled();
    expect(screen.getByText(copy.stateOff)).toBeInTheDocument();
  });

  it('prender sin texto no pasa', async () => {
    const { user, api } = await show();
    await user.click(screen.getByLabelText(copy.enabledLabel));
    await user.click(screen.getByRole('button', { name: copy.save }));
    expect(screen.getByText(copy.textNeeded)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.saveNotice).not.toHaveBeenCalled();
  });

  it('apagar no pide confirmar y conserva el texto', async () => {
    const api = fakeOpeningApi({
      readNotice: () => Promise.resolve(saved({ enabled: true, text: 'Volvemos a las 10' })),
    });
    const { user } = await show(api);
    expect(screen.getByText(copy.stateOn)).toBeInTheDocument();
    await user.click(screen.getByLabelText(copy.enabledLabel));
    await user.click(screen.getByRole('button', { name: copy.save }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.saveNotice).toHaveBeenCalledWith({
      text: 'Volvemos a las 10',
      enabled: false,
      tone: 'notice',
    });
    expect(await screen.findByText(copy.savedOff)).toBeInTheDocument();
    expect(screen.getByLabelText(copy.textLabel)).toHaveValue('Volvemos a las 10');
  });

  it('cambiar el texto de un aviso prendido también pide confirmar', async () => {
    const api = fakeOpeningApi({
      readNotice: () => Promise.resolve(saved({ enabled: true, text: 'Volvemos a las 10' })),
    });
    const { user } = await show(api);
    await user.type(screen.getByLabelText(copy.textLabel), ' en punto');
    await user.click(screen.getByRole('button', { name: copy.save }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(api.saveNotice).not.toHaveBeenCalled();
  });

  it('el texto no pasa de 280 letras', async () => {
    await show();
    expect(screen.getByLabelText(copy.textLabel)).toHaveAttribute('maxlength', '280');
  });

  it('lo que la base rechaza se dice en palabras, y sin permiso pide el segundo factor', async () => {
    let reply: { ok: false; reason: 'invalid'; hint: string } | { ok: false; reason: 'forbidden' } =
      { ok: false, reason: 'invalid', hint: 'text_too_long' };
    const api = fakeOpeningApi({ saveNotice: () => Promise.resolve(reply) });
    const { user } = await show(api);
    await user.type(screen.getByLabelText(copy.textLabel), 'Borrador');
    await user.click(screen.getByRole('button', { name: copy.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      copy.invalid.text_too_long as string,
    );
    expect(asked.secondFactor).not.toHaveBeenCalled();
    reply = { ok: false, reason: 'forbidden' };
    await user.click(screen.getByRole('button', { name: copy.save }));
    expect(await screen.findByText(text.forbidden)).toBeInTheDocument();
    expect(asked.secondFactor).toHaveBeenCalledTimes(1);
  });

  it('sin la función en el servidor dice que llega con la próxima actualización y no muestra el formulario', async () => {
    const api = fakeOpeningApi({ readNotice: () => Promise.resolve(UNAVAILABLE) });
    render(<SiteNoticeCard api={api} />);
    expect(await screen.findByText(text.unavailable)).toBeInTheDocument();
    expect(screen.queryByLabelText(copy.textLabel)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/conexión/i)).toBeNull();
  });

  it('quien la monta puede ponerle otro título', async () => {
    render(<SiteNoticeCard api={fakeOpeningApi()} heading="Una franja de prueba" />);
    expect(screen.getByRole('region', { name: 'Una franja de prueba' })).toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: copy.enabledLabel })).not.toBeChecked();
  });

  it('una falla al leer deja reintentar', async () => {
    let fails = true;
    const api = fakeOpeningApi({
      readNotice: () =>
        Promise.resolve(fails ? { ok: false as const, reason: 'failed' as const } : saved()),
    });
    const user = userEvent.setup();
    render(<SiteNoticeCard api={api} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed);
    fails = false;
    await user.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByLabelText(copy.textLabel)).toBeInTheDocument();
  });
});
