// @vitest-environment jsdom
// Lo que falta para entrar de lleno (B9). El segundo factor del equipo con Supabase simulado, el
// registro que completa un perfil que nació sin formulario, la espera con salida a la mano y el aviso de
// por qué Google o el enlace del correo no dejaron entrar.
import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { useDataApi, type DataApi } from '@/data/context';
import { DataProvider } from '@/data/DataProvider';
import { PREGRADO_NEW_ACCOUNT_REVIEWS_PER_DAY } from '@/data/schemas/people';
import { makeFakeCloud, type FakeCloud } from '@/data/testing/fakeCloud';
import { EMPTY_DETAILS, findAccountByEmail, registerAccount } from '@/data/usecases/account';
import { PLACEHOLDER_ALIAS } from '@/data/usecases/cloudLink';
import { acceptedNoticeVersion, currentConsents } from '@/data/usecases/profile';
import { isEnarmBuild, isPregradoBuild } from '@/config/audience';
import { consentTexts } from '@/i18n/consents';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { CONSENT_PURPOSES } from '@/features/shared/signupDraft';
import { useAccess, type MfaGateState } from '../accessState';
import { useCloud } from '../cloudState';
import { DEFAULT_PREFERENCES, usePreferences } from '../preferences';
import { screenPath } from '../screens';
import { AccessGate } from './AccessGate';
import { OAuthErrorNotice } from './OAuthErrorNotice';

vi.setConfig({ testTimeout: 30_000 });

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

const AUTH_ID = '6f1c0f1e-6b4a-4d2a-9d55-6f2f3f6a1b10';
const SCREEN = 'Pantalla del equipo';
const captured: { api?: DataApi } = {};

function Capture() {
  const value = useDataApi();
  useEffect(() => {
    captured.api = value;
  });
  return null;
}

function mount(path: string = screenPath('home')) {
  render(
    <DataProvider kind="real">
      <Capture />
      <MemoryRouter initialEntries={[path]}>
        <OAuthErrorNotice />
        <AccessGate>
          <p>{SCREEN}</p>
        </AccessGate>
      </MemoryRouter>
    </DataProvider>,
  );
}

function linkedAs(
  fake: FakeCloud,
  role: 'physician' | 'admin' | 'owner' | 'student' = 'physician',
) {
  holder.cloud = fake.cloud;
  usePreferences.setState({ ...DEFAULT_PREFERENCES, role });
  useCloud.setState({
    state: {
      status: 'linked',
      identity: { authId: AUTH_ID, email: 'equipo@example.com', role, alias: 'Equipo' },
    },
  });
}

const gate = (mfa: MfaGateState) => {
  useAccess.setState({ mfa });
};

const RESET = {
  mfa: { status: 'not-required' },
  signup: { status: 'none' },
  oauthError: null,
  oauthProvider: 'google',
  recheck: null,
} as const;

beforeEach(() => {
  useAccess.setState(RESET);
});

afterEach(async () => {
  cleanup();
  await captured.api?.deleteAllData?.();
  captured.api = undefined;
  holder.cloud = null;
  useCloud.setState({ state: { status: 'off' } });
  usePreferences.setState(DEFAULT_PREFERENCES);
  useAccess.setState(RESET);
});

