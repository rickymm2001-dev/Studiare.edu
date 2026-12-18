// Mis cursos (C2), con el rediseño de Ricardo del 16 de diciembre de 2026 (lámina 10 del PPT de vistas). Una tarjeta por
// curso con el anillo de avance, la lista de sus clases, Simular un parcial y Continúa donde te quedaste. A la derecha,
// Tu instructor, a un mensaje. El aviso de vencimiento sale cuando faltan 30 días o menos. Arriba, los pagos en espera
// (OXXO o SPEI) con el enlace para ver cómo pagar. Sin cursos invita a la tienda. Las devoluciones se piden en Mis compras.
// Al final, Vencidos, con lo que ya terminó y el botón para volver a comprarlo. Lo devuelto dice Devuelto y no lo ofrece.
// Esa sección se pide aparte y si falla, o el servidor todavía no tiene my_expired_access, simplemente no sale
import { CalendarClock, Check } from 'lucide-react';
import { useCallback } from 'react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import type { BookingLink } from '@/data/catalog/reviews';
import {
  pendingOrders,
  type MyCourseLessonsResult,
  type MyLesson,
  type MyOrder,
  type MySubject,
  upcomingDue,
} from '@/data/catalog/myCourses';
import { isLessonDone } from '@/engines/lessonCompletion';
import { longDate } from '@/features/billing/planState';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { t } from '@/i18n/es-MX';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import {
  defaultLoadBookingLinks,
  defaultLoadCatalog,
  defaultLoadCourseLessons,
  defaultLoadExpiredAccess,
  defaultLoadOrders,
  type LoadBookingLinks,
  type LoadCatalog,
  type LoadCourseLessons,
  type LoadExpiredAccess,
  type LoadOrders,
} from './loaders';
import { daysLeft, EXPIRY_WARNING_DAYS } from './expiry';
import { MySupportSection } from '@/features/support/MySupportSection';
import { LoadFailed } from './parts';
import { ExamBlockLink } from '@/features/partialExam/ExamBlockLink';
import { MySubscriptionSection, type MySubscriptionSectionProps } from './MySubscriptionSection';
import {
  blockOfLesson,
  continueLessonOf,
  courseProgress,
  endsVary,
  expiredRows,
  type ExpiredRow,
  subjectFirstEnd,
  subjectLessons,
} from './myCoursesView';
import { coursePath, lessonPath, storePath } from './paths';
import { useLoaded } from './useLoaded';
import { useResolvedSubjects } from './useResolvedSubjects';

const text = contentLaneText.myCourses;
const NO_SUBJECTS: readonly MySubject[] = [];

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

/** El anillo de avance del curso (lámina 10). El número va al centro y el lector de pantalla lo lee como una frase */
function ProgressRing({ percent, label }: { percent: number; label: string }) {
  const radius = 44;
  const length = 2 * Math.PI * radius;
  return (
    <div
      role="img"
      aria-label={label}
      className="relative mx-auto size-[9.4375rem] shrink-0 sm:mx-0"
    >
      <svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90">
        <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="9" className="stroke-line" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          strokeWidth="9"
          strokeDasharray={`${String((length * percent) / 100)} ${String(length)}`}
          className="stroke-primary"
        />
      </svg>
      <div
        aria-hidden
        className="absolute inset-0 flex flex-col items-center justify-center text-primary-ink"
      >
        <span className="text-[0.6875rem] leading-tight">{text.ringTop}</span>
        <span className="text-[1.75rem] leading-none font-extrabold tracking-tight">
          {text.ringPercent(percent)}
        </span>
        <span className="text-[0.6875rem] leading-tight">{text.ringBottom}</span>
      </div>
    </div>
  );
}

function LessonRow({ lesson }: { lesson: MyLesson }) {
  // Terminada es vista al umbral o marcada a mano, la misma regla del temario y de Inicio
  const done = isLessonDone(lesson);
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        to={lessonPath(lesson.id)}
        className="flex min-h-9 items-center justify-between gap-2 px-2 py-1 text-xs text-fg hover:bg-panel"
      >
        <span className="min-w-0 truncate">{lesson.title}</span>
        {done ? (
          <Check aria-label={text.lessonDone} className="size-3.5 shrink-0 text-success" />
        ) : null}
      </Link>
    </li>
  );
}

/**
 * La tarjeta de un curso (lámina 10). El título, cuántas clases tiene y hasta cuándo, el anillo de avance, la lista de
 * clases con su propio desplazamiento y abajo Simular un parcial y Continúa donde te quedaste
 */
