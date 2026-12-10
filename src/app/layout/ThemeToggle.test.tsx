// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PREFERENCES_STORAGE_KEY, syncThemeFromStorage, usePreferences } from '@/app/preferences';
import { t } from '@/i18n/es-MX';
import { ThemeToggle } from './ThemeToggle';

const initial = usePreferences.getState();

afterEach(() => {
  cleanup();
  usePreferences.setState({ theme: initial.theme, themeChosen: initial.themeChosen });
  localStorage.clear();
});

describe('botón de modo claro y oscuro de la barra', () => {
  it('empieza en claro, cambia a oscuro y lo guarda como elegido', () => {
    usePreferences.setState({ theme: 'light', themeChosen: false });
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button', { name: t.theme.toDark }));
    expect(usePreferences.getState()).toMatchObject({ theme: 'dark', themeChosen: true });
    expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}')).toMatchObject({
      theme: 'dark',
      themeChosen: true,
    });
    fireEvent.click(screen.getByRole('button', { name: t.theme.toLight }));
    expect(usePreferences.getState().theme).toBe('light');
  });

  it('el tema que cambia otra pestaña llega a esta', () => {
    usePreferences.setState({ theme: 'light', themeChosen: false });
    syncThemeFromStorage({
      key: PREFERENCES_STORAGE_KEY,
      newValue: JSON.stringify({ theme: 'dark', themeChosen: true }),
    });
    expect(usePreferences.getState()).toMatchObject({ theme: 'dark', themeChosen: true });
    // Otras claves no tocan el tema
    syncThemeFromStorage({ key: 'otra', newValue: JSON.stringify({ theme: 'light' }) });
    expect(usePreferences.getState().theme).toBe('dark');
  });
});
