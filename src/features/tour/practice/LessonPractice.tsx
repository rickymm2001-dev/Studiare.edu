// Las prácticas del capítulo de la clase. Viven solo en memoria, así que no crean apuntes, tarjetas, dudas ni marcas
import { useState } from 'react';
import { tourTexts } from '@/i18n/tour';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { fieldControl } from '@/ui/components/field';
import { PracticeArea } from './PracticeArea';

const text = tourTexts.chapters.practice;
const LINE = 'rounded-md bg-surface px-3 py-2 text-base break-words';

export function NotePractice() {
  const [notes, setNotes] = useState<string[]>([text.noteExample]);
  const [draft, setDraft] = useState('');
  const [added, setAdded] = useState(false);
  return (
    <PracticeArea status={added ? text.noteSaved : ''}>
      <ul className="m-0 flex max-h-28 list-none flex-col gap-1 overflow-y-auto p-0">
        {notes.map((note, index) => (
          <li key={index} className={LINE}>
            {note}
          </li>
        ))}
      </ul>
      <input
        type="text"
        aria-label={text.noteField}
        placeholder={text.notePlaceholder}
        maxLength={80}
        autoComplete="off"
        value={draft}
        className={cn(fieldControl, 'min-h-touch w-full')}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || draft.trim() === '') return;
          event.preventDefault();
          setNotes([...notes, draft.trim()]);
          setDraft('');
          setAdded(true);
        }}
      />
    </PracticeArea>
  );
}

/** Una línea y un botón que hace algo con ella */
function LinePractice({ line, action, done }: { line: string; action: string; done: string }) {
  const [pressed, setPressed] = useState(false);
  return (
    <PracticeArea status={pressed ? done : ''}>
      <p className={LINE}>{line}</p>
      <Button
        type="button"
        variant="light"
        className="self-start"
        onClick={() => {
          setPressed(true);
        }}
      >
        {action}
      </Button>
    </PracticeArea>
  );
}

export const CardPractice = () => (
  <LinePractice line={text.cardLine} action={text.makeCard} done={text.cardMade} />
);

export const DoubtPractice = () => (
  <LinePractice line={text.doubtLine} action={text.saveDoubt} done={text.doubtSaved} />
);

export function SeenPractice() {
  const [seen, setSeen] = useState(false);
  return (
    <PracticeArea status={seen ? text.marked : ''}>
      <p className={LINE}>{text.lessonName}</p>
      <Button
        type="button"
        variant="light"
        className="self-start"
        onClick={() => {
          setSeen(!seen);
        }}
      >
        {seen ? text.unmarkSeen : text.markSeen}
      </Button>
    </PracticeArea>
  );
}
