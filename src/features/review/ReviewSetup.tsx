// Antes de empezar a repasar (D-072, D-078). Primero el resumen de lo que toca, con un solo botón para empezar, y
// debajo el avance del día. Elegir otra forma de repasar u otros mazos va aparte, porque se cambia poco. En el teléfono
// los mazos quedan plegados con un resumen y al abrirlos cada mazo dice todos sus temas, sin un segundo pliegue
// (comentario 8). La última selección se recuerda en este dispositivo. Los límites de cada día aquí solo se leen y se
// cambian en Ajustes del repaso, el único lugar de cada ajuste (B3 del plan).
import { Check, Repeat } from 'lucide-react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import type { DailyCounters } from '@/engines/counters';
import { useMemo, useState, type ReactNode } from 'react';
import type { Card as CardEntity } from '@/data/schemas/decks';
import type { TopicOutline } from '@/engines/deckTopics';
import { MIN_NEW_SAMPLES_TO_MEASURE, type TimeEstimate } from '@/engines/dailyLoad';
import { t } from '@/i18n/es-MX';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { Card, CardTitle } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { CheckboxField } from '@/ui/components/field';
import { DeckTopics } from '../decks/DeckTopics';
import { BranchTopicPicker } from '../shared/BranchTopicPicker';
import { ALL_TOPICS } from '../shared/topics';
import { loadSelection, saveSelection, type ReviewMode, type ReviewSelection } from './selection';
import { HowItWorks } from './HowItWorks';
import { ReviewHero } from './ReviewHero';
import type { ReturningCard } from './returningToday';

const MODES: readonly ReviewMode[] = ['today', 'due', 'new', 'topic'];

/** Las ramas y subespecialidades son del ENARM. En pregrado se elige solo por mazo */
const pregrado = isPregradoBuild();

/** Sin la lista de temas a la vista, una selección guardada con menos temas escondería tarjetas sin decirlo */
function initialSelection(deckIds: readonly string[]): ReviewSelection {
  const saved = loadSelection(deckIds, ALL_TOPICS);
  return pregrado ? { ...saved, topics: new Set(ALL_TOPICS), includeUntagged: true } : saved;
}

