// Lo de hoy, a la izquierda de los mazos. Cuántas tocan, cuánto tiempo piden y un solo botón para empezar. Las otras formas
// de repasar van en su menú. Cuando no hay nada que repasar dice por qué y a dónde ir. En el teléfono el botón de empezar
// queda abajo, a la mano (StartActions dentro de ActionDock)
import { CalendarClock, Ellipsis, Flame, Layers, Repeat, SquarePlus } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { reviewStudyText } from '@/i18n/reviewStudy';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Menu, MenuItem } from '@/ui/components/menu';
import { FeatureGate } from '../../shared/FeatureGate';
import { CARD_KINDS } from '../cardKinds';
import { returningWords, useReturning } from '../returningToday';
import { StackedBar } from '../StackedBar';
import { flatNodes } from './hubModel';
import type { StudyHub } from './useStudyHub';

const text = studyHubText.today;

export function TodayColumn({
  hub,
  userId,
  locked,
  showStart,
  compact = false,
  onAddDeck,
  onOverdue,
  onHard,
  onSuspended,
}: {
  hub: StudyHub;
  userId: string;
  /** Sin curso activo. Los mazos se ven y no se repasa */
  locked: boolean;
  /** El botón de empezar va aquí en computadora. En el teléfono va abajo */
  showStart: boolean;
  /** Con una hoja abierta debajo. Quedan las cifras y el botón, sin el avance del día ni las que se olvidan */
  compact?: boolean;
  onAddDeck: () => void;
  onOverdue: () => void;
  /** Ver las que se olvidan seguido */
  onHard: () => void;
  /** Ver las suspendidas */
  onSuspended: () => void;
}) {
  const { today, owned, cards } = hub;
  if (locked) {
    return (
      <Notice title={text.lockedTitle} body={text.lockedBody}>
        <Button asChild>
          <Link to={t.lanes.content.paths.store}>{text.store}</Link>
        </Button>
      </Notice>
    );
  }
  if (owned.length === 0) {
    return (
      <Notice title={text.emptyTitle} body={text.emptyBody}>
        <Button asChild>
          <Link to={t.lanes.content.paths.myCourses}>{text.emptyCourses}</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link to={screenPath('outlines')}>{text.emptyOutlines}</Link>
        </Button>
        <Button variant="ghost" onClick={onAddDeck}>
          {text.emptyDeck}
        </Button>
      </Notice>
    );
  }
  if (cards.length === 0) {
    return (
      <Notice title={text.suspendedTitle} body={text.suspendedBody}>
        <Button onClick={onSuspended}>{text.suspendedOpen}</Button>
      </Notice>
    );
  }
  // Mañana tampoco va a llegar nada, así que no se le dice que vuelva
  if (hub.held) {
    const { title, body } = studyHubText.states.held[hub.held];
    return (
      <Notice title={title} body={body}>
        <StudyDeckMenu hub={hub} />
        {compact ? null : <Done hub={hub} />}
      </Notice>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {today.total === 0 ? (
        <Clear hub={hub} compact={compact} />
      ) : (
        <TodayCard
          hub={hub}
          userId={userId}
          showStart={showStart}
          compact={compact}
          onOverdue={onOverdue}
        />
      )}
      {hub.leeches.count > 0 && !compact ? (
        <p className="flex flex-wrap items-center gap-x-2 px-1 text-sm text-fg-muted">
          {text.hard(hub.leeches.count, hub.leeches.paused > 0)}
          <Button
            variant="link"
            size="sm"
            className="min-h-touch px-1 pointer-fine:min-h-9"
            onClick={onHard}
          >
            {text.hardOpen}
          </Button>
        </p>
      ) : null}
    </div>
  );
}

/** Con lo de hoy hecho. Si alguna regresa hoy mismo dice cuántas y en cuánto, y deja repasarlas al cumplirse su tiempo */
function Clear({ hub, compact }: { hub: StudyHub; compact: boolean }) {
  const back = useReturning(hub.returning);
  const { title, body } = returningWords(back) ?? { title: text.clearTitle, body: text.clearBody };
  return (
    <Notice title={title} body={body}>
      {back.ready.length > 0 ? (
        <Button
          onClick={() => {
            hub.startWith(back.ready);
          }}
        >
          {reviewStudyText.returning.start(back.ready.length)}
        </Button>
      ) : null}
      <StudyDeckMenu hub={hub} />
      {compact ? null : <Done hub={hub} />}
    </Notice>
  );
}

function TodayCard({
  hub,
  userId,
  showStart,
  compact,
  onOverdue,
}: {
  hub: StudyHub;
  userId: string;
  showStart: boolean;
  compact: boolean;
  onOverdue: () => void;
}) {
  const titleId = useId();
  const { today } = hub;
  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-2xl leading-tight font-bold tracking-tight text-heading">
          {text.title(today.total)}
        </h2>
        <p className="text-sm text-fg-muted">{text.minutes(today.minutes, today.measured)}</p>
      </div>
      <StackedBar
        parts={CARD_KINDS.map(({ key, fill }) => ({ key, fill, value: today.counters[key] }))}
      />
      <dl aria-label={text.figures} className="flex justify-between gap-2">
        {CARD_KINDS.map(({ key, fill }) => (
          <div key={key} className="flex flex-col-reverse justify-end">
            <dt className="flex items-center gap-1.5 text-sm whitespace-nowrap text-fg-muted">
              <span aria-hidden className={cn('size-2 shrink-0 rounded-full', fill)} />
              {text.kinds[key]}
            </dt>
            <dd className="text-2xl font-bold tabular-nums">
              {today.counters[key].toLocaleString('es-MX')}
            </dd>
          </div>
        ))}
      </dl>
      {showStart ? <StartActions hub={hub} userId={userId} onOverdue={onOverdue} /> : null}
      {compact ? null : <Done hub={hub} />}
    </Card>
  );
}

