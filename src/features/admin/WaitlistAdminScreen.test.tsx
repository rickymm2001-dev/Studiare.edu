// @vitest-environment jsdom
// Encuestas sobre próximos cursos (lámina 9). Los conteos de la encuesta elegida, la lista de sus registros con su buscador, la
// baja con confirmación, la descarga del CSV, y crear, editar, apagar y eliminar una encuesta
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Coupon, CouponsApi } from '@/data/commerce/couponsAdmin';
import type { WaitlistAdminApi } from '@/data/waitlist/api';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { stubViewport } from '@/ui/hooks/stubViewport';
import { entry, fakeSurveys, openPreview, survey } from './surveys/surveyFakeApi';
import { WaitlistAdminScreen } from './WaitlistAdminScreen';

vi.mock('./downloadTextFile', () => ({ downloadTextFile: vi.fn() }));
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  stubViewport('wide');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const copy = waitlistLaneText.admin;
const form = copy.surveyForm;

const fakeEntries = () => ({
  list: vi.fn<WaitlistAdminApi['list']>(() =>
    Promise.resolve({
      ok: true,
      value: [
        entry(1, { semester: 5, university: 'UADY', specialty: 'pediatrics' }),
        entry(2, { interest: 'other', interestOther: 'Congreso', stage: null }),
        entry(3, { interest: 'publish', stage: null, origin: 'noe' }),
      ],
    }),
  ),
  listAll: vi.fn<WaitlistAdminApi['listAll']>(() =>
    Promise.resolve({ ok: true, value: [entry(1)] }),
  ),
  remove: vi.fn<WaitlistAdminApi['remove']>(() => Promise.resolve({ ok: true, value: true })),
});

/** El catálogo de Cupones con esos códigos. Sin lista, la lectura falla */
const fakeCoupons = (codes: readonly string[] | null = ['PRUEBA20']) => ({
  list: vi.fn<CouponsApi['list']>(() =>
    Promise.resolve(
      codes === null
        ? { ok: false as const, reason: 'network' as const }
        : {
            ok: true as const,
            // Del cupón aquí solo cuenta su código
            value: codes.map((code) => ({ code }) as Coupon),
          },
    ),
  ),
});

/** A dónde quedó la navegación, con lo que viaja en su estado */
function Where() {
  const location = useLocation();
  const state: unknown = location.state;
  return (
    <output data-testid="donde">
      {JSON.stringify({ at: location.pathname + location.hash, state })}
    </output>
  );
}

const mount = (
  surveys = fakeSurveys(),
  entries = fakeEntries(),
  coupons = fakeCoupons(),
  couponsPanelOn = true,
) => {
  render(
    <MemoryRouter>
      <WaitlistAdminScreen
        surveys={surveys}
        entries={entries}
        coupons={coupons}
        couponsPanelOn={couponsPanelOn}
      />
      <Where />
    </MemoryRouter>,
  );
  return { surveys, entries, coupons, user: userEvent.setup() };
};
const listCopy = panelsLaneText.courseAdmin.surveys;
const table = async () => within(await screen.findByRole('list', { name: copy.surveysLabel }));
const activeSwitch = () =>
  screen.findByRole('switch', { name: listCopy.activeFor('Investigación') });
const choose = async (user: ReturnType<typeof userEvent.setup>, action: string) => {
  await user.click(
    (await table()).getByRole('button', { name: listCopy.menuFor('Investigación') }),
  );
  await user.click(screen.getByRole('menuitem', { name: action }));
};