describe('segundo factor del equipo', () => {
  it('sin la nube o sin nada pendiente deja ver la pantalla', () => {
    gate({ status: 'enroll' });
    mount();
    // Sin cuenta de la nube no hay nada que pedir
    expect(screen.getByText(SCREEN)).toBeVisible();
  });

  it('la primera vez da de alta el factor con el QR y la clave, y con el código correcto deja pasar', async () => {
    const typing = userEvent.setup();
    const fake = makeFakeCloud();
    linkedAs(fake);
    gate({ status: 'enroll' });
    mount();
    expect(
      await screen.findByRole('heading', { level: 1, name: t.accounts.mfa.enrollTitle }),
    ).toBeVisible();
    expect(screen.queryByText(SCREEN)).toBeNull();
    const qr = await screen.findByRole('img', { name: t.accounts.mfa.qrAlt });
    expect(qr.getAttribute('src')?.startsWith('data:image/svg+xml')).toBe(true);
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeVisible();
    expect(fake.mfa.enrollCalls).toBe(1);

    const code = screen.getByLabelText(t.accounts.mfa.codeLabel);
    await typing.type(code, '12');
    await typing.click(screen.getByRole('button', { name: t.accounts.mfa.verify }));
    expect(await screen.findByText(t.accounts.mfa.codeFormat)).toBeVisible();
    await typing.clear(code);
    await typing.type(code, '000000');
    await typing.click(screen.getByRole('button', { name: t.accounts.mfa.verify }));
    expect(await screen.findByText(t.accounts.mfa.errors.invalid)).toBeVisible();
    await typing.clear(code);
    await typing.type(code, '654 321');
    await typing.click(screen.getByRole('button', { name: t.accounts.mfa.verify }));
    expect(await screen.findByText(SCREEN)).toBeVisible();
    expect(useAccess.getState().mfa).toEqual({ status: 'verified' });
    expect(fake.mfa.level).toBe('aal2');
  });

  it('si no se pudo preparar el alta deja intentarlo otra vez', async () => {
    const typing = userEvent.setup();
    const fake = makeFakeCloud();
    fake.mfa.failEnroll = true;
    linkedAs(fake, 'admin');
    gate({ status: 'enroll' });
    mount();
    expect(await screen.findByText(t.accounts.mfa.prepareFailed)).toBeVisible();
    fake.mfa.failEnroll = false;
    await typing.click(screen.getByRole('button', { name: t.accounts.mfa.retry }));
    expect(await screen.findByRole('img', { name: t.accounts.mfa.qrAlt })).toBeVisible();
  });

  it('con un factor ya dado de alta solo pide el código', async () => {
    const typing = userEvent.setup();
    const fake = makeFakeCloud();
    fake.mfa.factors = [{ id: 'f1', factor_type: 'totp', status: 'verified' }];
    linkedAs(fake, 'owner');
    gate({ status: 'challenge', factorId: 'f1' });
    mount();
    expect(
      await screen.findByRole('heading', { level: 1, name: t.accounts.mfa.challengeTitle }),
    ).toBeVisible();
    expect(screen.queryByRole('img')).toBeNull();
    await typing.type(screen.getByLabelText(t.accounts.mfa.codeLabel), '654321');
    await typing.click(screen.getByRole('button', { name: t.accounts.mfa.verify }));
    expect(await screen.findByText(SCREEN)).toBeVisible();
    expect(fake.mfa.enrollCalls).toBe(0);
  });

  it('mientras revisa no enseña la pantalla y el aviso de privacidad siempre se puede leer', () => {
    linkedAs(makeFakeCloud());
    gate({ status: 'checking' });
    mount();
    expect(screen.queryByText(SCREEN)).toBeNull();
    cleanup();
    gate({ status: 'challenge', factorId: 'f1' });
    mount(screenPath('privacyNotice'));
    expect(screen.getByText(SCREEN)).toBeVisible();
  });

  it('mientras revisa se puede cerrar sesión, para no quedarse atorado si Supabase no contesta', async () => {
    const typing = userEvent.setup();
    const fake = makeFakeCloud();
    linkedAs(fake);
    usePreferences.setState({ sessionUserId: 'perfil-del-equipo' });
    gate({ status: 'checking' });
    mount();
    expect(screen.getByText(t.accounts.mfa.checking)).toBeVisible();
    await typing.click(screen.getByRole('button', { name: t.accounts.access.signOut }));
    // Primero revisa que nada se quede sin subir (signOut.ts), y luego cierra
    await waitFor(() => {
      expect(usePreferences.getState().sessionUserId).toBeNull();
    });
    await waitFor(() => {
      expect(fake.signOuts).toEqual([{ scope: 'local' }]);
    });
  });

  it('si no se pudo saber el estado del factor no tapa la app, porque el servidor protege', () => {
    linkedAs(makeFakeCloud(), 'admin');
    gate({ status: 'unknown' });
    mount();
    expect(screen.getByText(SCREEN)).toBeVisible();
    expect(screen.queryByRole('button', { name: t.accounts.access.signOut })).toBeNull();
  });
});

