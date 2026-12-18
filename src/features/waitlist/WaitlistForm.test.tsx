// @vitest-environment jsdom
// El formulario del registro anticipado. Validación con errores asociados y foco, envío con lo que manda a la base,
// botón deshabilitado mientras envía, éxito que no revela si ya estaba registrado y errores del servidor
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { WAITLIST_STAGES, type JoinWaitlistResult } from '@/data/waitlist/waitlist';
import { waitlistLaneText } from '@/i18n/lanes/waitlist';
import { WaitlistForm, type WaitlistFormProps } from './WaitlistForm';

vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);

const form = waitlistLaneText.form;
const okJoin = () => vi.fn().mockResolvedValue({ ok: true } satisfies JoinWaitlistResult);

const renderForm = (props: Partial<WaitlistFormProps> = {}) =>
  render(
    <MemoryRouter>
      <WaitlistForm
        slug="investigacion"
        join={okJoin()}
        readCode={() => Promise.resolve(null)}
        {...props}
      />
    </MemoryRouter>,
  );

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(form.name), '  Ana   Pérez ');
  await user.type(screen.getByLabelText(form.email), ' Ana@Ejemplo.MX ');
  await user.click(screen.getByRole('radio', { name: waitlistLaneText.interests.thesis }));
  await user.click(screen.getByRole('checkbox', { name: form.consent }));
}

describe('WaitlistForm, validación', () => {
  it('con todo vacío marca cada error junto a su campo, asociado con aria, y lleva el foco al primero', async () => {
    const user = userEvent.setup();
    const join = okJoin();
    renderForm({ join });
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(join).not.toHaveBeenCalled();
    const name = screen.getByLabelText(form.name);
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription(form.errors.name_required);
    expect(screen.getByLabelText(form.email)).toHaveAccessibleDescription(
      form.errors.email_required,
    );
    expect(screen.getByText(form.errors.interest_required)).toBeVisible();
    expect(screen.getByRole('checkbox', { name: form.consent })).toHaveAccessibleDescription(
      form.errors.consent_required,
    );
    expect(screen.getByText(form.errorSummary)).toBeVisible();
  });

  it('el foco va al primer error en orden de pantalla, aunque el nombre esté bien', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText(form.name), 'Ana');
    await user.type(screen.getByLabelText(form.email), 'ana-sin-arroba');
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(screen.getByLabelText(form.email)).toHaveFocus();
    expect(screen.getByLabelText(form.email)).toHaveAccessibleDescription(
      form.errors.email_invalid,
    );
  });

  it('sin consentimiento no envía, y el foco va a la casilla', async () => {
    const user = userEvent.setup();
    const join = okJoin();
    renderForm({ join });
    await user.type(screen.getByLabelText(form.name), 'Ana');
    await user.type(screen.getByLabelText(form.email), 'ana@ejemplo.mx');
    await user.click(screen.getByRole('radio', { name: waitlistLaneText.interests.publish }));
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(join).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: form.consent })).toHaveFocus();
  });

  it('el resumen es el aviso de alerta y los errores de interés y consentimiento van por aria-describedby', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole('button', { name: form.submit }));
    // Los errores de interés y consentimiento, que son de este formulario, no llevan role alert. El resumen sí
    expect(screen.getByText(form.errorSummary)).toHaveAttribute('role', 'alert');
    expect(screen.getByText(form.errors.interest_required)).not.toHaveAttribute('role');
    expect(screen.getByText(form.errors.consent_required)).not.toHaveAttribute('role');
    expect(screen.getByRole('checkbox', { name: form.consent })).toHaveAccessibleDescription(
      form.errors.consent_required,
    );
    expect(screen.getByRole('group', { name: form.interestLegend })).toHaveAccessibleDescription(
      form.errors.interest_required,
    );
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('el texto de Otro solo aparece con ese interés', async () => {
    const user = userEvent.setup();
    renderForm();
    expect(screen.queryByLabelText(form.interestOther)).toBeNull();
    await user.click(screen.getByRole('radio', { name: waitlistLaneText.interests.other }));
    expect(screen.getByLabelText(form.interestOther)).toBeVisible();
  });

  it('el consentimiento enlaza el aviso de privacidad vigente', () => {
    renderForm();
    expect(screen.getByRole('link', { name: form.privacyLink })).toHaveAttribute(
      'href',
      '/privacidad',
    );
  });
});

