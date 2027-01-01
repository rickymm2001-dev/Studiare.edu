// Las prácticas del capítulo de las herramientas de apuntes. Viven solo en memoria. Las marcas pasan por el mismo motor
// que los apuntes, así el recorrido nunca promete una tarjeta que el editor no haría
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { outlinesGuideText } from '@/i18n/lanes/outlinesGuide';
import { tourTexts } from '@/i18n/tour';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { fieldControl } from '@/ui/components/field';
import { Kbd } from '@/ui/components/key-hint';
import { SegmentedControl } from '@/ui/components/segmented';
import { guideCards, guideNodes } from '../../outlines/guideModel';
import { PracticeArea } from './PracticeArea';

const text = tourTexts.chapters.practice;
const panel = lessonStudyPanelText.composer;
const LINE = 'rounded-md bg-surface px-3 py-2 text-base break-words';

/**
 * Meter y sacar una línea. Tab y Mayús con Tab hacen lo mismo que los botones dentro de la caja, solo cuando hay algo que
 * mover. Si no, Tab sigue su camino y nadie queda atrapado
 */
export function IndentPractice() {
  const [nested, setNested] = useState<boolean | null>(null);
  const [line, setLine] = useState<string>(text.childLine);
  return (
    <PracticeArea status={nested === null ? '' : nested ? text.indented : text.outdented}>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        <li className={LINE}>{text.parentLine}</li>
        <li className={cn('flex transition-[margin]', nested && 'ml-6')}>
          <input
            type="text"
            aria-label={text.childField}
            maxLength={80}
            autoComplete="off"
            value={line}
            className={cn(fieldControl, 'min-h-touch w-full')}
            onChange={(event) => {
              setLine(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;
              // Ya está donde la tecla la llevaría
              if (event.shiftKey !== (nested === true)) return;
              event.preventDefault();
              setNested(!event.shiftKey);
            }}
          />
        </li>
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="light"
          className="max-[22rem]:px-2.5"
          onClick={() => {
            setNested(true);
          }}
        >
          {panel.indent}
        </Button>
        <Button
          type="button"
          variant="light"
          className="max-[22rem]:px-2.5"
          onClick={() => {
            setNested(false);
          }}
        >
          {panel.outdent}
        </Button>
      </div>
    </PracticeArea>
  );
}

/** Los ejemplos de la guía de apuntes, con su línea y su marca */
const MARKS = outlinesGuideText.topics.flatMap((topic) =>
  ['pregunta', 'dos-sentidos', 'hueco'].includes(topic.key) && topic.mark
    ? [{ key: topic.key, mark: topic.mark, line: topic.lines[0]?.text ?? '' }]
    : [],
);

export function MarksPractice() {
  const [key, setKey] = useState(MARKS[0]?.key ?? '');
  const chosen = MARKS.find((mark) => mark.key === key) ?? MARKS[0];
  const line = chosen?.line ?? '';
  const cards = guideCards(guideNodes([{ text: line, depth: 0 }]));
  return (
    <PracticeArea status={text.cardsOut(cards.length)}>
      <SegmentedControl
        label={text.marksLabel}
        options={MARKS.map((mark) => ({ value: mark.key, label: mark.mark }))}
        value={key}
        onChange={setKey}
        className="self-start"
        itemClassName="min-h-touch font-mono"
      />
      <p className={cn(LINE, 'font-mono text-sm')}>{line}</p>
      <ul aria-label={text.cardsLabel} className="m-0 flex list-none flex-col gap-1 p-0">
        {cards.map((card) => (
          <li key={card.id} className={cn(LINE, 'flex flex-wrap items-center gap-x-2')}>
            <span className="font-semibold">{card.front}</span>
            <ArrowRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
            <span>{card.back}</span>
          </li>
        ))}
      </ul>
    </PracticeArea>
  );
}

export function MinutePractice() {
  const [marked, setMarked] = useState(false);
  return (
    <PracticeArea status={marked ? text.minuteSaved : ''}>
      <p className={cn(LINE, 'flex flex-wrap items-center justify-between gap-2')}>
        {text.doubtLine}
        {marked ? (
          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-sm font-semibold text-heading tabular-nums">
            {text.exampleMinute}
          </span>
        ) : null}
      </p>
      <Button
        type="button"
        variant="light"
        className="self-start"
        onClick={() => {
          setMarked(true);
        }}
      >
        {panel.minute}
      </Button>
    </PracticeArea>
  );
}

/** Los atajos de la clase, los mismos que lista su ayuda. No es práctica, así que no lleva el aviso de que no se guarda */
export function ShortcutsPractice() {
  return (
    <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 rounded-md bg-primary-soft p-3">
      {lessonStudyPanelText.help.shortcuts.map((row) => (
        <div key={row.what} className="contents">
          <dt className="flex gap-1">
            {row.keys.map((key) => (
              <Kbd key={key}>{key}</Kbd>
            ))}
          </dt>
          <dd className="m-0 text-base">{row.what}</dd>
        </div>
      ))}
    </dl>
  );
}