describe('completa tu registro', () => {
  it('un perfil que nació sin formulario confirma su edad y acepta el aviso antes de seguir, sin alias ni código', async () => {
    const typing = userEvent.setup();
    const fake = makeFakeCloud();
    linkedAs(fake, 'student');
    const recheck = vi.fn();
    useAccess.setState({ recheck });
    mount();
    await waitFor(() => {
      expect(captured.api).toBeDefined();
    });
    const api = captured.api as DataApi;
    // Como lo crea el puente, con el alias de relleno y sin ninguna decisión bajo el aviso
    const created = await registerAccount(api, {
      alias: PLACEHOLDER_ALIAS,
      email: 'gugle@example.com',
      dailyGoal: { metric: 'cards', value: 20 },
      details: EMPTY_DETAILS,
      noticeSeen: false,
    });
    if (!created.ok) throw new Error('no se creó');
    useAccess.setState({ signup: { status: 'required', userId: created.user.id } });

    expect(
      await screen.findByRole('heading', { level: 1, name: t.accounts.completeSignup.title }),
    ).toBeVisible();
    expect(screen.queryByText(SCREEN)).toBeNull();
    // En pregrado solo se piden los dos permisos que aquí sirven, y nada de la pantalla habla con palabras del ENARM
    if (!isEnarmBuild()) {
      const permissions = within(
        screen.getByRole('group', { name: t.accounts.signup.consentsTitle }),
      );
      expect(permissions.getAllByRole('switch')).toEqual([
        permissions.getByRole('switch', {
          name: consentTexts.purposes.anonymized_improvement[0],
        }),
        permissions.getByRole('switch', { name: consentTexts.purposes.product_analytics[0] }),
      ]);
      expect(permissions.getByText(consentTexts.short.product_analytics)).toBeVisible();
      expect(document.body.textContent).not.toMatch(
        /ENARM|examen|especialidad|plaza|puntaje|percentil|Party|tutor|simulador/i,
      );
    }
    // No se pide alias ni código de influencer, y la portada llevaría a esta misma pantalla
    expect(screen.queryByLabelText(t.onboarding.alias)).toBeNull();
    expect(screen.queryByLabelText(t.accounts.signup.heardFrom.code)).toBeNull();
    expect(screen.queryByRole('link', { name: accessLaneText.frame.backHome })).toBeNull();
    await typing.click(screen.getByRole('button', { name: t.accounts.completeSignup.save }));
    expect(await screen.findByText(t.accounts.signup.adultError(18))).toBeVisible();
    expect(screen.getByText(t.onboarding.privacyError)).toBeVisible();
    expect(recheck).not.toHaveBeenCalled();

    // Opcionales. La universidad se queda vacía y los espacios de más se quitan
    await typing.type(screen.getByLabelText(t.accounts.identity.fullName), ' Persona  de Prueba ');
    expect(screen.getByLabelText(t.accounts.identity.university)).toHaveValue('');
    // La especialidad que busca solo se pide en la construcción del ENARM. En pregrado el campo no sale (G1)
    const specialty = screen.queryByLabelText(t.account.targetSpecialty);
    expect(specialty !== null).toBe(isEnarmBuild());
    if (specialty) await typing.selectOptions(specialty, 'geriatrics');
    await typing.selectOptions(screen.getByLabelText(t.accounts.signup.heardFrom.label), 'google');
    await typing.click(screen.getByLabelText(consentTexts.purposes.anonymized_improvement[0]));
    await typing.click(screen.getByLabelText(t.accounts.signup.adultAccept(18)));
    await typing.click(screen.getByLabelText(t.onboarding.privacyAccept));
    await typing.click(screen.getByRole('button', { name: t.accounts.completeSignup.save }));

    expect(await screen.findByText(SCREEN)).toBeVisible();
    expect(useAccess.getState().signup).toEqual({ status: 'none' });
    // Abre el perfil y pide al puente que suba la cuenta y sincronice
    expect(usePreferences.getState().sessionUserId).toBe(created.user.id);
    expect(recheck).toHaveBeenCalledTimes(1);
    const account = await findAccountByEmail(api, 'gugle@example.com');
    expect(account).toMatchObject({
      ...(isEnarmBuild() ? { targetSpecialty: 'geriatrics' } : {}),
      fullName: 'Persona de Prueba',
      heardFrom: { channel: 'google', influencerCode: null },
    });
    expect(account?.university ?? null).toBeNull();
    // La especialidad y el nombre entran como los del registro, sin fecha (H29)
    expect(account?.detailsChangedAt).toBeUndefined();
    // La marca nace cuando el registro trajo algún dato
    expect(account?.detailsFromSignup).toBe(true);
    expect(account?.adultConfirmedAt).toBeDefined();
    // El perfil conserva el alias que tenía
    const profile = await api.repos.users.get(created.user.id);
    expect(profile?.alias).toBe(PLACEHOLDER_ALIAS);
    // Una cuenta nueva de pregrado empieza con la carga diaria de repasos de pregrado. En el ENARM sigue la de fábrica
    expect(profile?.settings.reviewsPerDay).toBe(
      isEnarmBuild() ? 200 : PREGRADO_NEW_ACCOUNT_REVIEWS_PER_DAY,
    );
    // Aquí sí acepta el aviso. Cada finalidad bajo esta versión
    expect(await acceptedNoticeVersion(api, created.user.id)).toBe(PRIVACY_NOTICE_VERSION);
    expect(await currentConsents(api, created.user.id)).toEqual({
      party: false,
      ai_analysis: false,
      anonymized_improvement: true,
      product_analytics: false,
    });
    // La aceptación del aviso queda también en la nube
    await waitFor(() => {
      expect(fake.acceptances).toEqual([PRIVACY_NOTICE_VERSION]);
    });
  });

  it('Aceptar todo marca la edad, el aviso y los permisos a la vista, y no guarda nada', async () => {
    const typing = userEvent.setup();
    const fake = makeFakeCloud();
    linkedAs(fake, 'student');
    mount();
    await waitFor(() => {
      expect(captured.api).toBeDefined();
    });
    const api = captured.api as DataApi;
    const created = await registerAccount(api, {
      alias: 'Ricky',
      email: 'ricky@example.com',
      dailyGoal: { metric: 'cards', value: 20 },
      details: EMPTY_DETAILS,
      noticeSeen: false,
    });
    if (!created.ok) throw new Error('no se creó');
    useAccess.setState({ signup: { status: 'required', userId: created.user.id } });

    const all = await screen.findByRole('button', { name: t.accounts.completeSignup.acceptAll });
    expect(all).toHaveAttribute('type', 'button');
    // En pregrado los permisos son interruptores, aparte de las dos casillas obligatorias. En el ENARM todo son casillas
    const required = screen.getAllByRole('checkbox');
    const switches = screen.queryAllByRole('switch');
    expect(switches).toHaveLength(isPregradoBuild() ? CONSENT_PURPOSES.length : 0);
    const boxes = [...required, ...switches];
    for (const box of boxes) expect(box).not.toBeChecked();
    await typing.click(all);
    // Edad, aviso y los permisos que esta construcción pregunta
    expect(boxes).toHaveLength(2 + CONSENT_PURPOSES.length);
    for (const box of boxes) expect(box).toBeChecked();
    // Cada una se puede desmarcar
    await typing.click(screen.getByLabelText(consentTexts.purposes.product_analytics[0]));
    expect(screen.getByLabelText(consentTexts.purposes.product_analytics[0])).not.toBeChecked();
    expect(useAccess.getState().signup.status).toBe('required');
    expect(fake.acceptances).toEqual([]);
    const account = await findAccountByEmail(api, 'ricky@example.com');
    expect(account?.adultConfirmedAt).toBeUndefined();
  });

  it('sin la edad y el aviso no guarda, dice qué falta y los permisos siguen apagados', async () => {
    const typing = userEvent.setup();
    const fake = makeFakeCloud();
    linkedAs(fake, 'student');
    mount();
    await waitFor(() => {
      expect(captured.api).toBeDefined();
    });
    const api = captured.api as DataApi;
    const created = await registerAccount(api, {
      alias: 'Sin marcar',
      email: 'sinmarcar@example.com',
      dailyGoal: { metric: 'cards', value: 20 },
      details: EMPTY_DETAILS,
      noticeSeen: false,
    });
    if (!created.ok) throw new Error('no se creó');
    useAccess.setState({ signup: { status: 'required', userId: created.user.id } });

    const save = await screen.findByRole('button', { name: t.accounts.completeSignup.save });
    // Con el teclado los permisos se recorren antes que Aceptar todo, para que nadie los acepte sin verlos
    const permit = screen.getByLabelText(consentTexts.purposes.product_analytics[0]);
    if (isPregradoBuild()) {
      const all = screen.getByRole('button', { name: t.accounts.completeSignup.acceptAll });
      expect(permit.compareDocumentPosition(all)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
    await typing.click(save);
    expect(screen.getByText(t.accounts.signup.adultError(18))).toBeVisible();
    expect(screen.getByText(t.onboarding.privacyError)).toBeVisible();
    expect(permit).not.toBeChecked();
    expect(useAccess.getState().signup.status).toBe('required');
    expect(fake.acceptances).toEqual([]);
  });

  it('mientras revisa con la nube tapa la app y deja cerrar sesión', async () => {
    const typing = userEvent.setup();
    const fake = makeFakeCloud();
    linkedAs(fake, 'student');
    useAccess.setState({ signup: { status: 'checking', userId: 'perfil-nuevo' } });
    mount();
    expect(screen.getByText(t.accounts.access.checkingSignup)).toBeVisible();
    expect(screen.queryByText(SCREEN)).toBeNull();
    await typing.click(screen.getByRole('button', { name: t.accounts.access.signOut }));
    await waitFor(() => {
      expect(fake.signOuts).toEqual([{ scope: 'local' }]);
    });
  });

  it('si la nube no se pudo leer no deja pasar y ofrece intentarlo de nuevo', async () => {
    const typing = userEvent.setup();
    linkedAs(makeFakeCloud(), 'student');
    const recheck = vi.fn();
    useAccess.setState({ signup: { status: 'unknown', userId: 'perfil-nuevo' }, recheck });
    mount();
    expect(screen.getByRole('alert')).toHaveTextContent(t.accounts.access.unknownTitle);
    expect(screen.queryByText(SCREEN)).toBeNull();
    await typing.click(screen.getByRole('button', { name: t.states.error.retry }));
    expect(recheck).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: t.accounts.access.signOut })).toBeVisible();
  });
});

