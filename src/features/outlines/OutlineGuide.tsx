// La guía de apuntes, en /apuntes?guia. A la izquierda los temas, y a la derecha uno a la vez, que se escribe solo y enseña
// las tarjetas que salen. Debajo, una práctica que usa el mismo motor que los apuntes y que no se guarda en ningún lado.
// No lee ni escribe apuntes, así que se abre también sin curso activo
import { Check, Circle, RotateCcw } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { lessonPath } from '@/engines/lessonMoments';
import {
  outlinesGuideText,
  type GuideChallenge,
  type GuideTopic,
} from '@/i18n/lanes/outlinesGuide';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { TextAreaField } from '@/ui/components/field';
import { Kbd } from '@/ui/components/key-hint';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { readLastLesson } from '../home/student/lastLesson';
import { StudyMethodsCard } from '../shared/StudyMethodsCard';
import { myCoursesPath } from '../store/paths';
import { challengesIn, guideCards, guideNodes, practiceLines, type GuideCard } from './guideModel';
import { guideHref } from './outlineNav';

const text = outlinesGuideText;
const GROUPS = ['buttons', 'marks', 'keys'] as const;
const CHALLENGES = Object.keys(text.practice.items) as GuideChallenge[];
/** Cada cuánto aparece otra letra, y lo más que tarda el ejemplo entero */
const LETTER_MS = 35;
const WHOLE_MS = 1800;

export function OutlineGuide({ userId }: { userId: string }) {
  const [params] = useSearchParams();
  const topic = text.topics.find((entry) => entry.key === params.get('guia')) ?? text.topics[0];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start">
        <TopicList current={topic?.key ?? ''} from={params.get('desde')} />
        <div className="flex min-w-0 flex-col gap-4">
          {topic ? <Topic key={topic.key} topic={topic} /> : null}
          <Practice userId={userId} />
        </div>
      </div>
      <StudyMethodsCard />
    </div>
  );
}