export function ReviewSetup({
  addDeck,
  plan,
  overdue,
  cards,
  deckNames,
  deckTopics,
  topicOfCard,
  countFor,
  countersFor,
  returning,
  leechCount,
  times,
  limits,
  onOpenSettings,
  onStart,
}: {
  /** Atajo para agregar un mazo, junto al título */
  addDeck?: ReactNode;
  /** El avance del día. Va debajo del resumen de hoy */
  plan?: ReactNode;
  /** Atrasadas y fechas de repaso. Van al final, después de elegir qué repasar */
  overdue?: ReactNode;
  cards: CardEntity[];
  deckNames: Map<string, string>;
  /** Ramas y temas de cada mazo, por el mismo ID que deckNames */
  deckTopics: ReadonlyMap<string, TopicOutline>;
  /** Subespecialidad de cada tarjeta. null si su nota no la trae */
  topicOfCard: Map<string, string | null>;
  /** Cuántas tarjetas tocarían hoy con esta selección */
  countFor: (selection: ReviewSelection) => number;
  /** Cuántas de esas son nuevas, por aprender o por repasar */
  countersFor: (selection: ReviewSelection) => DailyCounters;
  /** Las que regresan hoy mismo con esta selección, y cómo repasarlas cuando se cumpla su tiempo. Solo en pregrado */
  returning?:
    | {
        cardsFor: (selection: ReviewSelection) => readonly ReturningCard[];
        onStart: (selection: ReviewSelection, cardIds: readonly string[]) => void;
      }
    | undefined;
  /** Tarjetas que se olvidan una y otra vez, para avisar y llevar a Buscar tarjetas */
  leechCount: number;
  /** Segundos por tarjeta, del ritmo del alumno o de referencia, para decir cuánto toma */
  times: TimeEstimate;
  /** Límites diarios del alumno. Aquí solo se leen */
  limits: { newCardsPerDay: number; reviewsPerDay: number; unlimitedNewCards: boolean };
  /** Abre Ajustes del repaso, donde se cambian los límites */
  onOpenSettings: () => void;
  onStart: (selection: ReviewSelection) => void;
}) {
  const deckIds = useMemo(() => [...new Set(cards.map((card) => card.deckId))], [cards]);
  const [selection, setSelection] = useState<ReviewSelection>(() => initialSelection(deckIds));
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const card of cards) {
      const topic = topicOfCard.get(card.id);
      if (topic && selection.decks.has(card.deckId)) map.set(topic, (map.get(topic) ?? 0) + 1);
    }
    return map;
  }, [cards, topicOfCard, selection.decks]);
  const total = countFor(selection);
  const counters = countersFor(selection);
  const text = t.reviewSetup;
  const panelText = t.settingsPage.reviewSettings;
  const desktop = useMediaQuery(DESKTOP_QUERY);

  // Mazos, ramas y temas. En computadora van siempre a la vista en su propia columna, porque ahí sobra
  // el ancho, y en el teléfono quedan plegados con un resumen (V4-B1)
  const filtersBody = (
    <>
      <fieldset>
        <legend className={pregrado ? 'sr-only' : 'eyebrow mb-1 text-fg-muted'}>
          {text.decks}
        </legend>
        <ul className="flex flex-col divide-y divide-line">
          {deckIds.map((deckId) => (
            <li key={deckId} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
              <CheckboxField
                label={deckNames.get(deckId) ?? deckId}
                checked={selection.decks.has(deckId)}
                onChange={(event) => {
                  const decks = new Set(selection.decks);
                  if (event.target.checked) decks.add(deckId);
                  else decks.delete(deckId);
                  setSelection({ ...selection, decks });
                }}
              />
              <DeckTopics
                deckName={deckNames.get(deckId) ?? deckId}
                outline={deckTopics.get(deckId)}
                collapsible={false}
                className="pl-8"
              />
            </li>
          ))}
        </ul>
      </fieldset>
      {/* Repasar sí muestra Inglés médico, porque ahí vive el mazo de vocabulario (B13, 2.8) */}
      {pregrado ? null : (
        <>
          <BranchTopicPicker
            selected={selection.topics}
            counts={counts}
            countLabel={text.cards}
            showCount={false}
            scope="all"
            onChange={(topics) => {
              setSelection({ ...selection, topics });
            }}
          />
          <CheckboxField
            label={text.untagged}
            hint={text.untaggedHint}
            checked={selection.includeUntagged}
            onChange={(event) => {
              setSelection({ ...selection, includeUntagged: event.target.checked });
            }}
          />
        </>
      )}
    </>
  );
  const filtersSummary = text.filtersSummary(
    selection.decks.size,
    selection.topics.size,
    ALL_TOPICS.length,
  );

  // En la columna de la derecha en computadora y al final en el teléfono, donde quedan plegados
  const decksTitle = <span id="mazos-y-temas">{text.filters}</span>;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-5">
        <ReviewHero
          mode={selection.mode}
          total={total}
          counters={counters}
          times={{
            ...times,
            // Es su ritmo solo si también está medido el de las nuevas, cuando hoy hay nuevas
            measured:
              times.measured &&
              (counters.new === 0 || (times.newSamples ?? 0) >= MIN_NEW_SAMPLES_TO_MEASURE),
          }}
          hasDecks={selection.decks.size > 0}
          returning={returning?.cardsFor(selection)}
          onReturning={
            returning
              ? (cardIds) => {
                  returning.onStart(selection, cardIds);
                }
              : undefined
          }
          onStart={() => {
            saveSelection(selection, deckIds);
            onStart(selection);
          }}
          onMode={(mode) => {
            setSelection({ ...selection, mode });
          }}
        />
        {plan}
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <Card aria-labelledby="que-repasar" lift={false} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle id="que-repasar">{text.title}</CardTitle>
            {addDeck}
          </div>
          <fieldset className="min-w-0">
            <legend className="sr-only">{text.mode}</legend>
            {/* Renglones con líneas finas y no cuatro cajas. El elegido va en pastel */}
            <div className="flex flex-col divide-y divide-line">
              {MODES.map((mode) => {
                const active = selection.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    aria-labelledby={`modo-${mode}`}
                    aria-describedby={`modo-${mode}-que`}
                    onClick={() => {
                      setSelection({ ...selection, mode });
                    }}
                    className={cn(
                      'flex min-h-14 items-center gap-3 px-3 py-2 text-left transition-colors',
                      active ? 'bg-primary-soft' : 'hover:bg-muted',
                    )}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span id={`modo-${mode}`} className="text-base font-semibold">
                        {text.modes[mode]}
                      </span>
                      <span id={`modo-${mode}-que`} className="text-sm text-fg-muted">
                        {reviewStudyText.modes[mode]}
                      </span>
                    </span>
                    <Check
                      aria-hidden
                      className={cn('size-5 shrink-0 text-primary-ink', !active && 'invisible')}
                    />
                  </button>
                );
              })}
            </div>
          </fieldset>
          {selection.mode === 'topic' ? (
            <p className="text-sm leading-relaxed text-fg-muted">{text.topicHint}</p>
          ) : null}
          {desktop ? (
            <section aria-labelledby="mazos-y-temas" className="border-t border-line pt-4">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold">{decksTitle}</h3>
                <span className="text-sm text-fg-muted">{filtersSummary}</span>
              </div>
              {/* La lista de temas puede ser larga. Se desplaza dentro para no estirar la pantalla. Lleva foco para
                  poder moverla con el teclado */}
              <div
                tabIndex={0}
                className="flex max-h-80 flex-col gap-3 overflow-y-auto text-base rounded-sm pr-2"
              >
                {filtersBody}
              </div>
            </section>
          ) : null}
          <p className="border-t border-line pt-3 text-sm text-fg-muted">
            {limits.unlimitedNewCards
              ? panelText.limitsUnlimited(limits.reviewsPerDay)
              : panelText.limits(limits.newCardsPerDay, limits.reviewsPerDay)}
            {/* En pregrado Ajustes del repaso ya está arriba, junto al título */}
            {pregrado ? null : (
              <>
                {' '}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="font-semibold text-primary-ink underline underline-offset-2"
                >
                  {panelText.change}
                </button>
              </>
            )}
          </p>
        </Card>
        {desktop ? null : (
          <Disclosure
            className="text-base"
            title={text.filters}
            summary={filtersSummary}
            defaultOpen={selection.decks.size === 0}
          >
            {filtersBody}
          </Disclosure>
        )}
        {leechCount > 0 ? (
          <div className="flex items-start gap-3 rounded-lg border border-line bg-surface p-4">
            <Repeat aria-hidden className="mt-0.5 size-5 shrink-0 text-accent-ink" />
            <div className="flex flex-col gap-1 text-sm">
              <p className="font-semibold">{reviewStudyText.hard.title(leechCount)}</p>
              <p className="text-fg-muted">{reviewStudyText.hard.body}</p>
              <Link
                to={`${screenPath('explore')}?estado=sanguijuelas`}
                className="font-semibold text-primary-ink underline underline-offset-2"
              >
                {reviewStudyText.hard.link}
              </Link>
            </div>
          </div>
        ) : null}
        {overdue}
        <Disclosure title={reviewStudyText.how.title} summary={reviewStudyText.how.summary}>
          <HowItWorks />
        </Disclosure>
      </div>
    </div>
  );
}