describe('la lista de encuestas', () => {
  it('dice los registros, los conteos por interés y por etapa, y la oferta', async () => {
    mount();
    const rows = await table();
    expect(rows.getByText('Investigación')).toBeVisible();
    expect(
      rows.getByRole('button', { name: copy.openEntries(2, 'Investigación') }),
    ).toHaveTextContent('2');
    expect(rows.getByText(waitlistLaneText.interests.thesis).nextElementSibling).toHaveTextContent(
      '1',
    );
    // Lo que nadie contestó no se lista
    expect(rows.queryByText(waitlistLaneText.interests.residency_cv)).toBeNull();
    expect(rows.getByText(copy.noStage).nextElementSibling).toHaveTextContent('1');
    expect(rows.getByText('PRUEBA20')).toBeVisible();
    expect(rows.getByText(copy.discount(20))).toBeVisible();
    expect(rows.getByText(copy.days(14))).toBeVisible();
    expect(rows.queryByText(copy.hidden)).toBeNull();
  });

  it('sin cupón, sin descuento y apagada lo dice', async () => {
    mount(
      fakeSurveys([
        survey({
          active: false,
          couponCode: null,
          discountPct: 0,
          registered: 0,
          interests: {},
          stages: {},
        }),
      ]),
    );
    const rows = await table();
    expect(rows.getByText(copy.hidden)).toBeVisible();
    expect(rows.getByText(copy.noCoupon)).toBeVisible();
    expect(rows.getByText(copy.noDiscount)).toBeVisible();
    expect(rows.getAllByText(copy.noAnswers)).toHaveLength(2);
    expect(rows.queryByText(copy.days(14))).toBeNull();
  });

  it('sin encuestas lo dice y deja crear una', async () => {
    mount(fakeSurveys([]));
    expect(await screen.findByText(copy.surveysEmpty)).toBeVisible();
    expect(screen.getByRole('button', { name: copy.newSurvey })).toBeVisible();
  });

  it('un fallo se avisa', async () => {
    const surveys = fakeSurveys();
    surveys.list.mockResolvedValue({ ok: false, reason: 'not_admin' });
    mount(surveys);
    expect(await screen.findByText(/no tiene permiso de administrador/i)).toBeVisible();
  });

  it('apaga y vuelve a activar', async () => {
    const { surveys, user } = mount();
    expect(await activeSwitch()).toBeChecked();
    await user.click(await activeSwitch());
    expect(await screen.findByText(copy.deactivated('Investigación'))).toBeVisible();
    expect(surveys.setActive).toHaveBeenCalledWith(survey().id, false);
    expect(await screen.findByText(copy.hidden)).toBeVisible();
    await user.click(await activeSwitch());
    expect(await screen.findByText(copy.activated('Investigación'))).toBeVisible();
  });

  it('eliminar pide confirmar y la quita de la lista', async () => {
    const { surveys, user } = mount();
    await choose(user, copy.removeSurveyLabel('Investigación'));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(copy.removeSurveyBody);
    // El menú no le quita el foco a la confirmación
    expect(screen.getByRole('alertdialog')).toHaveFocus();
    expect(surveys.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: copy.removeSurveyConfirm }));
    expect(await screen.findByText(copy.surveyRemoved('Investigación'))).toBeVisible();
    expect(await screen.findByText(copy.surveysEmpty)).toBeVisible();
  });
});