function TopicList({
  current,
  from,
}: {
  current: string;
  /** El apunte desde donde se abrió la guía, para no perderlo al cambiar de tema */
  from: string | null;
}) {
  return (
    <nav
      aria-label={text.topicsLabel}
      className="flex min-w-0 gap-4 max-lg:overflow-x-auto max-lg:overscroll-x-contain max-lg:p-1 lg:sticky lg:top-20 lg:flex-col lg:gap-3 lg:rounded-lg lg:border lg:border-line lg:bg-surface lg:p-2"
    >
      {GROUPS.map((group) => (
        <div key={group} className="flex shrink-0 flex-col gap-1">
          <h2 className="px-3 text-sm font-semibold text-fg-muted lg:pt-1">{text.groups[group]}</h2>
          <ul className="m-0 flex list-none gap-2 p-0 lg:flex-col lg:gap-0.5">
            {text.topics
              .filter((topic) => topic.group === group)
              .map((topic) => {
                const active = topic.key === current;
                return (
                  <li key={topic.key}>
                    <Link
                      to={guideHref(topic.key, from)}
                      replace
                      preventScrollReset
                      aria-current={active ? 'true' : undefined}
                      className={cn(
                        'press flex min-h-touch lg:pointer-fine:min-h-10 items-center gap-2 rounded-full border px-3 text-base font-semibold whitespace-nowrap lg:rounded-md',
                        active
                          ? 'border-indicator bg-primary-soft text-heading'
                          : 'border-line bg-surface text-fg hover:bg-muted lg:border-transparent',
                      )}
                    >
                      {topic.mark ? (
                        <code className="min-w-9 font-mono text-primary-ink">{topic.mark}</code>
                      ) : null}
                      {topic.name}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Topic({ topic }: { topic: GuideTopic }) {
  const titleId = useId();
  const [round, setRound] = useState(0);
  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-prose min-w-0 flex-1 basis-64 flex-col gap-1">
          <CardTitle id={titleId}>{topic.name}</CardTitle>
          <p className="text-base text-fg">{topic.body}</p>
        </div>
        {topic.lines.length > 0 ? (
          <Button
            type="button"
            variant="tint"
            onClick={() => {
              setRound(round + 1);
            }}
          >
            <RotateCcw aria-hidden />
            {text.demo.again}
          </Button>
        ) : null}
      </div>
      {topic.lines.length > 0 ? <Demo key={round} topic={topic} /> : null}
      {topic.keys ? (
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3">
          {topic.keys.map((row) => (
            <div key={row.does} className="contents">
              <dt className="flex gap-1">
                {row.keys.map((key) => (
                  <Kbd key={key}>{key}</Kbd>
                ))}
              </dt>
              <dd className="m-0">{row.does}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </Card>
  );
}

/** Cuántas letras van, hasta el total. Con movimiento reducido salen todas de una vez */
function useTyped(total: number): number {
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (still) return;
    const step = Math.max(1, Math.ceil((total * LETTER_MS) / WHOLE_MS));
    const timer = setInterval(() => {
      setCount((now) => {
        if (now + step >= total) clearInterval(timer);
        return Math.min(total, now + step);
      });
    }, LETTER_MS);
    return () => {
      clearInterval(timer);
    };
  }, [total, still]);
  return still ? total : count;
}

function Demo({ topic }: { topic: GuideTopic }) {
  const total = topic.lines.reduce((sum, line) => sum + line.text.length, 0);
  const typed = useTyped(total);
  const done = typed >= total;
  const cards = useMemo(
    () => guideCards(guideNodes(topic.after ? [{ text: topic.after, depth: 0 }] : topic.lines)),
    [topic],
  );
  const lines = topic.lines.map((line, index) => {
    const before = topic.lines.slice(0, index).reduce((sum, entry) => sum + entry.text.length, 0);
    return { ...line, shown: line.text.slice(0, Math.max(0, typed - before)) };
  });
  return (
    <div className="grid gap-4 rounded-md bg-muted p-4 md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="text-sm font-semibold text-fg-muted">{text.demo.writing}</h3>
        {/* El lector de pantalla oye la línea completa y no letra por letra */}
        <p className="sr-only">{topic.lines.map((line) => line.text).join('. ')}</p>
        <div aria-hidden className="flex flex-col gap-1 font-mono text-base break-words">
          {lines.map((line) => (
            <p
              key={line.text}
              className="min-h-5"
              style={{ paddingLeft: `${line.depth * 1.25}rem` }}
            >
              {line.shown}
            </p>
          ))}
        </div>
        {topic.after && done ? (
          <div className="animate-pop flex flex-col gap-1 pt-1">
            <h3 className="text-sm font-semibold text-fg-muted">{text.demo.pressed}</h3>
            <p className="font-mono text-base break-words">{topic.after}</p>
          </div>
        ) : null}
      </div>
      {/* El lugar del resultado se aparta desde el principio, así la página no brinca cuando aparece */}
      <div className={cn('flex min-w-0 flex-col gap-2', done ? 'animate-pop' : 'invisible')}>
        <h3 className="text-sm font-semibold text-fg-muted">
          {topic.outcome
            ? text.demo.outcome
            : cards.length > 1
              ? text.demo.manyCards
              : text.demo.cards}
        </h3>
        {topic.outcome ? <p>{topic.outcome}</p> : <CardFaces cards={cards} />}
      </div>
    </div>
  );
}

/** Las dos caras de cada tarjeta, la pregunta arriba y la respuesta debajo de una línea */
function CardFaces({ cards }: { cards: readonly GuideCard[] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-3 p-0">
      {cards.map((card) => (
        <li
          key={card.id}
          className="flex min-w-0 flex-col rounded-md border border-line bg-surface text-base break-words"
        >
          <p className="px-3 py-2 font-semibold text-heading">{card.front}</p>
          <p className="border-t border-line px-3 py-2 whitespace-pre-line">{card.back}</p>
          {card.tags.length > 0 ? (
            <p className="px-3 pb-2 text-sm text-fg-muted">
              <span className="sr-only">{text.demo.tags} </span>
              {card.tags.map((tag) => `#${tag}`).join(' ')}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Practice({ userId }: { userId: string }) {
  const titleId = useId();
  const [value, setValue] = useState('');
  // Un reto cumplido se queda cumplido aunque borres la línea para probar otra cosa
  const [done, setDone] = useState<ReadonlySet<GuideChallenge>>(new Set());
  const cards = useMemo(() => guideCards(guideNodes(practiceLines(value))), [value]);
  const [lesson] = useState(() => readLastLesson(userId));
  const practice = text.practice;
  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-4">
      <CardTitle id={titleId}>{practice.title}</CardTitle>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
        <TextAreaField
          label={practice.label}
          // El título de la tarjeta ya lo dice. La etiqueta queda para el lector de pantalla
          className="[&>label]:sr-only"
          hint={practice.hint}
          placeholder={practice.placeholder}
          rows={5}
          maxLength={1000}
          spellCheck={false}
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            const met = challengesIn(guideNodes(practiceLines(next)));
            if (met.some((key) => !done.has(key))) setDone(new Set([...done, ...met]));
          }}
        />
        <div className="flex flex-col gap-2">
          <h3 className="text-base font-semibold text-fg">{practice.challenges}</h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {CHALLENGES.map((key) => {
              const met = done.has(key);
              return (
                <li key={key} className="flex items-start gap-2 text-base">
                  {met ? (
                    <Check aria-hidden className="animate-pop size-5 shrink-0 text-success" />
                  ) : (
                    <Circle aria-hidden className="size-5 shrink-0 text-line-strong" />
                  )}
                  <span className="min-w-0 flex-1">
                    {practice.items[key].name}{' '}
                    <code className="font-mono font-semibold whitespace-nowrap text-primary-ink">
                      {practice.items[key].mark}
                    </code>
                    {met ? <span className="sr-only"> {practice.done}</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <p role="status" className="text-sm text-fg-muted">
        {cards.length === 0 ? practice.none : practice.count(cards.length)}
      </p>
      {cards.length > 0 ? <CardFaces cards={cards} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to={lesson ? lessonPath(lesson.lessonId) : myCoursesPath}>
            {practice.useInLesson}
          </Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={value === '' && done.size === 0}
          onClick={() => {
            setValue('');
            setDone(new Set());
          }}
        >
          {practice.clear}
        </Button>
      </div>
    </Card>
  );
}
