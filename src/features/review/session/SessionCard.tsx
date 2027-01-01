// La tarjeta de la sesión de pregrado. Una sola hoja blanca con otra que asoma detrás mientras queden más. Arriba dice si es
// nueva, de qué mazo y qué se puede hacer con ella, y al centro la pregunta. Al voltearla la pregunta se achica y la
// respuesta toma su lugar. Tocar la tarjeta también la voltea, además del botón de abajo
import { BookOpen, Ellipsis, Pause, Pencil, TriangleAlert } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { isAiNote, type Note } from '@/data/schemas/decks';
import type { CounterKind } from '@/engines/counters';
import { formatLessonClock, lessonPath } from '@/engines/lessonMoments';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Kbd } from '@/ui/components/key-hint';
import { Menu, MenuItem } from '@/ui/components/menu';
import { PlayMark } from '@/ui/components/play-mark';
import { CardHtml } from '../../shared/CardHtml';
import { cardFaces, isQuestionNote, type CardFaces } from '../study';

const text = reviewStudyText.session;

const KIND_TEXT: Record<CounterKind, string> = {
  new: t.review.newCard,
  learning: text.learning,
  review: t.review.reviewCard,
};

export function SessionCard({
  note,
  ordinal,
  kind,
  deckName,
  behind,
  revealed,
  forgets,
  overdueDays,
  outlineId,
  questionRef,
  answerRef,
  onReveal,
  onEdit,
  onSuspend,
  editor,
}: {
  note: Note;
  ordinal: number;
  kind: CounterKind;
  deckName: string;
  /** Cuántas quedan detrás */
  behind: number;
  revealed: boolean;
  /** Se olvida seguido */
  forgets: boolean;
  overdueDays: number;
  /** El apunte de donde sale, o con el que se hizo */
  outlineId: string | null;
  questionRef: RefObject<HTMLDivElement | null>;
  answerRef: RefObject<HTMLDivElement | null>;
  /** Sin él ya no se puede voltear tocándola */
  onReveal?: (() => void) | undefined;
  /** Solo las del propio alumno se editan */
  onEdit?: (() => void) | undefined;
  onSuspend: () => void;
  /** El editor, en el lugar de la pregunta y la respuesta */
  editor?: ReactNode;
}) {
  const faces = cardFaces(note, ordinal);
  const lessonAt = note.lessonAt ?? null;
  // En el teléfono solo cabe el mazo en un renglón. El camino completo va en el nombre de la tarjeta
  const ownDeck = deckName.split(' › ').at(-1) ?? deckName;
  return (
    <div className="relative isolate flex flex-1 flex-col pb-2.5">
      {behind > 0 ? (
        <span
          aria-hidden
          className="absolute inset-x-4.5 bottom-0 -z-10 h-15 rounded-xl border border-line bg-muted"
        />
      ) : null}
      {/* Tocarla es un atajo del botón Mostrar respuesta, que es el que usa el teclado y el lector de pantalla */}
      <article
        aria-label={t.review.deck(deckName)}
        onClick={
          onReveal
            ? (event) => {
                const target = event.target instanceof Element ? event.target : null;
                if (target?.closest('button, a, [role="menu"]')) return;
                if (window.getSelection()?.toString()) return;
                onReveal();
              }
            : undefined
        }
        className={cn(
          'flex min-h-72 min-w-0 flex-1 flex-col rounded-xl border border-line bg-surface px-5 py-3 sm:px-8 sm:py-5',
          revealed ? 'animate-card-turn' : 'animate-card-next',
          onReveal && 'cursor-pointer hover:border-line-strong',
        )}
      >
        {/* Los botones salen un poco al margen, así la pregunta queda al centro de la tarjeta */}
        <header className="-mr-3 flex min-h-touch items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
            <Badge
              variant={kind === 'review' ? 'neutral' : 'info'}
              className={cn(
                kind === 'new' && 'border-transparent bg-primary-soft text-primary-ink',
              )}
            >
              {KIND_TEXT[kind]}
            </Badge>
            {isQuestionNote(note) ? <Badge variant="warning">{t.review.errorCard}</Badge> : null}
            {isAiNote(note) ? <Badge variant="warning">{t.aiCards.draftLabel}</Badge> : null}
            <span className="flex min-w-0 items-center gap-2 text-base font-semibold text-fg-muted max-sm:flex-1">
              <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-indicator" />
              {ownDeck === deckName ? (
                <span className="min-w-0 max-sm:truncate sm:[overflow-wrap:anywhere]">
                  {deckName}
                </span>
              ) : (
                <>
                  <span className="min-w-0 truncate sm:hidden">{ownDeck}</span>
                  <span className="min-w-0 [overflow-wrap:anywhere] max-sm:hidden">{deckName}</span>
                </>
              )}
            </span>
            {overdueDays > 0 ? (
              <span className="text-sm text-fg-muted">{t.review.overdueSince(overdueDays)}</span>
            ) : null}
          </div>
          {editor ? null : (
            <div className="flex shrink-0 items-center">
              {onEdit ? (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t.review.actions.edit}
                  title={t.review.actions.edit}
                  aria-keyshortcuts="E"
                  className="min-h-touch min-w-touch px-2.5 text-fg-muted hover:text-fg [&_svg]:size-4"
                  onClick={onEdit}
                >
                  <Pencil aria-hidden />
                  <span className="max-sm:hidden">{text.edit}</span>
                </Button>
              ) : null}
              <Menu
                // Al cerrar el menú el foco vuelve a la tarjeta y no a los tres puntos, donde las teclas de calificar no
                // sirven. Con la letra grande la pregunta podía haber quedado debajo del botón de abajo, así que se trae a la
                // vista. Si ya se ve completa, nada se mueve
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  const face = (revealed ? answerRef : questionRef).current;
                  face?.focus({ preventScroll: true });
                  // jsdom no lo trae
                  if (typeof face?.scrollIntoView === 'function') {
                    face.scrollIntoView({ block: 'nearest' });
                  }
                }}
                trigger={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={text.more}
                    title={text.more}
                    className="text-fg-muted hover:text-fg"
                  >
                    <Ellipsis aria-hidden />
                  </Button>
                }
              >
                <MenuItem onSelect={onSuspend}>
                  <Pause aria-hidden />
                  <span className="flex-1">{text.suspend}</span>
                  <span aria-hidden className="max-sm:hidden">
                    <Kbd>S</Kbd>
                  </span>
                </MenuItem>
                {outlineId ? (
                  <MenuItem asChild>
                    <Link to={`${screenPath('outlines')}?apunte=${encodeURIComponent(outlineId)}`}>
                      <BookOpen aria-hidden />
                      {text.outline}
                    </Link>
                  </MenuItem>
                ) : null}
                {/* La tarjeta que nació en una clase lleva de vuelta a su minuto. La clase revisa el acceso por su cuenta */}
                {lessonAt ? (
                  <MenuItem asChild>
                    <Link to={lessonPath(lessonAt.lessonId, lessonAt)}>
                      <PlayMark />
                      {t.lanes.lessonStudy.review.seeInLesson(formatLessonClock(lessonAt.seconds))}
                    </Link>
                  </MenuItem>
                ) : null}
              </Menu>
            </div>
          )}
        </header>
        {editor ?? (
          <Faces
            faces={faces}
            note={note}
            revealed={revealed}
            forgets={forgets}
            canEdit={onEdit !== undefined}
            questionRef={questionRef}
            answerRef={answerRef}
          />
        )}
      </article>
    </div>
  );
}

