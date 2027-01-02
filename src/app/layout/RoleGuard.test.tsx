// @vitest-environment jsdom
// Guarda de rol de los paneles (FP-01). Sin sesión invita a entrar y regresa a la misma dirección, con sesión y sin el
// rol dice para quién es la sección, y mientras la sesión se comprueba no pinta ningún aviso. La revisión del rol no
// cambia en ningún caso
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JUST_ENTERED_MS, markJustEntered, useCloud, type CloudState } from '@/app/cloudState';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { isPregradoBuild } from '@/config/audience';
import type { Role } from '@/data/schemas/common';
import { t } from '@/i18n/es-MX';
import { accessLaneText } from '@/i18n/lanes/access';
import { RoleGuard } from './RoleGuard';

const INSIDE = 'Panel abierto';
const LINKED: CloudState = {
  status: 'linked',
  identity: { authId: 'auth-1', email: 'alumna@ejemplo.mx', alias: 'Alumna', role: 'student' },
};

afterEach(() => {
  cleanup();
  usePreferences.setState(DEFAULT_PREFERENCES);
  useCloud.getState().set({ status: 'off' });
});

function Arrived() {
  const state = useLocation().state as { from?: string } | null;
  return <p>Regresa a {state?.from}</p>;
}

function renderGuard({
  area = 'instructor',
  cloud,
  role = 'student',
  sessionUserId = null,
  database = 'real',
  entry = '/instructor/cursos?ver=todos#lista',
}: {
  area?: 'physician' | 'admin' | 'instructor';
  cloud: CloudState;
  role?: Role;
  sessionUserId?: string | null;
  database?: 'real' | 'demo';
  entry?: string;
}) {
  usePreferences.setState({ role, sessionUserId, database });
  useCloud.getState().set(cloud);
  const allow: Role[] =
    area === 'instructor' ? ['instructor', 'admin', 'owner'] : ['admin', 'owner'];
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path={accessLaneText.paths.signIn} element={<Arrived />} />
        <Route
          path="*"
          element={
            <RoleGuard allow={allow} area={area}>
              <p>{INSIDE}</p>
            </RoleGuard>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RoleGuard', () => {
  it.each([
    ['instructor', t.access.instructorTitle],
    ['admin', t.access.adminTitle],
  ] as const)('sin sesión, en el área %s invita a entrar y no niega el permiso', (area, title) => {
    renderGuard({ area, cloud: { status: 'signed-out' } });
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible();
    expect(screen.getByRole('heading', { name: t.session.signedOutTitle })).toBeVisible();
    expect(screen.getByRole('link', { name: t.session.goToWelcome })).toBeVisible();
    expect(screen.queryByText(t.access.description)).toBeNull();
    expect(screen.queryByText(t.roles.current(t.roles.names.student))).toBeNull();
    expect(screen.queryByText(INSIDE)).toBeNull();
  });

  it.runIf(isPregradoBuild())('Entrar regresa a la misma dirección, con lo que traía', () => {
    renderGuard({ cloud: { status: 'signed-out' } });
    fireEvent.click(screen.getByRole('link', { name: t.session.goToWelcome }));
    expect(screen.getByText('Regresa a /instructor/cursos?ver=todos#lista')).toBeVisible();
  });

  it.each([
    ['instructor', t.access.instructorTitle],
    ['admin', t.access.adminTitle],
  ] as const)('con sesión y sin el rol, en el área %s dice para quién es', (area, title) => {
    renderGuard({ area, cloud: LINKED, sessionUserId: 'alumna' });
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible();
    expect(screen.getByText(t.access.description)).toBeVisible();
    expect(screen.queryByText(t.session.signedOutTitle)).toBeNull();
    expect(screen.queryByText(INSIDE)).toBeNull();
  });

  it('a quien acaba de entrar no se le pide otra vez mientras su cuenta se une', () => {
    markJustEntered();
    renderGuard({ cloud: { status: 'signed-out' } });
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText(t.session.signedOutTitle)).toBeNull();
    act(() => {
      usePreferences.setState({ role: 'instructor', sessionUserId: 'maestra' });
      useCloud.getState().set(LINKED);
    });
    expect(screen.getByText(INSIDE)).toBeVisible();
    // La marca se gastó. Si después la sesión termina, se le pide entrar de inmediato
    act(() => {
      usePreferences.setState({ role: 'student', sessionUserId: null });
      useCloud.getState().set({ status: 'signed-out' });
    });
    expect(screen.getByText(t.session.signedOutTitle)).toBeVisible();
  });

  it('si la cuenta nunca se une, la espera termina y se puede entrar', () => {
    vi.useFakeTimers();
    try {
      markJustEntered();
      renderGuard({ cloud: { status: 'signed-out' } });
      expect(screen.queryByText(t.session.signedOutTitle)).toBeNull();
      act(() => {
        vi.advanceTimersByTime(JUST_ENTERED_MS);
      });
      expect(screen.getByText(t.session.signedOutTitle)).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it('mientras la sesión se comprueba no parpadea ningún aviso, y al unirse la cuenta abre el panel', () => {
    renderGuard({ cloud: { status: 'checking' } });
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByText(t.access.description)).toBeNull();
    expect(screen.queryByText(t.session.signedOutTitle)).toBeNull();
    expect(screen.queryByText(INSIDE)).toBeNull();
    act(() => {
      usePreferences.setState({ role: 'instructor', sessionUserId: 'maestra' });
      useCloud.getState().set(LINKED);
    });
    expect(screen.getByText(INSIDE)).toBeVisible();
  });

  it('sin poder comprobar la sesión, a quien no tiene una guardada le ofrece entrar', () => {
    renderGuard({ cloud: { status: 'error' } });
    expect(screen.getByRole('link', { name: t.session.goToWelcome })).toBeVisible();
    cleanup();
    renderGuard({ cloud: { status: 'error' }, sessionUserId: 'alumna' });
    expect(screen.getByText(t.access.description)).toBeVisible();
    expect(screen.queryByText(t.session.signedOutTitle)).toBeNull();
  });

  it('sin nube, y en la demostración, no se queda comprobando una sesión que nadie revisa', () => {
    renderGuard({ cloud: { status: 'off' } });
    expect(screen.getByText(t.access.description)).toBeVisible();
    cleanup();
    renderGuard({ cloud: { status: 'checking' }, database: 'demo' });
    expect(screen.getByText(t.access.description)).toBeVisible();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each(['instructor', 'admin', 'owner'] as const)('deja pasar a %s', (role) => {
    renderGuard({ role, cloud: LINKED, sessionUserId: 'maestra' });
    expect(screen.getByText(INSIDE)).toBeVisible();
  });

  it('un instructor no entra al área de admin', () => {
    renderGuard({ area: 'admin', role: 'instructor', cloud: LINKED, sessionUserId: 'maestra' });
    expect(screen.queryByText(INSIDE)).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: t.access.adminTitle })).toBeVisible();
  });
});
