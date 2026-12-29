// @vitest-environment jsdom
// Apariencia y el modo oscuro del menú, a la vez en pantalla. El del menú se guarda al momento y Apariencia lo sigue
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, usePreferences } from '@/app/preferences';
import { ThemeToggle } from '@/app/layout/ThemeToggle';
import { t } from '@/i18n/es-MX';
import { AppearanceSettings } from './AppearanceSettings';

afterEach(() => {
  cleanup();
  usePreferences.setState(DEFAULT_PREFERENCES);
});

describe('Apariencia con el modo oscuro del menú', () => {
  it('al cambiarlo en el menú, Apariencia marca lo mismo y no avisa de cambios sin guardar', () => {
    usePreferences.setState({ theme: 'light' });
    render(
      <>
        <ThemeToggle />
        <AppearanceSettings />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: t.theme.toDark }));
    expect(screen.getByRole('button', { name: t.theme.dark })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText(t.settings.unsaved)).toBeNull();
    expect(document.documentElement).toHaveClass('dark');
  });

  it('elegir el tema en Apariencia sigue siendo un cambio por guardar', () => {
    usePreferences.setState({ theme: 'light' });
    render(<AppearanceSettings />);
    fireEvent.click(screen.getByRole('button', { name: t.theme.dark }));
    expect(screen.getByText(t.settings.unsaved)).toBeVisible();
    expect(usePreferences.getState().theme).toBe('light');
  });
});
