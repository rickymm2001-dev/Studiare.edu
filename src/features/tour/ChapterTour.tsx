// El recorrido de pregrado por capítulos. La lista de capítulos, cada capítulo paso a paso y su cierre. El alumno queda
// como visto solo al salir, porque mientras tenga la marca
// del registro TourLauncher conserva montado el recorrido, y si recarga a la mitad lo encuentra donde se quedó
import { Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { useInviteWithoutCredits } from '@/app/layout/useInviteWithoutCredits';
import { navForRole } from '@/app/navigation';
import { usePreferences } from '@/app/preferences';
import { screenPath } from '@/app/screens';
import { track } from '@/data/analytics/catalog';
import { tourTexts } from '@/i18n/tour';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { ChapterDialog } from './ChapterDialog';
import {
  CHAPTER_IDS,
  KEYBOARD_QUERY,
  chapterPath,
  chapterSteps,
  markChapterSeen,
  nextChapter,
  readProgress,
  resumeIndex,
  saveResume,
  tourContext,
  type ChapterId,
  type ChapterStep,
  type PracticeId,
} from './chapters';
import { focusHomeTitle } from './focusHomeTitle';
import { CardPractice, DoubtPractice, NotePractice, SeenPractice } from './practice/LessonPractice';
import { ColorPractice, DatePractice, InstructorPractice } from './practice/CalendarPractice';
import { AnswerPractice, FixPractice } from './practice/ReviewPractice';
import {
  IndentPractice,
  MarksPractice,
  MinutePractice,
  ShortcutsPractice,
} from './practice/ToolsPractice';
import { TOUR_SCREEN_ATTRIBUTE, type TourStepKey } from './steps';
import { ANCHOR_POLL_MS, ANCHOR_WAIT_MS, isShown } from './stepTarget';
import type { TourNavigate } from './Tour';
import { useTourDates } from './tourDates';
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
  indent: IndentPractice,
  marks: MarksPractice,
  minute: MinutePractice,
  shortcuts: ShortcutsPractice,
  answer: AnswerPractice,
  fix: FixPractice,
  date: DatePractice,
  color: ColorPractice,
  instructor: InstructorPractice,
};

type View =
  | { kind: 'list' }
  // Con los pasos que había al abrirlo, para que no cambien a la mitad
  | { kind: 'chapter'; chapter: ChapterId; step: number; steps: readonly ChapterStep[] }
  | { kind: 'end'; chapter: ChapterId };

interface StepWords {
  title: string;
  text: string;
  /** Cuando en el teléfono se hace de otra forma */
  phoneText?: string;
}

const stepTexts = (chapter: ChapterId, key: string): StepWords =>
  (text.steps[chapter] as Record<string, StepWords>)[key] ?? { title: '', text: '' };

/** El paso que se ve, con lo que señala */
interface Frame {
  chapter: ChapterId;
  index: number;
  element: HTMLElement | null;
  step: ChapterStep;
  total: number;
}

/**
 * Deja a la vista lo que señala el paso. En angosto el globo va abajo, así que lo sube hasta quedar bajo la barra de
 * arriba. En computadora basta con lo mínimo
 */
function bringIntoView(element: HTMLElement, compact: boolean): void {
  if (!compact) {
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return;
  }
  const margin = element.style.scrollMarginTop;
  element.style.scrollMarginTop = '5rem';
  element.scrollIntoView({ block: 'start', inline: 'nearest' });
  element.style.scrollMarginTop = margin;
}

/** El título de la pantalla. Las que no están en el recorrido, como Ayuda, no llevan su marca */
const screenTitle = () =>
  document.querySelector<HTMLElement>(`[${TOUR_SCREEN_ATTRIBUTE}] h1, #contenido h1`);

/** El foco vuelve al botón que abrió el recorrido si sigue en pantalla. Si no, al título de donde quedó el alumno */
const focusBack = (opener: HTMLElement | null) => {
  window.setTimeout(() => {
    const back = opener?.isConnected && isShown(opener) ? opener : null;
    (back ?? screenTitle())?.focus();
  }, 0);
};

/**
 * De regreso en la pantalla donde se pidió, que se vuelve a pintar. Espera hasta 3 segundos a que aparezca y lleva el
 * foco a su botón Ver el recorrido, si lo tiene, o a su título
 */