describe('WaitlistForm, envío', () => {
  it('manda los datos limpios, la versión vigente del aviso y el código con el que llegó', async () => {
    const user = userEvent.setup();
    const join = okJoin();
    renderForm({ join, readCode: () => Promise.resolve('0123456789abcdef0123456789abcdef') });
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: form.submit }));
    await waitFor(() => {
      expect(join).toHaveBeenCalledTimes(1);
    });
    expect(join).toHaveBeenCalledWith('investigacion', {
      name: 'Ana Pérez',
      email: 'ana@ejemplo.mx',
      interest: 'thesis',
      interestOther: '',
      stage: null,
      semester: null,
      university: '',
      specialty: null,
      specialtyOther: '',
      consent: true,
      privacyVersion: PRIVACY_NOTICE_VERSION,
      referralCode: '0123456789abcdef0123456789abcdef',
    });
  });

  it('pide nombre, correo, motivo y una etapa opcional. No hay semestre, universidad ni especialidad', () => {
    renderForm({ join: okJoin() });
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(screen.getAllByRole('combobox')).toEqual([screen.getByLabelText(form.stage)]);
    for (const label of [form.semester, form.university, form.specialty]) {
      expect(screen.queryByLabelText(label)).toBeNull();
    }
  });

  it('la etapa ofrece las opciones de la base, nace sin decir y viaja la que se elija', async () => {
    const user = userEvent.setup();
    const join = okJoin();
    renderForm({ join });
    const stage = screen.getByLabelText(form.stage);
    expect(stage).toHaveDisplayValue(form.stageEmpty);
    expect(stage).not.toHaveAttribute('aria-required');
    expect(
      within(stage)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([form.stageEmpty, ...WAITLIST_STAGES.map((value) => waitlistLaneText.stages[value])]);
    await fillValid(user);
    await user.selectOptions(stage, waitlistLaneText.stages.internship);
    await user.click(screen.getByRole('button', { name: form.submit }));
    await waitFor(() => {
      expect(join).toHaveBeenCalledWith(
        'investigacion',
        expect.objectContaining({ stage: 'internship', semester: null, specialty: null }),
      );
    });
  });

  it('quien elige una etapa y se arrepiente la manda vacía', async () => {
    const user = userEvent.setup();
    const join = okJoin();
    renderForm({ join });
    await fillValid(user);
    const stage = screen.getByLabelText(form.stage);
    await user.selectOptions(stage, waitlistLaneText.stages.resident);
    await user.selectOptions(stage, form.stageEmpty);
    await user.click(screen.getByRole('button', { name: form.submit }));
    await waitFor(() => {
      expect(join).toHaveBeenCalledWith('investigacion', expect.objectContaining({ stage: null }));
    });
  });

  it('manda el texto de Otro y deja la etapa vacía como nula', async () => {
    const user = userEvent.setup();
    const join = okJoin();
    renderForm({ join });
    await user.type(screen.getByLabelText(form.name), 'Ana');
    await user.type(screen.getByLabelText(form.email), 'ana@ejemplo.mx');
    await user.click(screen.getByRole('radio', { name: waitlistLaneText.interests.other }));
    await user.type(screen.getByLabelText(form.interestOther), ' Un congreso ');
    await user.click(screen.getByRole('checkbox', { name: form.consent }));
    await user.click(screen.getByRole('button', { name: form.submit }));
    await waitFor(() => {
      expect(join).toHaveBeenCalled();
    });
    expect(join).toHaveBeenCalledWith(
      'investigacion',
      expect.objectContaining({
        interest: 'other',
        interestOther: 'Un congreso',
        stage: null,
        referralCode: null,
      }),
    );
  });

  it('con sesión, nombre y correo ya van llenos y se pueden cambiar', async () => {
    const user = userEvent.setup();
    const join = okJoin();
    renderForm({ join, prefill: { name: 'Ana Cuenta', email: 'cuenta@ejemplo.mx' } });
    expect(screen.getByLabelText(form.name)).toHaveValue('Ana Cuenta');
    expect(screen.getByLabelText(form.email)).toHaveValue('cuenta@ejemplo.mx');
    await user.click(screen.getByRole('radio', { name: waitlistLaneText.interests.personal }));
    await user.click(screen.getByRole('checkbox', { name: form.consent }));
    await user.click(screen.getByRole('button', { name: form.submit }));
    await waitFor(() => {
      expect(join).toHaveBeenCalledWith(
        'investigacion',
        expect.objectContaining({ name: 'Ana Cuenta', email: 'cuenta@ejemplo.mx' }),
      );
    });
  });

  it('deshabilita el botón mientras envía, no deja enviar dos veces y luego confirma el registro', async () => {
    const user = userEvent.setup();
    let finish: (value: JoinWaitlistResult) => void = () => undefined;
    const join = vi.fn().mockReturnValue(
      new Promise<JoinWaitlistResult>((resolve) => {
        finish = resolve;
      }),
    );
    renderForm({ join });
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: form.submit }));
    const sending = await screen.findByRole('button', { name: form.sending });
    expect(sending).toBeDisabled();
    await user.click(sending);
    expect(join).toHaveBeenCalledTimes(1);
    finish({ ok: true });
    expect(await screen.findByText(waitlistLaneText.done.body)).toBeVisible();
    expect(screen.queryByRole('button', { name: form.submit })).toBeNull();
  });

  it('el éxito dice lo mismo y no menciona si el correo ya estaba registrado', async () => {
    const user = userEvent.setup();
    renderForm();
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: form.submit }));
    const done = await screen.findByRole('status');
    expect(done).toHaveTextContent(waitlistLaneText.done.title);
    expect(done).toHaveTextContent(waitlistLaneText.done.body);
    // Promete el correo de apertura, que el admin manda con Avisar que ya abrió, y deja por dónde seguir
    expect(done.textContent).toMatch(/te avisamos por correo/i);
    expect(waitlistLaneText.page.intro).toMatch(/te avisamos por correo/i);
    expect(
      within(done).getByRole('link', { name: waitlistLaneText.done.seeCourses }),
    ).toHaveAttribute('href', '/cursos');
    // El foco pasa al mensaje de éxito
    expect(done).toHaveFocus();
    expect(done.textContent).not.toMatch(/ya estab|ya te registr|repetid/i);
  });
});

