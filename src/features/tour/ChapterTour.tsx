// El recorrido de pregrado por capítulos. La lista de capítulos, cada capítulo paso a paso y su cierre. El primer
// capítulo son los pasos de siempre (Tour.tsx). El alumno queda como visto solo al salir, porque mientras tenga la marca
// del registro TourLauncher conserva montado el recorrido, y si recarga a la mitad lo encuentra donde se quedó
import { Check, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { screenPath } from '@/app/screens';
import { tourTexts } from '@/i18n/tour';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { Button } from '@/ui/components/button';
import { ChapterDialog } from './ChapterDialog';
import {
  CHAPTER_IDS,
  CHAPTER_STEPS,
  chapterPath,
  markChapterSeen,
  nextChapter,
  readProgress,
  saveResume,
  type ChapterId,
  type PracticeChapterId,
  type PracticeId,
} from './chapters';
import { focusHomeTitle } from './focusHomeTitle';
import { CardPractice, DoubtPractice, NotePractice, SeenPractice } from './practice/LessonPractice';
import { AnswerPractice, FixPractice } from './practice/ReviewPractice';
import { PREGRADO_TOUR_STEPS, TOUR_SCREEN_ATTRIBUTE } from './steps';
import { ANCHOR_POLL_MS, ANCHOR_WAIT_MS, isShown } from './stepTarget';
import { Tour, type TourNavigate } from './Tour';
import type { TourTrigger } from './tourMachine';
import { markTourHandled } from './tourState';

const text = tourTexts.chapters;

/** Con la pantalla ya pintada, cuánto más se espera lo que señala el paso antes de ir al centro */
const ANCHOR_GRACE_MS = 1200;

const PRACTICES: Record<PracticeId, ComponentType> = {
  note: NotePractice,
  card: CardPractice,
  doubt: DoubtPractice,
  seen: SeenPractice,
  answer: AnswerPractice,
  fix: FixPractice,
};

type View =
  | { kind: 'list' }
  | { kind: 'chapter'; chapter: ChapterId; step: number }
  | { kind: 'end'; chapter: ChapterId };

const stepCount = (chapter: ChapterId): number =>
  chapter === 'basics' ? PREGRADO_TOUR_STEPS.length : CHAPTER_STEPS[chapter].length;

const stepTexts = (chapter: PracticeChapterId, key: string) =>
  (text.steps[chapter] as Record<string, { title: string; text: string }>)[key] ?? {
    title: '',
    text: '',
  };

/** El foco al título de la pantalla donde quedó el alumno */
const focusScreenTitle = () => {
  window.setTimeout(() => {
    document.querySelector<HTMLElement>(`[${TOUR_SCREEN_ATTRIBUTE}] h1`)?.focus();
  }, 0);
};

export function ChapterTour({
  trigger,
  userId,
  onDone,
  pathname,
  navigate,
}: {
  trigger: TourTrigger;
  userId: string;
  onDone: () => void;
  pathname: string;
  navigate: TourNavigate;
}) {
  const [view, setView] = useState<View>({ kind: 'list' });
  const phone = !useMediaQuery('(min-width: 40rem)');
  const rail = useMediaQuery(DESKTOP_QUERY);

  const leave = useCallback(
    (home = false) => {
      markTourHandled(userId);
      if (home) void navigate(screenPath('home'));
      onDone();
      if (home) focusHomeTitle();
      else focusScreenTitle();
    },
    [userId, navigate, onDone],
  );

  const open = (chapter: ChapterId) => {
    const { at } = readProgress(userId);
    const step = at?.chapter === chapter && at.step < stepCount(chapter) ? at.step : 0;
    setView({ kind: 'chapter', chapter, step });
  };

  const finish = useCallback(
    (chapter: ChapterId) => {
      markChapterSeen(userId, chapter);
      setView({ kind: 'end', chapter });
    },
    [userId],
  );

  const onBasicsStep = useCallback(
    (step: number) => {
      saveResume(userId, 'basics', step);
    },
    [userId],
  );
  const onBasicsEnd = useCallback(
    (outcome: 'completed' | 'skipped') => {
      if (outcome === 'completed') finish('basics');
      else leave(true);
    },
    [finish, leave],
  );

  // ------------------------------------------------------------- El paso de un capítulo con práctica

  const running = view.kind === 'chapter' && view.chapter !== 'basics' ? view : null;
  const chapter = running ? (running.chapter as PracticeChapterId) : null;
  const index = running?.step ?? 0;
  const step = chapter ? CHAPTER_STEPS[chapter][index] : undefined;
  const stepKey = chapter ? `${chapter}:${String(index)}` : '';

  useEffect(() => {
    if (chapter) saveResume(userId, chapter, index);
  }, [userId, chapter, index]);

  // Cada paso con pantalla navega una sola vez
  const path = step ? chapterPath(step) : null;
  const navigatedFor = useRef('');
  useEffect(() => {
    if (stepKey === navigatedFor.current) return;
    navigatedFor.current = stepKey;
    if (path !== null && path !== pathname) void navigate(path);
  }, [stepKey, path, pathname, navigate]);

  // Lo que señala el paso, cuando aparezca. Mientras tanto el globo va al centro, sin soltar el foco
  const [found, setFound] = useState<{ key: string; element: HTMLElement | null } | null>(null);
  const screen = step?.screen;
  const anchor = step?.anchor;
  useEffect(() => {
    if (stepKey === '' || !screen) return;
    const startedAt = Date.now();
    let readyAt: number | null = null;
    let timer = 0;
    const attempt = () => {
      const now = Date.now();
      if (document.querySelector(`[${TOUR_SCREEN_ATTRIBUTE}="${screen}"]`)) readyAt ??= now;
      const element =
        readyAt === null || !anchor
          ? null
          : ([...document.querySelectorAll<HTMLElement>(anchor)].find(isShown) ?? null);
      const gaveUp =
        now - startedAt >= ANCHOR_WAIT_MS || (readyAt !== null && now - readyAt >= ANCHOR_GRACE_MS);
      if (element || gaveUp) {
        element?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        setFound({ key: stepKey, element });
        return;
      }
      timer = window.setTimeout(attempt, ANCHOR_POLL_MS);
    };
    timer = window.setTimeout(attempt, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [stepKey, screen, anchor, rail]);

  // ------------------------------------------------------------- Lo que se pinta

  if (view.kind === 'chapter' && view.chapter === 'basics') {
    return (
      <Tour
        trigger={trigger}
        userId={userId}
        onDone={onDone}
        pathname={pathname}
        navigate={navigate}
        audience="pregrado"
        initialStep={view.step}
        onStep={onBasicsStep}
        onEnd={onBasicsEnd}
      />
    );
  }

  const closeButton = (
    <Button
      variant="ghost"
      onClick={() => {
        leave();
      }}
    >
      {text.leave}
    </Button>
  );

  if (running && chapter && step) {
    const total = stepCount(chapter);
    const words = stepTexts(chapter, step.key);
    const Practice = step.practice ? PRACTICES[step.practice] : null;
    const go = (direction: 1 | -1) => {
      const next = index + direction;
      if (next >= total) finish(chapter);
      else if (next >= 0) setView({ kind: 'chapter', chapter, step: next });
    };
    const following = CHAPTER_IDS[CHAPTER_IDS.indexOf(chapter) + 1];
    return (
      <ChapterDialog
        key={stepKey}
        viewKey={stepKey}
        eyebrow={text.progress(text.names[chapter].name, index + 1, total)}
        title={words.title}
        description={words.text}
        target={found?.key === stepKey ? found.element : null}
        phone={phone}
        onLeave={() => {
          leave();
        }}
        onArrow={go}
      >
        {Practice ? <Practice /> : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {index > 0 ? (
            <Button
              variant="secondary"
              onClick={() => {
                go(-1);
              }}
            >
              {tourTexts.back}
            </Button>
          ) : null}
          <Button
            onClick={() => {
              go(1);
            }}
          >
            {index === total - 1 ? tourTexts.finish : tourTexts.next}
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-2 border-t border-line pt-1">
          <Button
            variant="ghost"
            onClick={() => {
              if (following) open(following);
              else leave();
            }}
          >
            {text.skipChapter}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={text.leave}
            onClick={() => {
              leave();
            }}
          >
            <X aria-hidden />
          </Button>
        </div>
      </ChapterDialog>
    );
  }

  const progress = readProgress(userId);

  if (view.kind === 'end') {
    const names = text.names[view.chapter];
    const next = nextChapter(progress.seen, view.chapter);
    return (
      <ChapterDialog
        key={`end:${view.chapter}`}
        viewKey={`end:${view.chapter}`}
        title={names.done}
        target={null}
        phone={phone}
        onLeave={() => {
          leave();
        }}
      >
        <p className="text-sm font-semibold text-fg-muted">{text.learned}</p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {names.learned.map((line) => (
            <li key={line} className="flex items-start gap-2 text-base">
              <Check aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
              {line}
            </li>
          ))}
        </ul>
        <Button
          onClick={() => {
            if (next) open(next);
            else leave(true);
          }}
        >
          {next ? text.nextChapter(text.names[next].name) : tourTexts.finish}
        </Button>
        <div className="flex flex-wrap justify-between gap-2">
          {next ? closeButton : null}
          <Button
            variant="ghost"
            onClick={() => {
              setView({ kind: 'list' });
            }}
          >
            {text.showChapters}
          </Button>
        </div>
      </ChapterDialog>
    );
  }

  const resume =
    progress.at && progress.at.step < stepCount(progress.at.chapter) ? progress.at : null;
  const first = resume?.chapter ?? nextChapter(progress.seen) ?? CHAPTER_IDS[0];
  const started = resume !== null || progress.seen.length > 0;
  return (
    <ChapterDialog
      key="list"
      viewKey="list"
      title={started ? text.resumeTitle : text.title}
      description={text.intro}
      target={null}
      phone={phone}
      onLeave={() => {
        leave();
      }}
    >
      <ul aria-label={text.listLabel} className="m-0 flex list-none flex-col gap-2 p-0">
        {CHAPTER_IDS.map((id, position) => {
          const seen = progress.seen.includes(id);
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => {
                  open(id);
                }}
                className="press flex min-h-14 w-full items-center gap-3 rounded-md border border-line bg-surface px-3 py-2 text-left hover:border-line-strong hover:bg-muted"
              >
                <span
                  aria-hidden
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-heading"
                >
                  {seen ? <Check className="size-4" /> : position + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{text.names[id].name}</span>{' '}
                  <span className="text-sm text-fg-muted">{text.names[id].hint}</span>
                </span>{' '}
                <span className="shrink-0 text-sm text-fg-muted">
                  {resume?.chapter === id
                    ? text.at(resume.step + 1)
                    : seen
                      ? text.seen
                      : text.stepsCount(stepCount(id))}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Button
        onClick={() => {
          open(first);
        }}
      >
        {resume && resume.step > 0 ? text.resume(resume.step + 1) : text.start}
      </Button>
      <Button
        variant="ghost"
        onClick={() => {
          leave();
        }}
      >
        {started ? text.close : text.skipAll}
      </Button>
    </ChapterDialog>
  );
}