const focusOrigin = (left: HTMLElement | null) => {
  let tries = 0;
  const attempt = () => {
    const title = screenTitle();
    tries += 1;
    if ((title === null || title === left) && tries < 60) {
      window.setTimeout(attempt, ANCHOR_POLL_MS);
      return;
    }
    const button = [...document.querySelectorAll<HTMLElement>('[data-tour-request]')].find(isShown);
    (button ?? title)?.focus();
  };
  window.setTimeout(attempt, 0);
};

/** Lo que señala el paso, cuando aparezca. Mientras tanto el globo va al centro, sin soltar el foco */
function useStepTarget(stepKey: string, step: ChapterStep | undefined, compact: boolean) {
  const { screen, anchor, fallback } = step ?? {};
  const [found, setFound] = useState<{ key: string; element: HTMLElement | null } | null>(null);
  useEffect(() => {
    if (stepKey === '' || !screen) return;
    const startedAt = Date.now();
    let readyAt: number | null = null;
    let timer = 0;
    const attempt = () => {
      const now = Date.now();
      if (document.querySelector(`[${TOUR_SCREEN_ATTRIBUTE}="${screen}"]`)) readyAt ??= now;
      const shown = (selector: string | undefined) =>
        selector
          ? ([...document.querySelectorAll<HTMLElement>(selector)].find(isShown) ?? null)
          : null;
      // Ayuda no lleva la marca de pantalla, así que se busca de una vez
      let element = readyAt !== null || screen === 'help' ? shown(anchor) : null;
      const gaveUp =
        now - startedAt >= ANCHOR_WAIT_MS || (readyAt !== null && now - readyAt >= ANCHOR_GRACE_MS);
      if (element || gaveUp) {
        if (!element && readyAt !== null) element = shown(fallback);
        if (element) bringIntoView(element, compact);
        setFound({ key: stepKey, element });
        return;
      }
      timer = window.setTimeout(attempt, ANCHOR_POLL_MS);
    };
    timer = window.setTimeout(attempt, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [stepKey, screen, anchor, fallback, compact]);
  return found;
}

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
  // Lo que está encendido decide qué pasos tiene cada capítulo. Los créditos se prometen solo a quien los promete el menú
  const nav = navForRole(usePreferences((state) => state.role));
  const withoutCredits = useInviteWithoutCredits(nav);
  const context = tourContext(useTourDates(userId), {
    credits: nav.groups.length === 0 && !withoutCredits,
    keyboard: useMediaQuery(KEYBOARD_QUERY),
  });
  const stepsOf = (chapter: ChapterId): readonly ChapterStep[] =>
    view.kind === 'chapter' && view.chapter === chapter
      ? view.steps
      : chapterSteps(chapter, context);
  const stepCount = (chapter: ChapterId): number => stepsOf(chapter).length;
  // Ver el recorrido, que todavía tiene el foco al montarse esto. Quien lo recibe al registrarse no pulsó nada
  const [opener] = useState(() =>
    trigger === 'settings' && document.activeElement instanceof HTMLButtonElement
      ? document.activeElement
      : null,
  );
  // Quien lo pidió regresa a donde estaba, con su búsqueda si la tenía. Quien lo recibe al registrarse termina en Inicio
  const [origin] = useState(() =>
    trigger === 'settings'
      ? {
          pathname,
          search: window.location.pathname === pathname ? window.location.search : '',
        }
      : null,
  );

  // Abrir la lista es empezar. La marca evita medirlo dos veces en desarrollo
  const startMeasured = useRef(false);
  useEffect(() => {
    if (startMeasured.current) return;
    startMeasured.current = true;
    track('tour_started', { trigger });
  }, [trigger]);

  const leave = useCallback(
    (home = false) => {
      markTourHandled(userId);
      if (origin) {
        const moved = origin.pathname !== pathname;
        // El título de la pantalla que se deja. Cuando cambie, la otra ya se pintó
        const left = screenTitle();
        if (moved) void navigate(`${origin.pathname}${origin.search}`);
        onDone();
        if (moved) focusOrigin(left);
        else focusBack(opener);
        return;
      }
      if (home) void navigate(screenPath('home'));
      onDone();
      if (home) focusHomeTitle();
      else focusBack(opener);
    },
    [userId, navigate, onDone, opener, origin, pathname],
  );

  const open = (chapter: ChapterId) => {
    const { at } = readProgress(userId);
    const steps = chapterSteps(chapter, context);
    const step = at?.chapter === chapter ? (resumeIndex(at, steps) ?? 0) : 0;
    setView({ kind: 'chapter', chapter, step, steps });
  };

  const finish = useCallback(
    (chapter: ChapterId) => {
      markChapterSeen(userId, chapter);
      setView({ kind: 'end', chapter });
    },
    [userId],
  );

  // ------------------------------------------------------------- El paso de un capítulo

  const running = view.kind === 'chapter' ? view : null;
  const chapter = running?.chapter ?? null;
  const list = chapter ? stepsOf(chapter) : [];
  const index = running?.step ?? 0;
  const step = list[index];
  const stepName = step?.key;
  const stepKey = step ? `${chapter ?? ''}:${step.key}` : '';

  useEffect(() => {
    if (chapter) saveResume(userId, chapter, index, stepName);
  }, [userId, chapter, index, stepName]);

  // Cada paso con pantalla navega una sola vez
  const path = step ? chapterPath(step) : null;
  const navigatedFor = useRef('');
  useEffect(() => {
    if (stepKey === navigatedFor.current) return;
    navigatedFor.current = stepKey;
    if (path !== null && path !== pathname) void navigate(path);
  }, [stepKey, path, pathname, navigate]);

  const screen = step?.screen;
  const found = useStepTarget(stepKey, step, !rail);

  // Mientras busca lo que señala el paso nuevo se queda el anterior, como en el recorrido sobre el menú
  const element = screen && found?.key === stepKey ? found.element : null;
  const ready = step !== undefined && (!screen || found?.key === stepKey);
  const [kept, setKept] = useState<Frame | null>(null);
  if (ready && chapter) {
    if (kept?.chapter !== chapter || kept.index !== index || kept.element !== element) {
      setKept({ chapter, index, element, step, total: list.length });
    }
  } else if (!chapter && kept) {
    setKept(null);
  }

  // ------------------------------------------------------------- Lo que se pinta

  // Los pasos que antes eran el recorrido sobre el menú se siguen midiendo, una vez cada uno
  const measured = useRef(new Set<TourStepKey>());
  const measure = ready ? step.measure : undefined;
  useEffect(() => {
    if (measure === undefined || measured.current.has(measure)) return;
    measured.current.add(measure);
    track('tour_step_viewed', { step: measure });
  }, [measure]);

  const dialog = { phone, compact: !rail };

  if (chapter && step) {
    const current: Frame = { chapter, index, element, step, total: list.length };
    const frame = ready ? current : (kept ?? current);
    const shownStep = frame.step;
    const key = `${frame.chapter}:${shownStep.key}`;
    const { total } = frame;
    const words = stepTexts(frame.chapter, shownStep.key);
    const Practice = shownStep.practice ? PRACTICES[shownStep.practice] : null;
    // Mientras llega el paso nuevo los botones del anterior no hacen nada, para no brincarse uno. Lo dicen con
    // aria-disabled, que no les quita el foco, y solo se ven apagados si la espera se nota
    const busy = !ready || undefined;
    const waitingLook = 'transition-opacity aria-disabled:opacity-50 aria-disabled:delay-300';
    const go = (direction: 1 | -1) => {
      if (!ready || !running) return;
      const next = index + direction;
      if (next >= list.length) {
        if (chapter === 'basics') track('tour_completed', { step: 'study' });
        finish(chapter);
      } else if (next >= 0) setView({ ...running, step: next });
    };
    const following = CHAPTER_IDS[CHAPTER_IDS.indexOf(chapter) + 1];
    return (
      <ChapterDialog
        {...dialog}
        viewKey={key}
        eyebrow={text.progress(text.names[frame.chapter].name, frame.index + 1, total)}
        title={words.title}
        description={(phone ? words.phoneText : undefined) ?? words.text}
        target={frame.element}
        waiting={!ready && !kept}
        step={{ number: frame.index + 1, total }}
        onLeave={() => {
          // El primer capítulo es el que recibe quien se registra, así que salir de él se mide y lo deja en Inicio
          if (chapter === 'basics') track('tour_skipped', { step: step.measure ?? 'study' });
          leave(chapter === 'basics');
        }}
        onArrow={go}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              className="px-2 text-sm max-[22rem]:px-1"
              onClick={() => {
                if (following) open(following);
                else leave();
              }}
            >
              {text.skipChapter}
            </Button>
            <div className="ml-auto flex gap-2">
              {frame.index > 0 ? (
                <Button
                  variant="secondary"
                  className={cn('px-4 max-[22rem]:px-3', waitingLook)}
                  aria-disabled={busy}
                  onClick={() => {
                    go(-1);
                  }}
                >
                  {tourTexts.back}
                </Button>
              ) : null}
              <Button
                className={cn('px-4 max-[22rem]:px-3', waitingLook)}
                aria-disabled={busy}
                onClick={() => {
                  go(1);
                }}
              >
                {frame.index === total - 1 ? tourTexts.finish : tourTexts.next}
              </Button>
            </div>
          </div>
        }
      >
        {Practice ? <Practice key={key} /> : null}
      </ChapterDialog>
    );
  }

  const progress = readProgress(userId);

  if (view.kind === 'end') {
    const names = text.names[view.chapter];
    const next = nextChapter(progress.seen, view.chapter);
    return (
      <ChapterDialog
        {...dialog}
        viewKey={`end:${view.chapter}`}
        title={names.done}
        target={null}
        onLeave={() => {
          leave();
        }}
        footer={
          <>
            {/* Dos renglones si el nombre del capítulo no cabe, como en el teléfono */}
            <Button
              className="h-auto min-h-touch py-2 text-center whitespace-normal"
              onClick={() => {
                if (next) open(next);
                else leave(true);
              }}
            >
              {next ? text.nextChapter(text.names[next].name) : tourTexts.finish}
            </Button>
            <div className="flex flex-wrap justify-between gap-2">
              {next ? (
                <Button
                  variant="ghost"
                  className="max-[22rem]:px-2"
                  onClick={() => {
                    leave();
                  }}
                >
                  {text.leave}
                </Button>
              ) : null}
              <Button
                variant="ghost"
                className="max-[22rem]:px-2"
                onClick={() => {
                  setView({ kind: 'list' });
                }}
              >
                {text.showChapters}
              </Button>
            </div>
          </>
        }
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
      </ChapterDialog>
    );
  }

  const { at } = progress;
  const resumeStep = at ? resumeIndex(at, stepsOf(at.chapter)) : null;
  const resume = at && resumeStep !== null ? { chapter: at.chapter, step: resumeStep } : null;
  const first = resume?.chapter ?? nextChapter(progress.seen) ?? CHAPTER_IDS[0];
  const started = resume !== null || progress.seen.length > 0;
  const halfway = resume !== null && resume.step > 0;
  const allSeen = CHAPTER_IDS.every((id) => progress.seen.includes(id));
  const finished = allSeen && resume === null;
  // Salir sin haber empezado nada es saltar el recorrido
  const leaveList = () => {
    if (!started) track('tour_skipped', { step: 'welcome' });
    leave();
  };
  return (
    <ChapterDialog
      {...dialog}
      viewKey="list"
      title={halfway ? text.resumeTitle : text.title}
      largeTitle
      description={text.intro}
      target={null}
      onLeave={leaveList}
      footer={
        <>
          {/* Con todo visto y nada a medias no hay por dónde empezar. Cada capítulo se abre desde la lista */}
          {finished ? null : (
            <Button
              onClick={() => {
                open(first);
              }}
            >
              {halfway ? text.resume(resume.step + 1) : text.start}
            </Button>
          )}
          <Button variant="ghost" onClick={leaveList}>
            {/* Quien lo abrió desde Ayuda o Cuenta solo lo cierra. Saltarlo es de quien lo recibe al registrarse */}
            {started || trigger === 'settings' ? text.close : text.skipAll}
          </Button>
        </>
      }
    >
      <ul aria-label={text.listLabel} className="m-0 flex list-none flex-col gap-2 p-0">
        {CHAPTER_IDS.map((id, position) => {
          const seen = progress.seen.includes(id);
          const next = id === first && !finished;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => {
                  open(id);
                }}
                className={cn(
                  'press flex min-h-14 w-full items-center gap-3 rounded-md border px-3 py-2 text-left',
                  next
                    ? 'border-indicator bg-primary-soft hover:bg-primary-soft-hover'
                    : 'border-line bg-surface hover:border-line-strong hover:bg-muted',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold text-heading',
                    next ? 'bg-surface' : 'bg-primary-soft',
                  )}
                >
                  {seen ? <Check className="size-4" /> : position + 1}
                </span>
                {/* El estado va a la derecha también en el teléfono, así la lista cabe sin desplazarse tanto */}
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{text.names[id].name}</span>{' '}
                    <span className="text-sm text-fg-muted">{text.names[id].hint}</span>
                  </span>{' '}
                  <span className="shrink-0 text-sm text-fg-muted">
                    {resume?.chapter === id
                      ? phone
                        ? text.halfway
                        : text.at(resume.step + 1)
                      : seen
                        ? text.seen
                        : text.stepsCount(stepCount(id))}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </ChapterDialog>
  );
}
