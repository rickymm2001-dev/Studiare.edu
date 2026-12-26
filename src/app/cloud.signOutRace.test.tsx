// @vitest-environment jsdom
// Lo que el puente de la nube empezó con una sesión no escribe nada después de que esa sesión terminó o cambió de
// persona. El caso que lo destapó (first-week-survey.spec.ts, Cerrar sesión): el alumno toca Cerrar sesión antes de que
// el SDK de Supabase termine de bajar. El perfil local se cierra en el acto, pero la sesión de la nube sigue en el SDK
// hasta que el servidor contesta auth/v1/logout. La revisión del arranque y la del SIGNED_IN empiezan en ese tramo, leen
// esa sesión, reclaman el dispositivo y, ya sin sesión, la nube no les deja leer el registro de la cuenta, así que
// tapaban la app con Completa tu registro después de que el SIGNED_OUT ya la había dejado sin sesión.
import 'fake-indexeddb/auto';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLAGS_KEY } from '@/config/featureFlags';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { forgetDeviceClaim } from '@/data/cloud/device';
import { useDataApi, type DataApi } from '@/data/context';
import { DataProvider } from '@/data/DataProvider';
import { fakeAccessToken, makeFakeCloud, type FakeSession } from '@/data/testing/fakeCloud';
import { findAccountByEmail } from '@/data/usecases/account';
import { NO_SIGNUP_PENDING, useAccess } from './accessState';
import { CloudBridge } from './cloud';
import { useCloud } from './cloudState';
import { DEFAULT_PREFERENCES, usePreferences } from './preferences';
import { settleSignOut } from './sessionEpoch';

const holder = vi.hoisted((): { cloud: unknown } => ({ cloud: null }));
vi.mock('@/data/cloud/client', () => ({
  getCloud: () => holder.cloud,
  cloudConfigured: () => holder.cloud !== null,
  loadCloud: () => Promise.resolve(holder.cloud),
}));

const captured: { api?: DataApi } = {};

function Capture() {
  const value = useDataApi();
  useEffect(() => {
    captured.api = value;
  });
  return null;
}

function mount() {
  return render(
    <DataProvider kind="real">
      <Capture />
      <CloudBridge />
    </DataProvider>,
  );
}

function api(): DataApi {
  if (!captured.api) throw new Error('Falta montar el puente');
  return captured.api;
}

const pause = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** La sesión como la pasa Supabase a quien escucha sus avisos, con la persona que la abrió */
const announced = (session: FakeSession) => ({
  access_token: fakeAccessToken(),
  user: { id: session.id, email: session.email },
});

const signOut = () => {
  act(() => {
    usePreferences.getState().signOut();
  });
};

// Cada prueba con su propia cuenta, porque los perfiles de este navegador quedan entre pruebas
const ACCOUNT = {
  unregistered: {
    id: '0b6d1c5e-1d55-4f43-9a8e-2f0f9c3a7a01',
    email: 'cierre.sin.registro@example.com',
  },
  registered: {
    id: '0b6d1c5e-1d55-4f43-9a8e-2f0f9c3a7a02',
    email: 'cierre.con.registro@example.com',
  },
  failing: { id: '0b6d1c5e-1d55-4f43-9a8e-2f0f9c3a7a03', email: 'cierre.sin.red@example.com' },
  guard: { id: '0b6d1c5e-1d55-4f43-9a8e-2f0f9c3a7a04', email: 'cierre.vigilante@example.com' },
  mfa: { id: '0b6d1c5e-1d55-4f43-9a8e-2f0f9c3a7a05', email: 'cierre.medico@example.com' },
  first: { id: '0b6d1c5e-1d55-4f43-9a8e-2f0f9c3a7a06', email: 'persona.uno@example.com' },
  second: { id: '0b6d1c5e-1d55-4f43-9a8e-2f0f9c3a7a07', email: 'persona.dos@example.com' },
} satisfies Record<string, FakeSession>;

beforeEach(() => {
  localStorage.clear();
  forgetDeviceClaim();
  usePreferences.setState(DEFAULT_PREFERENCES);
  useCloud.setState({ state: { status: 'checking' } });
});

afterEach(() => {
  cleanup();
  holder.cloud = null;
  localStorage.clear();
  forgetDeviceClaim();
  // Un cierre que una prueba dejó sin soltar no vuelve viejas las revisiones de la siguiente
  settleSignOut();
  usePreferences.setState(DEFAULT_PREFERENCES);
  useCloud.setState({ state: { status: 'off' } });
  useAccess.setState({ mfa: { status: 'not-required' }, signup: NO_SIGNUP_PENDING });
});