function CourseCard({
  subject,
  total,
  now,
  booking,
}: {
  subject: MySubject;
  /** Clases publicadas del curso. null si no se pudo leer el catálogo */
  total: number | null;
  now: Date;
  booking: BookingLink | undefined;
}) {
  const lessons = subjectLessons(subject);
  const end = subjectFirstEnd(subject);
  const varies = endsVary(subject);
  const soon = daysLeft(end, now) <= EXPIRY_WARNING_DAYS;
  const next = continueLessonOf(subject);
  const examBlock = next ? blockOfLesson(subject, next.id) : (subject.blocks[0] ?? null);
  const percent = courseProgress(subject, total);
  const known = total !== null && total >= lessons.length;
  const date = longDate(end);
  const access = known
    ? (varies ? text.accessOfFirst : text.accessOf)(lessons.length, total, date)
    : (varies ? text.accessCountFirst : text.accessCount)(lessons.length, date);
  return (
    <Card
      aria-labelledby={`mi-materia-${subject.id}`}
      lift={false}
      className="flex flex-col gap-3 rounded-[0.875rem] px-5 pt-4 pb-5 lg:px-[1.3125rem]"
    >
      <div className="flex flex-col gap-1">
        <h2
          id={`mi-materia-${subject.id}`}
          className="m-0 text-base font-extrabold tracking-tight text-heading"
        >
          {subject.title}
        </h2>
        <p className="m-0 text-xs text-fg-muted">{access}</p>
        {soon ? <Expiry endsAt={end} now={now} first={varies} /> : null}
        {booking ? <BookingButton link={booking} /> : null}
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <ProgressRing percent={percent} label={text.ringLabel(subject.title, percent)} />
        <ul
          aria-label={text.lessonsLabel(subject.title)}
          tabIndex={0}
          className="m-0 max-h-[9.375rem] min-w-0 flex-1 list-none overflow-y-auto rounded-[0.875rem] border border-line px-2 py-1"
        >
          {lessons.map((lesson) => (
            <LessonRow key={lesson.id} lesson={lesson} />
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        {examBlock ? <ExamBlockLink blockId={examBlock.id} /> : null}
        {next ? (
          <Button asChild>
            <Link to={lessonPath(next.id)} aria-label={text.continueFor(subject.title)}>
              {text.continueWhereYouLeft}
            </Link>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

function PendingOrders({ orders, now }: { orders: MyOrder[]; now: Date }) {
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
          // Una transferencia SPEI sigue en espera después de su fecha guardada. Una fecha pasada no se dice
          const due = upcomingDue(order.expiresAt, now);
          return (
            <li key={order.id}>
              <Card lift={false} className="flex flex-col gap-1 p-4">
                <p className="font-semibold text-fg">{title}</p>
                {order.method ? (
                  <p className="text-sm text-fg-muted">
                    {text.pendingMethod(purchase.methods[order.method].label)}
                  </p>
                ) : null}
                {due ? (
                  <p className="text-sm text-fg-muted">{text.pendingUntil(longDate(due))}</p>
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

/** Qué era lo que venció. El curso completo no repite su nombre */
const expiredKindLabel = (row: ExpiredRow): string =>
  row.kind === 'course' ? text.expiredKind.course : text.expiredKind[row.kind](row.courseTitle);

const ENDED_TEXT = {
  expired: text.expiredOn,
  refunded: text.refundedOn,
  revoked: text.revokedOn,
} as const;

function ExpiredItem({ row }: { row: ExpiredRow }) {
  const course = coursePath(row.courseSlug);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line py-3 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="m-0 flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
          <span className="min-w-0">{row.title}</span>
          {row.state === 'refunded' ? <Badge variant="neutral">{text.refundedBadge}</Badge> : null}
          {row.state === 'revoked' ? <Badge variant="neutral">{text.revokedBadge}</Badge> : null}
        </p>
        <p className="m-0 text-xs text-fg-muted">
          {expiredKindLabel(row)}. {ENDED_TEXT[row.state](longDate(row.endedAt))}
        </p>
      </div>
      {row.canRebuy ? (
        <Button asChild variant="secondary">
          <Link to={course} aria-label={text.buyAgainFor(row.title)}>
            {text.buyAgain}
          </Link>
        </Button>
      ) : row.state === 'refunded' && row.listed ? (
        // Lo devuelto no se ofrece como recompra. Solo queda el camino a la página del curso
        <Link
          to={course}
          aria-label={text.seeCourseFor(row.title)}
          className="inline-flex min-h-6 items-center text-xs text-primary-ink underline underline-offset-4"
        >
          {text.seeCourse}
        </Link>
      ) : row.state === 'expired' ? (
        <span className="text-xs text-fg-muted">{text.notOnSale}</span>
      ) : null}
    </li>
  );
}

/**
 * Vencidos. Se pide aparte de los cursos para no detenerlos. Mientras carga, si falla, si el servidor todavía no tiene
 * la función o si no hay nada vencido, no pinta nada
 */
function ExpiredSection({ loadExpiredAccess }: { loadExpiredAccess: LoadExpiredAccess }) {
  const { state } = useLoaded(loadExpiredAccess);
  if (state.status !== 'ready' || !state.value.ok) return null;
  const rows = expiredRows(state.value.expired);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="accesos-vencidos" className="flex flex-col gap-1">
      <h2 id="accesos-vencidos" className="m-0 text-lg font-bold text-fg">
        {text.expiredTitle}
      </h2>
      <p className="m-0 text-sm text-fg-muted">{text.expiredIntro}</p>
      <ul className="m-0 flex list-none flex-col p-0">
        {rows.map((row) => (
          <ExpiredItem key={row.key} row={row} />
        ))}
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

export interface MyCoursesScreenProps extends MySubscriptionSectionProps {
  loadCourseLessons?: LoadCourseLessons;
  loadOrders?: LoadOrders;
  /** El catálogo dice cuántas clases tiene cada curso. Si falla, la tarjeta solo cuenta las que tienes */
  loadCatalog?: LoadCatalog;
  /** Lo vencido y lo quitado, para la sección Vencidos. Si falla, la sección no sale */
  loadExpiredAccess?: LoadExpiredAccess;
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
  loadCatalog = defaultLoadCatalog,
  loadExpiredAccess = defaultLoadExpiredAccess,
  bookingEnabled = isFeatureEnabled('courseBooking'),
  loadBookingLinks = defaultLoadBookingLinks,
  supportEnabled = isFeatureEnabled('courseSupport'),
  now = () => new Date(),
  ...subscription
}: MyCoursesScreenProps) {
  const load = useCallback(async () => {
    const [courses, orders, booking, catalog] = await Promise.all([
      loadCourseLessons(),
      // Los pagos en espera son un extra. Si fallan, los cursos se ven igual
      loadOrders().catch(() => ({ ok: false as const })),
      // Lo mismo las asesorías, y con la bandera apagada ni se piden
      bookingEnabled
        ? loadBookingLinks().catch(() => ({ ok: false as const }))
        : Promise.resolve({ ok: false as const }),
      // Y el catálogo, que solo da el total de clases de cada curso
      loadCatalog().catch(() => ({ ok: false as const })),
    ]);
    return { courses, orders, booking, catalog };
  }, [loadCourseLessons, loadOrders, bookingEnabled, loadBookingLinks, loadCatalog]);
  const { state, retry } = useLoaded(load);
  const current = now();
  // El avance del servidor, completado con lo que guardó este dispositivo
  const serverSubjects =
    state.status === 'ready' && state.value.courses.ok
      ? state.value.courses.courses.subjects
      : NO_SUBJECTS;
  const subjects = useResolvedSubjects(serverSubjects);

  let body;
  let hasCourses = false;
  if (state.status === 'loading') {
    body = <LoadingState label={text.loading} />;
  } else if (state.status === 'error') {
    body = <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />;
  } else if (!state.value.courses.ok) {
    body = failureView(state.value.courses, retry);
  } else {
    hasCourses = subjects.length > 0;
    const pending = state.value.orders.ok ? pendingOrders(state.value.orders.orders, current) : [];
    const bookingBySubject = new Map(
      (state.value.booking.ok ? state.value.booking.links : []).map((link) => [
        link.subjectId,
        link,
      ]),
    );
    const totalBySubject = new Map(
      (state.value.catalog.ok ? state.value.catalog.catalog.subjects : []).map((subject) => [
        subject.id,
        subject.blocks.reduce((sum, block) => sum + block.lessons.length, 0),
      ]),
    );
    body = (
      <>
        {pending.length > 0 ? <PendingOrders orders={pending} now={current} /> : null}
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
          <section aria-label={text.subjectsRegion} className="flex flex-col gap-4">
            {subjects.map((subject) => (
              <CourseCard
                key={subject.id}
                subject={subject}
                total={totalBySubject.get(subject.id) ?? null}
                now={current}
                booking={bookingBySubject.get(subject.id)}
              />
            ))}
          </section>
        )}
        {hasCourses ? (
          <p className="m-0 text-xs text-fg-muted">
            {text.refundsNote}{' '}
            <Link
              to={shellNavText.paths.purchases}
              className="font-semibold text-primary-ink underline underline-offset-4"
            >
              {text.refundsLink}
            </Link>
          </p>
        ) : null}
        <ExpiredSection loadExpiredAccess={loadExpiredAccess} />
      </>
    );
  }

  return (
    // Lámina 10. En computadora dos columnas, los cursos a la izquierda y Tu instructor, a un mensaje a la derecha.
    // En el teléfono una sola, primero los cursos. Sin seguimiento la columna derecha no ocupa lugar
    <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:items-start lg:gap-[0.8125rem]">
      <div className="flex min-w-0 flex-col gap-3 lg:w-[calc(50%-0.40625rem)] lg:shrink-0">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="m-0 text-[1.375rem] leading-tight font-extrabold tracking-tight text-heading">
              {text.title}
            </h1>
            <p className="m-0 text-sm text-fg">{text.description}</p>
          </div>
          {hasCourses ? (
            <Link
              to={storePath}
              className="inline-flex min-h-6 items-center text-xs text-primary-ink"
            >
              <span aria-hidden>+&nbsp;</span>
              <span className="underline underline-offset-4">{text.moreCourses}</span>
            </Link>
          ) : null}
        </div>
        <MySubscriptionSection {...subscription} />
        {body}
      </div>
      {supportEnabled && hasCourses ? (
        <div className="min-w-0 flex-1 empty:hidden">
          <MySupportSection />
        </div>
      ) : null}
    </div>
  );
}
