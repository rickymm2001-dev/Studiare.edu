// @vitest-environment jsdom
// Los minutos del Pomodoro se escriben con libertad y se corrigen al salir del campo
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeUser } from '@/data/testing/fixtures';
import { t } from '@/i18n/es-MX';
import { PomodoroSettingsForm } from './Pomodoro';

afterEach(cleanup);

const value = { ...makeUser().settings.pomodoro, focusMinutes: 25, notifications: false };
const setup = () => {
  const onSave = vi.fn(() => Promise.resolve());
  render(<PomodoroSettingsForm value={value} onSave={onSave} />);
  return { onSave, user: userEvent.setup(), field: screen.getByLabelText(t.pomodoro.focusMinutes) };
};

describe('los minutos del Pomodoro', () => {
  it('se pueden borrar y escribir 30 sin que quede 130', async () => {
    const { onSave, user, field } = setup();
    await user.clear(field);
    expect(field).toHaveValue(null);
    await user.type(field, '30');
    expect(field).toHaveValue(30);
    await user.click(screen.getByRole('button', { name: t.settings.saveChanges }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ focusMinutes: 30 }));
    });
  });

  it('al salir, vacío regresa al número que había y uno de más baja al tope', async () => {
    const { user, field } = setup();
    await user.clear(field);
    await user.tab();
    expect(field).toHaveValue(25);
    await user.clear(field);
    await user.type(field, '999');
    await user.tab();
    expect(field).toHaveValue(180);
  });

  it('con Enter guarda el número ya corregido', async () => {
    const { onSave, user, field } = setup();
    await user.clear(field);
    await user.type(field, '999{Enter}');
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ focusMinutes: 180 }));
    });
    expect(field).toHaveValue(180);
  });
});