describe('aviso de Google, de Apple y del enlace del correo', () => {
  it('explica por qué no se pudo entrar y se descarta', async () => {
    const typing = userEvent.setup();
    useAccess.setState({ oauthError: 'invitation_required' });
    mount();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('No pudiste entrar con Google');
    expect(alert).toHaveTextContent(t.accounts.oauthError.invitation_required('google'));
    await typing.click(screen.getByRole('button', { name: t.accounts.oauthError.dismiss }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(useAccess.getState().oauthError).toBeNull();
  });

  it('un enlace del correo que venció se avisa como del correo y no de Google', () => {
    useAccess.setState({ oauthError: 'link_expired' });
    mount();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(t.accounts.oauthError.linkTitle);
    expect(alert).toHaveTextContent(t.accounts.oauthError.link_expired);
    expect(alert).not.toHaveTextContent(t.accounts.oauthError.title('google'));
  });

  it('con Apple el aviso nombra a Apple y no a Google', () => {
    useAccess.getState().setOAuthError('cancelled', 'apple');
    mount();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('No pudiste entrar con Apple');
    expect(alert).toHaveTextContent(t.accounts.oauthError.cancelled('apple'));
    expect(alert).not.toHaveTextContent(/Google/);
    // Tras cancelar, el aviso lleva de vuelta a Entrar, porque el proveedor regresa a la portada. Solo en pregrado
    if (!isPregradoBuild()) return;
    expect(
      within(alert).getByRole('link', { name: t.accounts.oauthError.retryLink }),
    ).toHaveAttribute('href', accessLaneText.paths.signIn);
  });

  it('sin invitación no ofrece volver a intentar, porque daría el mismo rechazo', () => {
    useAccess.getState().setOAuthError('invitation_required', 'google');
    mount();
    expect(
      screen.queryByRole('link', { name: t.accounts.oauthError.retryLink }),
    ).not.toBeInTheDocument();
  });

  it('el correo de Apple sin invitación menciona Ocultar mi correo', () => {
    useAccess.getState().setOAuthError('invitation_required', 'apple');
    mount();
    expect(screen.getByRole('alert')).toHaveTextContent(/Ocultar mi correo/);
  });
});
