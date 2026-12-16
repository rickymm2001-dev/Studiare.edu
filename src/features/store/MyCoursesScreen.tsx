// Mis cursos (C2). Las clases que el alumno tiene, agrupadas por materia y bloque, con lo que lleva visto y la
// fecha en que vence su acceso, con aviso visible cuando faltan 30 días o menos. Arriba, los pagos en espera
// (OXXO o SPEI) con el enlace para ver cómo pagar. Sin cursos invita a la tienda
import { CalendarClock, ChevronRight } from 'lucide-react';
import { useCallback } from 'react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { BookingLink } from '@/data/catalog/reviews';
import {
  pendingOrders,
  type MyCourseLessonsResult,
  type MyLesson,
  type MyOrder,
} from '@/data/catalog/myCourses';
import { longDate } from '@/features/billing/planState';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { t } from '@/i18n/es-MX';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { ProgressBar } from '@/ui/components/progress-bar';
import { EmptyState, LoadingState } from '@/ui/states/states';
import {
  defaultLoadBookingLinks,
  defaultLoadCourseLessons,
  defaultLoadOrders,
  type LoadBookingLinks,
  type LoadCourseLessons,
  type LoadOrders,
} from './loaders';
import { daysLeft, EXPIRY_WARNING_DAYS } from './expiry';
import { CourseRefundsSection, type CourseRefundsSectionProps } from './CourseRefundsSection';
import { MySupportSection } from '@/features/support/MySupportSection';
import { LoadFailed } from './parts';
import { ExamBlockLink } from '@/features/partialExam/ExamBlockLink';
import { MySubscriptionSection, type MySubscriptionSectionProps } from './MySubscriptionSection';
import { blockFirstEnd, endsVary, firstUnfinishedLesson, subjectFirstEnd } from './myCoursesView';
import { lessonPath, storePath } from './paths';
import { useLoaded } from './useLoaded';

const text = contentLaneText.myCourses;

/** La fecha de vencimiento, con el aviso cuando faltan 30 días o menos. first: hay otros accesos que vencen después */
function Expiry({ endsAt, now, first = false }: { endsAt: string; now: Date; first?: boolean }) {
  const days = daysLeft(endsAt, now);
  const soon = days <= EXPIRY_WARNING_DAYS;
  return soon ? (
    <p
      role="note"
      className="flex flex-wrap items-center gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-fg"
    >
      <CalendarClock aria-hidden className="size-4 shrink-0 text-warning" />
      <Badge variant="warning">{text.soonBadge}</Badge>
      <span>{text.expiresSoon(Math.max(days, 0), longDate(endsAt))}</span>
      <Link to={storePath} className="font-semibold underline underline-offset-4">
        {text.seeInStore}
      </Link>
    </p>
  ) : (
    <p className="text-sm text-fg-muted">
      {first ? text.expiresFirst(longDate(endsAt)) : text.expires(longDate(endsAt))}
    </p>
  );
}

function LessonRow({ lesson }: { lesson: MyLesson }) {
  const percent = lesson.watchedPercent === null ? null : Math.round(lesson.watchedPercent);
  return (
    <li className="relative flex flex-col gap-1.5 rounded-md border border-line p-3 transition-colors hover:bg-panel">
      <div className="flex items-center gap-2">
        {/* El enlace cubre toda la fila (after:inset-0), así se toca en cualquier parte */}
        <Link
          to={lessonPath(lesson.id)}
          className="inline-flex min-h-11 min-w-0 flex-1 items-center text-sm font-medium text-fg after:absolute after:inset-0 after:content-['']"
        >
          {lesson.title}
        </Link>
        {percent !== null ? (
          <span className="shrink-0 text-sm text-fg-muted">{text.watched(percent)}</span>
        ) : null}
        <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
      </div>
      {percent !== null ? (
        <ProgressBar value={percent} max={100} label={text.watchedLabel(lesson.title, percent)} />
      ) : null}
    </li>
  );
}