describe('avisar que el curso ya abrió', () => {
  const notice = copy.openNotice;
  const openNotice = async (surveys = fakeSurveys()) => {
    const view = mount(surveys);
    await view.user.click(
      (await table()).getByRole('button', { name: notice.actionLabel('Investigación') }),
    );
    return view;
  };

  it('antes de mandar dice que se envían correos y a cuántas personas, y no manda nada sin confirmar', async () => {
    const { surveys } = await openNotice();
    const dialog = await screen.findByRole('alertdialog');
    expect(surveys.openPreview).toHaveBeenCalledWith(survey().id);
    expect(dialog).toHaveTextContent(notice.body(2, 'Investigación'));
    expect(dialog).toHaveTextContent(/Se van a enviar correos a 2 personas/);
    expect(dialog).toHaveTextContent(notice.withCode(2, 'PRUEBA20'));
    expect(within(dialog).getByRole('button', { name: 'Sí, enviar 2 correos' })).toBeVisible();
    // El curso sugerido es el publicado con el mismo slug
    expect(within(dialog).getByLabelText(notice.subject)).toHaveValue('investigacion');
    expect(surveys.notifyOpen).not.toHaveBeenCalled();
    // Ni nombres ni correos de nadie
    expect(dialog.textContent).not.toMatch(/@|Persona \d/);
  });

  it('cancelar cierra sin mandar', async () => {
    const { surveys, user } = await openNotice();
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: /cancelar/i }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(surveys.notifyOpen).not.toHaveBeenCalled();
  });

  it('al confirmar encola para ese curso y dice cuántos correos quedaron en la cola', async () => {
    const { surveys, user } = await openNotice();
    const dialog = await screen.findByRole('alertdialog');
    await user.selectOptions(within(dialog).getByLabelText(notice.subject), 'anatomia');
    await user.click(within(dialog).getByRole('button', { name: notice.confirm(2) }));
    expect(await screen.findByText(notice.sent(2, 'Investigación'))).toBeVisible();
    expect(surveys.notifyOpen).toHaveBeenCalledTimes(1);
    expect(surveys.notifyOpen).toHaveBeenCalledWith(survey().id, 'anatomia');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    // Abrirlo otra vez ya no ofrece mandar, porque a todos se les avisó
    await user.click(
      (await table()).getByRole('button', { name: notice.actionLabel('Investigación') }),
    );
    expect(await screen.findByText(notice.nobody)).toBeVisible();
    expect(screen.getByText(notice.already(2))).toBeVisible();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(surveys.notifyOpen).toHaveBeenCalledTimes(1);
  });

  it('sin curso elegido no manda y pide elegirlo', async () => {
    const { surveys, user } = await openNotice(
      fakeSurveys([survey()], openPreview({ suggested: null })),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByLabelText(notice.subject)).toHaveValue('');
    await user.click(within(dialog).getByRole('button', { name: notice.confirm(2) }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(notice.needSubject);
    expect(surveys.notifyOpen).not.toHaveBeenCalled();
  });

  it.each([
    ['con el envío apagado', openPreview({ delivery: 'off' }), notice.deliveryOff],
    [
      'con el cupón sin crear',
      openPreview({ couponReady: false }),
      notice.couponMissing('PRUEBA20'),
    ],
    ['sin cursos publicados', openPreview({ subjects: [], suggested: null }), notice.noSubjects],
    ['sin registros', openPreview({ total: 0, pending: 0, withCode: 0 }), notice.noneRegistered],
  ])('%s lo dice y no ofrece mandar', async (_name, preview, message) => {
    const { surveys } = await openNotice(fakeSurveys([survey()], preview));
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /Sí, enviar/ })).toBeNull();
    expect(surveys.notifyOpen).not.toHaveBeenCalled();
  });

  it('dice quién queda fuera y que un tipo en pausa espera en la cola', async () => {
    const { user } = await openNotice(
      fakeSurveys(
        [survey()],
        openPreview({
          total: 5,
          already: 1,
          pending: 1,
          withCode: 0,
          optedOut: 3,
          delivery: 'paused',
        }),
      ),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(/Se va a enviar un correo a 1 persona/);
    expect(dialog).toHaveTextContent(notice.already(1));
    expect(dialog).toHaveTextContent(notice.optedOut(3));
    expect(dialog).toHaveTextContent(notice.paused);
    expect(dialog).not.toHaveTextContent('PRUEBA20');
    await user.click(within(dialog).getByRole('button', { name: 'Sí, enviar 1 correo' }));
    expect(await screen.findByText(notice.sentPaused(1, 'Investigación'))).toBeVisible();
  });

  it('si la base se niega al mandar, lo dice y el aviso sigue abierto', async () => {
    const surveys = fakeSurveys();
    surveys.notifyOpen.mockResolvedValue({
      ok: true,
      value: { sent: false, reason: 'coupon_missing' },
    });
    const { user } = await openNotice(surveys);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: notice.confirm(2) }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      notice.couponMissing('PRUEBA20'),
    );
    expect(screen.queryByText(notice.sent(2, 'Investigación'))).toBeNull();
  });

  it('si no se puede contar, se avisa y no hay botón de mandar', async () => {
    const surveys = fakeSurveys();
    surveys.openPreview.mockResolvedValue({ ok: false, reason: 'network' });
    await openNotice(surveys);
    expect(await screen.findByText(/No hubo conexión/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Sí, enviar/ })).toBeNull();
  });
});

