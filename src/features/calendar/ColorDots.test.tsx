// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { ColorDots } from './ColorDots';

describe('ColorDots', () => {
  it('la primera opción dice a la vista de dónde sale su color', () => {
    const shown = (subjectTitle: string | null, needsSubject = false) => {
      const { unmount } = render(
        <ColorDots
          value={null}
          subjectTitle={subjectTitle}
          needsSubject={needsSubject}
          onChange={vi.fn()}
        />,
      );
      const text = [calendarDatesText.colorAutoShort, calendarDatesText.colorAutoNoneShort].filter(
        (label) => screen.queryByText(label) !== null,
      );
      unmount();
      return text;
    };
    expect(shown('Bioquímica')).toEqual(['De la materia']);
    expect(shown(null)).toEqual(['Sin color']);
    // Un examen que todavía no elige su materia
    expect(shown(null, true)).toEqual(['De la materia']);
  });

  it('son siete opciones con nombre, y elegir la primera quita el color', async () => {
    const onChange = vi.fn();
    render(<ColorDots value="aqua" subjectTitle="Bioquímica" onChange={onChange} />);
    expect(screen.getAllByRole('radio')).toHaveLength(7);
    expect(screen.getByRole('radio', { name: calendarDatesText.colors.aqua })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: calendarDatesText.colorAuto }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