function PendingOrders({ orders }: { orders: MyOrder[] }) {
  const purchase = t.lanes.commerce.purchase;
  return (
    <section aria-labelledby="pagos-en-espera" className="flex flex-col gap-3">
      <div>
        <h2 id="pagos-en-espera" className="text-lg font-bold text-fg">
          {text.pendingTitle}
        </h2>
        <p className="text-sm text-fg-muted">{text.pendingIntro}</p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {orders.map((order) => {
          const title = order.title ?? text.pendingUnknown;
          return (
            <li key={order.id}>
              <Card lift={false} className="flex flex-col gap-1 p-4">
                <p className="font-semibold text-fg">{title}</p>
                {order.method ? (
                  <p className="text-sm text-fg-muted">
                    {text.pendingMethod(purchase.methods[order.method].label)}
                  </p>
                ) : null}
                {order.expiresAt ? (
                  <p className="text-sm text-fg-muted">
                    {text.pendingUntil(longDate(order.expiresAt))}
                  </p>
                ) : null}
                <Button asChild variant="secondary" className="mt-1 self-start">
                  <Link
                    to={`${t.lanes.commerce.paths.purchaseResult}?orden=${order.id}`}
                    aria-label={text.pendingSeeHowFor(title)}
                  >
                    {text.pendingSeeHow}
                  </Link>
                </Button>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function failureView(result: Extract<MyCourseLessonsResult, { ok: false }>, retry: () => void) {
  if (result.reason === 'device') {
    return (
      <EmptyState
        title={text.deviceTitle}
        description={text.deviceBody}
        action={
          <Button asChild>
            <Link to={accessLaneText.paths.devices}>{text.devicesLink}</Link>
          </Button>
        }
      />
    );
  }
  if (result.reason === 'unauthorized') {
    return (
      <EmptyState
        title={text.unauthorizedTitle}
        description={text.unauthorizedBody}
        action={
          <Button asChild>
            <Link to={accessLaneText.paths.signIn}>{text.signIn}</Link>
          </Button>
        }
      />
    );
  }
  return <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />;
}

/** Agendar asesoría (G3). Abre la página de citas del instructor en otra pestaña. La base solo da la dirección con acceso vigente */
function BookingButton({ link }: { link: BookingLink }) {
  return (
    <Button asChild variant="secondary" className="self-start">
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={contentLaneText.booking.buttonFor(link.instructorName)}
      >
        {contentLaneText.booking.button}
      </a>
    </Button>
  );
}

export interface MyCoursesScreenProps
  extends CourseRefundsSectionProps, MySubscriptionSectionProps {
  loadCourseLessons?: LoadCourseLessons;
  loadOrders?: LoadOrders;
  /** Por omisión manda la bandera courseBooking. Apagada no se pide nada */
  bookingEnabled?: boolean;
  loadBookingLinks?: LoadBookingLinks;
  /** El seguimiento por WhatsApp y Meet. Por omisión manda la bandera courseSupport. Apagada no se pide nada */
  supportEnabled?: boolean;
  now?: () => Date;
}

export function MyCoursesScreen({
  loadCourseLessons = defaultLoadCourseLessons,
  loadOrders = defaultLoadOrders,
  bookingEnabled = isFeatureEnabled('courseBooking'),
  loadBookingLinks = defaultLoadBookingLinks,
  supportEnabled = isFeatureEnabled('courseSupport'),
  loadRefunds,
  requestRefund,
  now = () => new Date(),
  ...subscription
}: MyCoursesScreenProps) {
  const load = useCallback(async () => {
    const [courses, orders, booking] = await Promise.all([
      loadCourseLessons(),
      // Los pagos en espera son un extra. Si fallan, los cursos se ven igual
      loadOrders().catch(() => ({ ok: false as const })),
      // Lo mismo las asesorías, y con la bandera apagada ni se piden
      bookingEnabled
        ? loadBookingLinks().catch(() => ({ ok: false as const }))
        : Promise.resolve({ ok: false as const }),
    ]);
    return { courses, orders, booking };
  }, [loadCourseLessons, loadOrders, bookingEnabled, loadBookingLinks]);
  const { state, retry } = useLoaded(load);
  const current = now();

  let body;
  if (state.status === 'loading') {
    body = <LoadingState label={text.loading} />;
  } else if (state.status === 'error') {
    body = <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />;
  } else if (!state.value.courses.ok) {
    body = failureView(state.value.courses, retry);
  } else {
    const subjects = state.value.courses.courses.subjects;
    const pending = state.value.orders.ok ? pendingOrders(state.value.orders.orders, current) : [];
    const continueLesson = firstUnfinishedLesson(subjects);
    const bookingBySubject = new Map(
      (state.value.booking.ok ? state.value.booking.links : []).map((link) => [
        link.subjectId,
        link,
      ]),
    );
    body = (
      <>
        {continueLesson ? (
          <Button asChild className="self-start">
            <Link to={lessonPath(continueLesson.id)}>{text.continueWhereYouLeft}</Link>
          </Button>
        ) : null}
        {pending.length > 0 ? <PendingOrders orders={pending} /> : null}
        {supportEnabled ? <MySupportSection /> : null}
        {subjects.length === 0 ? (
          <EmptyState
            title={text.emptyTitle}
            description={text.emptyBody}
            action={
              <Button asChild>
                <Link to={storePath}>{text.goToStore}</Link>
              </Button>
            }
          />
        ) : (
          <section aria-label={text.subjectsRegion} className="flex flex-col gap-5">
            {subjects.map((subject) => {
              const end = subjectFirstEnd(subject);
              const varies = endsVary(subject);
              const booking = bookingBySubject.get(subject.id);
              return (
                <Card
                  key={subject.id}
                  aria-labelledby={`mi-materia-${subject.id}`}
                  lift={false}
                  className="flex flex-col gap-4"
                >
                  <div className="flex flex-col gap-2">
                    <CardTitle id={`mi-materia-${subject.id}`}>{subject.title}</CardTitle>
                    <Expiry endsAt={end} now={current} first={varies} />
                    {booking ? <BookingButton link={booking} /> : null}
                  </div>
                  {subject.blocks.map((block) => {
                    const blockEndsAt = blockFirstEnd(block);
                    return (
                      <section
                        key={block.id}
                        aria-labelledby={`mi-bloque-${block.id}`}
                        className="flex flex-col gap-2"
                      >
                        <h3 id={`mi-bloque-${block.id}`} className="text-base font-bold text-fg">
                          {block.title}
                        </h3>
                        <ExamBlockLink blockId={block.id} />
                        {Date.parse(blockEndsAt) !== Date.parse(end) ? (
                          <Expiry endsAt={blockEndsAt} now={current} />
                        ) : null}
                        <ul className="m-0 flex list-none flex-col gap-2 p-0">
                          {block.lessons.map((lesson) => (
                            <LessonRow key={lesson.id} lesson={lesson} />
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                </Card>
              );
            })}
          </section>
        )}
        <CourseRefundsSection loadRefunds={loadRefunds} requestRefund={requestRefund} />
      </>
    );
  }

  return (
    <>
      <ScreenHeader title={text.title} description={text.description} />
      <MySubscriptionSection {...subscription} />
      {body}
    </>
  );
}