describe('CloudBridge después de cerrar la sesión', () => {
  it.each([
    // Sin sesión la nube no deja leer la fila de la cuenta, así que se ve como un registro que falta
    ['la nube ya no deja leer su registro', ACCOUNT.unregistered, false],
    ['la nube todavía lee su registro', ACCOUNT.registered, true],
  ] as const)(
    'tocar Cerrar sesión antes de que el puente se conecte no reabre el perfil ni pide Completa tu registro (%s)',
    async (_case, session, registered) => {
      const fake = makeFakeCloud({ session });
      if (registered) fake.acceptances = [PRIVACY_NOTICE_VERSION];
      fake.remoteAccount = { adult_confirmed_at: null };
      // El servidor tarda en contestar el cierre y las lecturas de la sesión, así el orden es siempre el de la carrera
      fake.holdSignOut = true;
      fake.holdSession = true;
      holder.cloud = fake.cloud;
      usePreferences.setState({ sessionUserId: 'perfil-local' });

      // El alumno cierra la sesión antes de que el SDK baje y el puente se conecte
      signOut();
      await waitFor(() => {
        expect(fake.signOuts).toEqual([{ scope: 'local' }]);
      });
      expect(fake.session).not.toBeNull();
      // Se conecta el puente. La revisión del arranque y la del SIGNED_IN que repite el SDK leen la sesión que el
      // servidor todavía no cierra
      mount();
      await waitFor(() => {
        expect(fake.heldSessionReads).toBe(1);
      });
      act(() => {
        fake.emit('SIGNED_IN');
      });
      await waitFor(() => {
        expect(fake.heldSessionReads).toBe(2);
      });

      // El servidor contesta el cierre. El SDK quita la sesión y avisa SIGNED_OUT, que deja la app sin sesión
      fake.holdSession = false;
      act(() => {
        fake.releaseSignOut();
      });
      await waitFor(() => {
        expect(useCloud.getState().state).toEqual({ status: 'signed-out' });
      });

      // Ahora llegan las dos lecturas viejas, con la sesión que ya se cerró
      act(() => {
        fake.releaseSession();
      });
      await waitFor(() => {
        expect(fake.roleReads).toBe(2);
      });
      // Unir la cuenta, reclamar el dispositivo y leer el registro tardan lo que tarda la base del navegador, así que se
      // les da tiempo de sobra para que, si siguieran, se notara
      await pause(300);
      expect(useCloud.getState().state).toEqual({ status: 'signed-out' });
      expect(useAccess.getState().signup).toEqual(NO_SIGNUP_PENDING);
      expect(usePreferences.getState().sessionUserId).toBeNull();
      expect(fake.claims).toEqual([]);
      expect(fake.checks).toBe(0);
      // Tampoco vuelve a crear en este navegador el perfil que el cierre de sesión acababa de dejar
      expect(await findAccountByEmail(api(), session.email)).toBeUndefined();
    },
  );

  it('una revisión de la sesión que se estaba cerrando no avisa que la nube falló ni reintenta', async () => {
    const fake = makeFakeCloud({ session: ACCOUNT.failing });
    fake.acceptances = [PRIVACY_NOTICE_VERSION];
    fake.holdSignOut = true;
    fake.holdSession = true;
    holder.cloud = fake.cloud;
    signOut();
    await waitFor(() => {
      expect(fake.signOuts).toHaveLength(1);
    });
    mount();
    await waitFor(() => {
      expect(fake.heldSessionReads).toBe(1);
    });
    // Con la sesión ya revocada en el servidor, leer el rol de la cuenta falla
    fake.failRole = 'error';
    fake.holdSession = false;
    act(() => {
      fake.releaseSession();
    });
    await waitFor(() => {
      expect(fake.roleReads).toBe(1);
    });
    await pause(50);
    expect(useCloud.getState().state).toEqual({ status: 'checking' });

    act(() => {
      fake.releaseSignOut();
    });
    await waitFor(() => {
      expect(useCloud.getState().state).toEqual({ status: 'signed-out' });
    });
  });

  it('al cerrar la sesión el vigilante del dispositivo se detiene y no saca con otro motivo mientras la nube la cierra', async () => {
    const fake = makeFakeCloud({ session: ACCOUNT.guard });
    fake.acceptances = [PRIVACY_NOTICE_VERSION];
    holder.cloud = fake.cloud;
    mount();
    await waitFor(() => {
      expect(usePreferences.getState().sessionUserId).not.toBeNull();
    });
    const checksBefore = fake.checks;
    fake.holdSignOut = true;
    signOut();
    await waitFor(() => {
      expect(fake.signOuts).toHaveLength(1);
    });
    // Otro dispositivo gana la cuenta y esta pestaña vuelve a enfocarse, pasados unos minutos, antes de que el servidor
    // conteste el cierre
    fake.row = { device_id: 'otro-navegador' };
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 120_000);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    vi.useRealTimers();
    await pause(50);
    expect(fake.checks).toBe(checksBefore);
    expect(fake.signOuts).toHaveLength(1);
    expect(useCloud.getState().state).not.toMatchObject({ reason: 'other_device' });

    act(() => {
      fake.releaseSignOut();
    });
    await waitFor(() => {
      expect(useCloud.getState().state).toEqual({ status: 'signed-out' });
    });
  });

  it('el segundo factor que se revisaba al cerrar la sesión no tapa la app después', async () => {
    const fake = makeFakeCloud({ session: ACCOUNT.mfa });
    fake.acceptances = [PRIVACY_NOTICE_VERSION];
    fake.role = 'physician';
    fake.flags = { requireMfa: true };
    localStorage.setItem(FLAGS_KEY, JSON.stringify({ requireMfa: true }));
    // Supabase tarda en contestar el nivel de la sesión
    const mfa = fake.cloud.auth.mfa;
    const level = mfa.getAuthenticatorAssuranceLevel.bind(mfa);
    let answerLevel: () => void = () => undefined;
    vi.spyOn(mfa, 'getAuthenticatorAssuranceLevel').mockImplementation(
      () =>
        new Promise((resolve) => {
          answerLevel = () => {
            resolve(level());
          };
        }),
    );
    holder.cloud = fake.cloud;
    mount();
    await waitFor(() => {
      expect(useAccess.getState().mfa).toEqual({ status: 'checking' });
    });

    signOut();
    await waitFor(() => {
      expect(useCloud.getState().state).toEqual({ status: 'signed-out' });
    });
    expect(useAccess.getState().mfa).toEqual({ status: 'not-required' });

    // Llega la respuesta, de una sesión que ya no existe
    act(() => {
      answerLevel();
    });
    await pause(50);
    expect(useAccess.getState().mfa).toEqual({ status: 'not-required' });
  });

  it('si entra otra persona mientras una revisión de la anterior espera, la revisión vieja no la vuelve a abrir', async () => {
    const fake = makeFakeCloud({ session: ACCOUNT.first });
    fake.acceptances = [PRIVACY_NOTICE_VERSION];
    holder.cloud = fake.cloud;
    mount();
    await waitFor(() => {
      expect(usePreferences.getState().sessionUserId).not.toBeNull();
    });
    // Supabase avisa la sesión de la primera persona, como al renovar su token
    const first = announced(ACCOUNT.first);
    act(() => {
      fake.emit('TOKEN_REFRESHED', first);
    });
    // Una revisión de la primera persona se queda esperando a la red
    fake.holdSession = true;
    act(() => {
      fake.emit('USER_UPDATED', first);
    });
    await waitFor(() => {
      expect(fake.heldSessionReads).toBe(1);
    });

    // Entra otra persona, por ejemplo en otra pestaña, y su revisión termina antes
    fake.holdSession = false;
    fake.session = ACCOUNT.second;
    const second = announced(ACCOUNT.second);
    act(() => {
      fake.emit('SIGNED_IN', second);
    });
    const secondProfile = await waitFor(async () => {
      const account = await findAccountByEmail(api(), ACCOUNT.second.email);
      expect(account).toBeDefined();
      expect(usePreferences.getState().sessionUserId).toBe(account?.userId);
      return account?.userId;
    });
    const linkedTo = () => {
      const state = useCloud.getState().state;
      return state.status === 'linked' ? state.identity.authId : null;
    };
    expect(linkedTo()).toBe(ACCOUNT.second.id);

    // Llega la lectura vieja, con la sesión de la primera persona
    act(() => {
      fake.releaseSession();
    });
    await pause(300);
    expect(linkedTo()).toBe(ACCOUNT.second.id);
    expect(usePreferences.getState().sessionUserId).toBe(secondProfile);
  });
});