/** Repasar todo lo de hoy y, a un lado, las otras formas de empezar */
export function StartActions({
  hub,
  userId,
  onOverdue,
}: {
  hub: StudyHub;
  userId: string;
  onOverdue: () => void;
}) {
  const { counters, total } = hub.today;
  const reviews = counters.learning + counters.review;
  return (
    <div className="flex items-center gap-2">
      <Button
        className="min-w-0 flex-1"
        onClick={() => {
          hub.start('today');
        }}
      >
        {text.start(total)}
      </Button>
      <Menu
        trigger={
          <Button variant="tint" size="icon" className="shrink-0" aria-label={text.other}>
            <Ellipsis aria-hidden />
          </Button>
        }
      >
        <MenuItem
          disabled={reviews === 0}
          onSelect={() => {
            hub.start('due');
          }}
        >
          <Repeat aria-hidden />
          {text.onlyReviews(reviews)}
        </MenuItem>
        <MenuItem
          disabled={counters.new === 0}
          onSelect={() => {
            hub.start('new');
          }}
        >
          <SquarePlus aria-hidden />
          {text.onlyNew(counters.new)}
        </MenuItem>
        {hub.hasScheduled ? (
          <FeatureGate userId={userId} feature="overdueTools" locked={null}>
            <MenuItem onSelect={onOverdue}>
              <CalendarClock aria-hidden />
              {text.overdue}
            </MenuItem>
          </FeatureGate>
        ) : null}
      </Menu>
    </div>
  );
}

/** Con todo al día, estudiar un mazo entero. No gasta las tarjetas de otro día */
function StudyDeckMenu({ hub }: { hub: StudyHub }) {
  const choices = flatNodes(hub.tree).filter(
    (node) => node.deck !== null && node.units.length > 0 && node.active > 0,
  );
  return (
    <Menu align="start" trigger={<Button variant="secondary">{text.studyDeck}</Button>}>
      {choices.map((node) => (
        <MenuItem
          key={node.id}
          onSelect={() => {
            hub.start('topic', node.units);
          }}
        >
          <Layers aria-hidden />
          <span className="min-w-0 break-words">{node.name}</span>
        </MenuItem>
      ))}
    </Menu>
  );
}

/** Lo hecho hoy contra los límites diarios y los días seguidos de estudio */
function Done({ hub }: { hub: StudyHub }) {
  const { plan, studyDays } = hub.today;
  if (plan.cards === null && studyDays === 0) return null;
  return (
    <div className="flex w-full flex-col gap-1 border-t border-line pt-3 text-sm text-fg-muted">
      {plan.cards ? (
        <p>
          {text.done(plan.cards.done, plan.fresh?.done ?? null)}{' '}
          {text.limit(plan.cards.target, plan.fresh?.target ?? null)}
        </p>
      ) : null}
      {studyDays > 0 ? (
        <p className="flex items-center gap-1.5 font-semibold text-streak-ink">
          <Flame aria-hidden className="size-4 shrink-0" />
          {text.streak(studyDays)}
        </p>
      ) : null}
    </div>
  );
}

function Notice({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <Card aria-labelledby={titleId} className="flex flex-col items-start gap-3">
      <h2 id={titleId} className="text-2xl leading-tight font-bold tracking-tight text-heading">
        {title}
      </h2>
      <p className="text-fg-muted">{body}</p>
      <div className="mt-1 flex w-full flex-wrap gap-2">{children}</div>
    </Card>
  );
}
