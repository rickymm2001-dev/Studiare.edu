// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/es-MX';
import { useConfigUpdate } from '../configUpdate';
import { useUpdateNotice } from '../updateNotice';
import { ConfigUpdateNotice } from './ConfigUpdateNotice';

// Cuándo se aplica sola lo prueba src/app/autoUpdate.test.ts. Aquí, si aplica la página se va a recargar
const auto = vi.hoisted(() => ({ applied: false, requestUpdate: vi.fn() }));
vi.mock('../autoUpdate', () => ({ requestUpdate: auto.requestUpdate }));
auto.requestUpdate.mockImplementation((reason: string) => {
  if (!auto.applied) useUpdateNotice.setState({ [reason]: true });
  return Promise.resolve(auto.applied);
});

afterEach(() => {
  cleanup();
  auto.applied = false;
  auto.requestUpdate.mockClear();
  useConfigUpdate.setState({ pending: false });
  useUpdateNotice.setState({ config: false });
});

describe('aviso de configuración nueva', () => {
  it('no aparece mientras no haya nada pendiente', () => {
    render(<ConfigUpdateNotice />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('si se aplica sola no sale', async () => {
    auto.applied = true;
    useConfigUpdate.setState({ pending: true });
    render(<ConfigUpdateNotice />);
    await waitFor(() => {
      expect(auto.requestUpdate).toHaveBeenCalledWith('config');
    });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('si interrumpiría, explica qué pasó y ofrece recargar o dejarlo para después', async () => {
    act(() => {
      useConfigUpdate.getState().set(true);
    });
    render(<ConfigUpdateNotice />);
    expect(await screen.findByRole('status')).toHaveTextContent(t.configUpdate.title);
    expect(screen.getByRole('button', { name: t.configUpdate.reload })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: t.configUpdate.later }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(useConfigUpdate.getState().pending).toBe(false);
  });
});
