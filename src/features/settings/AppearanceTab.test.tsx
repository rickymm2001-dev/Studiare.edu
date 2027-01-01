// @vitest-environment jsdom
// Pestaña Apariencia de pregrado. Cada cambio se guarda al momento y Deshacer regresa solo ese cambio
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePreferences } from '@/app/preferences';
import { t } from '@/i18n/es-MX';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { Toaster } from '@/ui/components/toast';
import { useToasts } from '@/ui/components/toastStore';
import { AppearanceTab } from './AppearanceTab';

const text = t.appearance;
const changed = settingsTabsText.appearance.changed;
const start = usePreferences.getState();

// jsdom no trae la captura del puntero que usa el aviso
Element.prototype.hasPointerCapture = () => false;

beforeEach(() => {
  usePreferences.setState({
    theme: 'light',
    appearance: {
      ...start.appearance,
      font: 'inter',
      size: 'md',
      animations: true,
      confetti: true,
      sounds: true,
    },
  });
});
afterEach(() => {
  cleanup();
  useToasts.setState({ toasts: [] });
  usePreferences.setState({ theme: start.theme, appearance: start.appearance });
});

function show() {
  render(
    <>
      <AppearanceTab />
      <Toaster />
    </>,
  );
  return userEvent.setup();
}
const undo = () => screen.findByRole('button', { name: settingsTabsText.appearance.undo });

describe('pestaña Apariencia', () => {
  it('elegir un tema lo guarda al momento y Deshacer regresa el de antes', async () => {
    const user = show();
    const theme = within(screen.getByRole('region', { name: t.theme.legend }));
    expect(theme.getAllByRole('button')).toHaveLength(3);
    await user.click(theme.getByRole('button', { name: t.theme.dark }));
    expect(usePreferences.getState().theme).toBe('dark');
    expect(theme.getByRole('button', { name: t.theme.dark })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getAllByText(changed.theme.dark)[0]).toBeVisible();
    await user.click(await undo());
    expect(usePreferences.getState().theme).toBe('light');
  });

  it('un aviso nuevo reemplaza al anterior, y Deshacer no toca los otros cambios', async () => {
    const user = show();
    await user.click(screen.getByRole('button', { name: text.sizes.lg }));
    await user.click(screen.getByRole('switch', { name: text.animations }));
    expect(usePreferences.getState().appearance).toMatchObject({ size: 'lg', animations: false });
    await waitFor(() => {
      expect(useToasts.getState().toasts).toHaveLength(1);
    });
    await user.click(await undo());
    expect(usePreferences.getState().appearance).toMatchObject({ size: 'lg', animations: true });
  });

  it('elegir lo que ya está puesto no avisa nada', async () => {
    const user = show();
    await user.click(screen.getByRole('button', { name: t.theme.light }));
    expect(useToasts.getState().toasts).toEqual([]);
  });

  it('en Avanzado están la fuente, el confeti y los sonidos. Sin animaciones no hay confeti', async () => {
    const user = show();
    await user.click(screen.getByText(settingsTabsText.appearance.advanced));
    await user.click(screen.getByRole('button', { name: text.fonts.lexend[0] }));
    await user.click(screen.getByRole('switch', { name: text.sounds }));
    expect(usePreferences.getState().appearance).toMatchObject({ font: 'lexend', sounds: false });
    expect(screen.getByRole('button', { name: text.tryIt })).toBeVisible();
    await user.click(screen.getByRole('switch', { name: text.animations }));
    expect(screen.getByRole('switch', { name: text.confetti })).toBeDisabled();
  });
});