function Faces({
  faces,
  note,
  revealed,
  forgets,
  canEdit,
  questionRef,
  answerRef,
}: {
  faces: CardFaces;
  note: Note;
  revealed: boolean;
  forgets: boolean;
  canEdit: boolean;
  questionRef: RefObject<HTMLDivElement | null>;
  answerRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4.5 py-4 text-center [overflow-wrap:anywhere]">
      <div
        ref={questionRef}
        tabIndex={-1}
        role="group"
        aria-label={text.question}
        // Con poca altura los márgenes de siempre no dejarían lugar para lo que se quiere traer a la vista
        className="flex max-w-full scroll-mt-24 scroll-mb-8 flex-col items-center outline-none short:scroll-mt-2"
      >
        <CardHtml
          html={faces.front}
          className={cn(
            '[&_li]:text-left',
            revealed
              ? 'max-w-[52ch] text-xl leading-normal font-medium text-fg-muted'
              : 'max-w-[24ch] text-[1.5rem] leading-tight font-bold tracking-tight text-heading sm:text-[1.875rem] sm:leading-tight',
          )}
        />
      </div>
      {revealed ? (
        <>
          <span aria-hidden className="h-0.5 w-12 shrink-0 rounded-full bg-line-strong" />
          <div
            ref={answerRef}
            tabIndex={-1}
            role="group"
            aria-label={t.review.answer}
            className="flex max-w-full scroll-mt-24 scroll-mb-40 flex-col items-center gap-4 outline-none short:scroll-mt-2 short:scroll-mb-8"
          >
            <CardHtml
              html={faces.back}
              className="max-w-[34ch] text-[1.375rem] leading-snug font-semibold tracking-tight sm:text-[1.625rem] sm:leading-snug [&_li]:text-left"
            />
            {note.sourceQuote ? (
              <p className="max-w-prose text-sm leading-relaxed text-fg-muted italic">
                {isQuestionNote(note) ? t.review.sourceBank : t.review.sourceLabel} “
                {note.sourceQuote}”{note.sourceTitle ? ` (${note.sourceTitle})` : ''}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
      {forgets ? (
        <p className="flex items-start justify-center gap-2 text-base font-semibold text-warning">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            <span>{t.review.leech.badge}</span>
            {canEdit && revealed ? `. ${text.forgetsEdit}` : null}
          </span>
        </p>
      ) : null}
    </div>
  );
}