describe('los registros de una encuesta', () => {
  const openEntries = async (surveys = fakeSurveys()) => {
    const view = mount(surveys);
    return {
      ...view,
      box: within(await screen.findByRole('region', { name: copy.entriesTitle('Investigación') })),
    };
  };

  it('salen los de la encuesta elegida, y al elegir otra cambian', async () => {
    const ultrasound = survey({ id: 'otra', slug: 'ultrasonido', title: 'Ultrasonido' });
    const { entries, box, user } = await openEntries(fakeSurveys([survey(), ultrasound]));
    expect(await box.findByText('p1@ejemplo.mx')).toBeVisible();
    expect(entries.list).toHaveBeenCalledWith('investigacion', 0);
    expect(box.getByText('Congreso')).toBeVisible();
    expect(box.getByText('UADY')).toBeVisible();
    expect(box.getByText(waitlistLaneText.specialties.pediatrics)).toBeVisible();
    expect(box.getByText(copy.description)).toBeVisible();
    // Quien llegó desde la encuesta de Noé lleva su marca en «Viene de», además de la nota del interés
    expect(box.getByRole('columnheader', { name: copy.cols.origin })).toBeVisible();
    expect(box.getAllByText(copy.origins.noe)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: copy.openEntries(2, 'Ultrasonido') }));
    expect(
      await screen.findByRole('region', { name: copy.entriesTitle('Ultrasonido') }),
    ).toBeVisible();
    expect(
      screen.queryByRole('region', { name: copy.entriesTitle('Investigación') }),
    ).not.toBeInTheDocument();
    expect(entries.list).toHaveBeenLastCalledWith('ultrasonido', 0);
  });

  it('el buscador lee la lista completa una sola vez y busca por nombre o correo', async () => {
    const { entries, box, user } = await openEntries();
    entries.listAll.mockResolvedValue({
      ok: true,
      value: [entry(1), entry(7, { name: 'María Núñez', email: 'maria@ejemplo.mx' })],
    });
    await box.findByText('p1@ejemplo.mx');
    expect(entries.listAll).not.toHaveBeenCalled();
    const search = box.getByRole('searchbox', { name: listCopy.searchLabel });
    await user.type(search, 'nunez');
    expect(await box.findByText('maria@ejemplo.mx')).toBeVisible();
    expect(box.queryByText('p1@ejemplo.mx')).toBeNull();
    expect(box.getByText(listCopy.found(1, 1))).toBeVisible();
    await user.clear(search);
    await user.type(search, 'zzz');
    expect(await box.findByText(listCopy.searchEmpty)).toBeVisible();
    await user.clear(search);
    expect(box.getByText('p1@ejemplo.mx')).toBeVisible();
  });

  it('dar de baja pide confirmación, borra y pone al día el conteo', async () => {
    const { surveys, entries, box, user } = await openEntries();
    await user.click(await box.findByRole('button', { name: `${copy.remove} p1@ejemplo.mx` }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent(copy.removeBody('p1@ejemplo.mx'));
    expect(entries.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: copy.removeConfirm }));
    await waitFor(() => {
      expect(entries.remove).toHaveBeenCalledWith(entry(1).id);
    });
    expect(await screen.findByText(copy.removed)).toBeVisible();
    expect(surveys.list).toHaveBeenCalledTimes(2);
  });

  it('Descargar CSV arma el archivo con todos los registros de ese curso', async () => {
    const { downloadTextFile } = await import('./downloadTextFile');
    const { entries, box, user } = await openEntries();
    await user.click(box.getByRole('button', { name: copy.csv }));
    await waitFor(() => {
      expect(downloadTextFile).toHaveBeenCalledTimes(1);
    });
    expect(entries.listAll).toHaveBeenCalledWith('investigacion');
    const [name, content, type] = vi.mocked(downloadTextFile).mock.calls[0] ?? [];
    expect(name).toMatch(/^registro-anticipado-investigacion-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(type).toBe('text/csv');
    expect(content).toContain('p1@ejemplo.mx');
    expect(await screen.findByText(copy.csvDone(1))).toBeVisible();
  });
});