describe('WaitlistForm, errores del servidor', () => {
  it.each([
    ['rate_limited' as const],
    ['unavailable' as const],
    ['invalid' as const],
    ['network' as const],
    ['failed' as const],
  ])('con %s avisa con su texto y deja intentar de nuevo', async (reason) => {
    const user = userEvent.setup();
    const join = vi.fn().mockResolvedValue({ ok: false, reason } satisfies JoinWaitlistResult);
    renderForm({ join });
    await fillValid(user);
    await user.click(screen.getByRole('button', { name: form.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(form.failures[reason]);
    expect(screen.getByRole('button', { name: form.submit })).toBeEnabled();
    expect(screen.getByLabelText(form.name)).toHaveValue('  Ana   Pérez ');
  });

  it('solo con descuento anunciado avisa que el código llega por correo, sin decir si le tocó', async () => {
    const send = async (codeByEmail: boolean) => {
      const user = userEvent.setup();
      const view = renderForm({ codeByEmail });
      await fillValid(user);
      await user.click(screen.getByRole('button', { name: form.submit }));
      await screen.findByText(waitlistLaneText.done.title);
      const shown = screen.queryByText(waitlistLaneText.done.codeNote) !== null;
      view.unmount();
      return shown;
    };
    expect(await send(true)).toBe(true);
    expect(await send(false)).toBe(false);
  });

  it('el aviso de demasiados intentos habla de esperar', () => {
    expect(form.failures.rate_limited).toMatch(/demasiados intentos/i);
    expect(form.failures.rate_limited).toMatch(/espera/i);
  });
});
