// Las prácticas del capítulo del Calendario. Viven solo en memoria, así que no crean fechas ni comparten nada con nadie.
// Los colores y la casilla del instructor son los mismos del Calendario
import { useState, type SyntheticEvent } from 'react';
import type { DateColor } from '@/data/schemas/studentDates';
import { calendarDatesText } from '@/i18n/lanes/calendarDates';
import { tourTexts } from '@/i18n/tour';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CheckboxField, fieldControl } from '@/ui/components/field';
import { SUBJECT_TONE_CLASSES } from '@/ui/tones';
import { ColorDots } from '../../calendar/ColorDots';
import { dateTone } from '../../calendar/dateMarks';
import { PracticeArea } from './PracticeArea';

const text = tourTexts.chapters.practice;
const DAYS = [14, 15, 16, 17, 18];
const CHIP = 'truncate rounded-md px-3 py-2 text-base font-semibold';

export function DatePractice() {
  // Sin día elegido, para que el paso se cumpla tocando uno
  const [day, setDay] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [saved, setSaved] = useState<{ day: number; title: string } | null>(null);
  const save = (event: SyntheticEvent) => {
    event.preventDefault();
    if (day === null) return;
    setSaved({ day, title: title.trim() || text.examExample });
    setTitle('');
  };
  return (
    <PracticeArea status={saved ? text.dateSaved(saved.day) : ''}>
      <div role="group" aria-label={text.daysLabel} className="grid grid-cols-5 gap-1">
        {DAYS.map((value) => (
          <button
            key={value}
            type="button"
            aria-label={text.day(value)}
            aria-pressed={day === value}
            onClick={() => {
              setDay(value);
            }}
            className={cn(
              'press relative min-h-touch rounded-md border-2 text-base font-semibold tabular-nums',
              day === value
                ? 'border-indicator bg-primary-soft text-heading'
                : 'border-line bg-surface text-fg',
            )}
          >
            {value}
            {saved?.day === value ? (
              <span
                aria-hidden
                className="absolute bottom-1.5 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-indicator"
              />
            ) : null}
          </button>
        ))}
      </div>
      {day === null ? null : (
        <form className="flex flex-wrap gap-2" onSubmit={save}>
          <input
            type="text"
            aria-label={text.dateField}
            placeholder={text.examExample}
            maxLength={60}
            autoComplete="off"
            value={title}
            className={cn(fieldControl, 'min-h-touch min-w-0 flex-1 basis-40')}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
          <Button type="submit" variant="light">
            {calendarDatesText.form.save}
          </Button>
        </form>
      )}
      {saved ? <p className={cn(CHIP, 'bg-surface')}>{saved.title}</p> : null}
    </PracticeArea>
  );
}

export function ColorPractice() {
  const [color, setColor] = useState<DateColor | null>(null);
  return (
    <PracticeArea status="">
      {/* Como una fecha del Calendario, con el fondo suave y la tinta de su tono */}
      <p
        className={cn(
          CHIP,
          SUBJECT_TONE_CLASSES[dateTone({ color, subjectTitle: text.exampleSubject })].chip,
        )}
      >
        {text.colorExample}
      </p>
      {/* La primera opción lleva su nombre, y con el dedo los seis colores van en el renglón de abajo */}
      <div className="rounded-md bg-surface p-1.5">
        <ColorDots value={color} subjectTitle={text.exampleSubject} onChange={setColor} />
      </div>
    </PracticeArea>
  );
}

export function InstructorPractice() {
  const [share, setShare] = useState(false);
  const form = calendarDatesText.form;
  return (
    <PracticeArea status="">
      <p className={cn(CHIP, 'bg-surface')}>{text.examExample}</p>
      <div className="rounded-md bg-surface p-3">
        <CheckboxField
          label={form.share}
          hint={share ? form.shareOn : form.shareOff}
          checked={share}
          onChange={(event) => {
            setShare(event.target.checked);
          }}
        />
      </div>
    </PracticeArea>
  );
}