describe('crear y editar una encuesta', () => {
  it('al abrirse lleva el foco al formulario, y al crear no salen los registros de otra', async () => {
    const { user } = mount();
    const entriesBox = () =>
      screen.queryByRole('region', { name: copy.entriesTitle('Investigación') });
    await table();
    expect(entriesBox()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: copy.newSurvey }));
    expect(screen.getByRole('form', { name: form.newTitle })).toHaveFocus();
    expect(entriesBox()).toBeNull();
    await user.click(screen.getByRole('button', { name: panelsLaneText.courseAdmin.cancel }));
    expect(entriesBox()).toBeInTheDocument();
    await choose(user, copy.editLabel('Investigación'));
    await waitFor(() => {
      expect(screen.getByRole('form', { name: form.editTitle('Investigación') })).toHaveFocus();
    });
  });

  it('crea una, que nace apagada', async () => {
    const { surveys, user } = mount(fakeSurveys([]));
    await user.click(await screen.findByRole('button', { name: copy.newSurvey }));
    const box = within(screen.getByRole('form', { name: form.newTitle }));
    await user.click(box.getByRole('button', { name: form.save }));
    expect(await box.findByText(form.errors.title)).toBeVisible();
    expect(surveys.create).not.toHaveBeenCalled();
    await user.type(box.getByLabelText(form.title), 'Ultrasonido');
    await user.type(box.getByLabelText(form.code), 'eco25');
    await user.type(box.getByLabelText(form.pct), '25');
    await user.type(box.getByLabelText(form.days), '30');
    await user.click(box.getByRole('button', { name: form.save }));
    await waitFor(() => {
      expect(surveys.create).toHaveBeenCalledWith({
        title: 'Ultrasonido',
        blurb: '',
        terms: '',
        couponCode: 'ECO25',
        discountPct: 25,
        discountDays: 30,
        codeLimit: null,
      });
    });
    expect(await screen.findByText(copy.created('Ultrasonido'))).toBeVisible();
    expect(await screen.findByText(copy.hidden)).toBeVisible();
  });

  it('con cupón pide un descuento, y revisa los topes', async () => {
    const { surveys, user } = mount(fakeSurveys([]));
    await user.click(await screen.findByRole('button', { name: copy.newSurvey }));
    const box = within(screen.getByRole('form', { name: form.newTitle }));
    await user.type(box.getByLabelText(form.title), 'Ultrasonido');
    await user.type(box.getByLabelText(form.code), 'ECO25');
    await user.type(box.getByLabelText(form.days), '400');
    await user.type(box.getByLabelText(form.limit), '0');
    await user.click(box.getByRole('button', { name: form.save }));
    expect(await box.findByText(form.errors.pctWithCode)).toBeVisible();
    expect(box.getByText(form.errors.days)).toBeVisible();
    expect(box.getByText(form.errors.limit)).toBeVisible();
    expect(surveys.create).not.toHaveBeenCalled();
  });

  it('edita con lo que ya tenía, y un rechazo de la base se dice ahí mismo', async () => {
    const { surveys, user } = mount();
    surveys.update.mockResolvedValueOnce({
      ok: false,
      reason: 'invalid',
      message: 'Ese código ya es de otra encuesta',
    });
    await choose(user, copy.editLabel('Investigación'));
    const box = within(await screen.findByRole('form', { name: form.editTitle('Investigación') }));
    expect(box.getByLabelText(form.code)).toHaveValue('PRUEBA20');
    expect(box.getByLabelText(form.limit)).toHaveValue('100');
    await user.clear(box.getByLabelText(form.pct));
    await user.type(box.getByLabelText(form.pct), '30');
    await user.click(box.getByRole('button', { name: form.save }));
    expect(await box.findByText('Ese código ya es de otra encuesta')).toBeVisible();
    await user.click(box.getByRole('button', { name: form.save }));
    await waitFor(() => {
      expect(surveys.update).toHaveBeenLastCalledWith(
        survey().id,
        expect.objectContaining({ discountPct: 30, couponCode: 'PRUEBA20', codeLimit: 100 }),
      );
    });
    expect(await screen.findByText(copy.saved('Investigación'))).toBeVisible();
    expect(await screen.findByText(copy.discount(30))).toBeVisible();
  });
});

describe('el cupón que promete la encuesta', () => {
  const mark = panelsLaneText.courseAdmin.surveyCoupon;

  it('un código que ya está en Cupones no lleva marca', async () => {
    mount();
    const rows = await table();
    expect(await rows.findByText('PRUEBA20')).toBeVisible();
    expect(rows.queryByText(mark.missing)).toBeNull();
  });

  it('uno que no existe se marca, y el atajo lleva a Cupones con el código y el descuento', async () => {
    const { user } = mount(fakeSurveys(), fakeEntries(), fakeCoupons(['OTRO']));
    const rows = await table();
    expect(await rows.findByText(mark.missing)).toBeVisible();
    await user.click(rows.getByRole('link', { name: mark.createFor('PRUEBA20') }));
    const where = JSON.parse(screen.getByTestId('donde').textContent) as {
      at: string;
      state: unknown;
    };
    expect(where.at).toBe('/admin/cupones');
    expect(where.state).toEqual({ panelTarget: { coupon: { code: 'PRUEBA20', percent: 20 } } });
  });

  it('con el panel de Cupones apagado se marca igual y dice dónde prenderlo', async () => {
    mount(fakeSurveys(), fakeEntries(), fakeCoupons([]), false);
    const rows = await table();
    expect(await rows.findByText(mark.missing)).toBeVisible();
    expect(rows.getByText(mark.flagOff)).toBeVisible();
    expect(rows.queryByRole('link', { name: mark.createFor('PRUEBA20') })).toBeNull();
  });

  it('un código que no puede ser cupón lo dice en lugar de ofrecer crearlo', async () => {
    mount(fakeSurveys([survey({ couponCode: 'ECO-2027' })]), fakeEntries(), fakeCoupons([]));
    const rows = await table();
    expect(await rows.findByText(mark.unfit)).toBeVisible();
    expect(rows.queryByRole('link')).toBeNull();
  });

  it('si el catálogo de cupones no se pudo leer no marca nada', async () => {
    const { coupons } = mount(fakeSurveys(), fakeEntries(), fakeCoupons(null));
    const rows = await table();
    await waitFor(() => {
      expect(coupons.list).toHaveBeenCalled();
    });
    expect(rows.getByText('PRUEBA20')).toBeVisible();
    expect(rows.queryByText(mark.missing)).toBeNull();
  });
});
