// Mis cursos (C2), con el rediseño de Ricardo del 16 de diciembre de 2026 (lámina 10 del PPT de vistas). Una tarjeta por
// curso con el anillo de avance, la lista de sus clases, Mis calificaciones, Simular un parcial (solo con una unidad
// completa, que es lo que pide el servidor) y Continúa donde te quedaste. A la derecha, Tu instructor, a un mensaje. El
// aviso de vencimiento sale cuando faltan 30 días o menos, dice que se puede comprar otra vez al vencer y lleva a la
// página de ese curso. No ofrece renovar, porque el servidor no deja comprar un curso con acceso vigente. Arriba, los
// pagos en espera (OXXO o SPEI) con el botón que abre la ficha cuando el servidor guardó su enlace, y el estado del
// pago. Sin cursos invita a la tienda. Las devoluciones se piden en Mis compras.
// Al final, Vencidos, con lo que ya terminó y el botón para volver a comprarlo. Lo devuelto dice Devuelto y no lo ofrece.
// Esa sección se pide aparte y si falla, o el servidor todavía no tiene my_expired_access, simplemente no sale
import { CalendarClock, Check } from 'lucide-react';
import { useCallback } from 'react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { useCloud } from '@/app/cloudState';
import { isFeatureEnabled } from '@/config/featureFlags';
import {
  hasHostedInstructions,
  instructionsOfOrder,
  type PaymentInstructions,
} from '@/data/catalog/paymentInstructions';
import type { BookingLink } from '@/data/catalog/reviews';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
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
import type { Course } from '@/features/catalog/model';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { courseDeletionText } from '@/i18n/lanes/courseDeletion';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { t } from '@/i18n/es-MX';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { EmptyState, LoadingState } from '@/ui/states/states';
import {
  defaultLoadAccess,
  defaultLoadBookingLinks,
  defaultLoadCatalog,
  defaultLoadCourseLessons,
  defaultLoadExpiredAccess,
  defaultLoadOrders,
  defaultLoadPaymentInstructions,
  defaultLoadRemovedCourses,
  type LoadAccess,
  type LoadBookingLinks,
  type LoadCatalog,
  type LoadCourseLessons,
  type LoadExpiredAccess,
  type LoadOrders,
  type LoadPaymentInstructions,
  type LoadRemovedCourses,
} from './loaders';
import { daysLeft, EXPIRY_WARNING_DAYS } from './expiry';
import { MySupportSection } from '@/features/support/MySupportSection';
import { LoadFailed } from './parts';
import { ExamBlockLink } from '@/features/partialExam/ExamBlockLink';
import { PaymentSlipLink } from '@/features/purchase/PaymentSlipLink';
import { quizGradesPath } from '@/features/quiz/paths';
import { MyCoursesTabs } from './MyCoursesTabs';
import { recommendedCourses } from './recommended';
import { RecommendedCourses } from './RecommendedCourses';
import { MySubscriptionSection, type MySubscriptionSectionProps } from './MySubscriptionSection';
import {
  catalogLessonTotals,
  continueLessonOf,
  courseProgress,
  endsVary,
  examUnitOf,
  expiredRows,
  type ExpiredRow,
  progressScope,
  subjectFirstEnd,
  subjectLessons,
} from './myCoursesView';
import { coursePath, lessonPath, storePath } from './paths';
import { useLoaded } from './useLoaded';
import { useResolvedSubjects } from './useResolvedSubjects';

const text = contentLaneText.myCourses;
const NO_SUBJECTS: readonly MySubject[] = [];
const NO_REMOVED: ReadonlySet<string> = new Set();
const NO_SLIPS: readonly PaymentInstructions[] = [];

/**
 * La fecha de vencimiento, con el aviso cuando faltan 30 días o menos. first: hay otros accesos que vencen después.
 * El aviso no ofrece renovar. Dice que se puede comprar otra vez al vencer y lleva a la página de ese curso
 */
function Expiry({
  endsAt,
  now,
  first = false,
  course,
  removed,
}: {
  endsAt: string;
  now: Date;
  first?: boolean;
  course: Pick<MySubject, 'slug' | 'title'>;
  /** Ya no se vende, así que no se ofrece comprarlo otra vez */
  removed: boolean;
}) {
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
      {removed ? null : (
        <>
          <span>{text.buyAgainWhenExpired}</span>
          <Link
            to={coursePath(course.slug)}
            aria-label={text.seeCourseFor(course.title)}
            className="font-semibold underline underline-offset-4"
          >
            {text.seeCourse}
          </Link>
        </>
      )}
    </p>
  ) : (
    <p className="text-sm text-fg-muted">
      {first ? text.expiresFirst(longDate(endsAt)) : text.expires(longDate(endsAt))}
    </p>
  );
}

/**
 * El anillo de avance del curso (lámina 10). El número va al centro y el lector de pantalla lo lee como una frase.
 * bottom dice de qué es el número, del curso entero o de lo que compró
 */
function ProgressRing({
  percent,
  label,
  bottom,
}: {
  percent: number;
  label: string;
  bottom: string;
}) {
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
          className="stroke-indicator"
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
        <span className="text-[0.6875rem] leading-tight">{bottom}</span>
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
 * clases con su propio desplazamiento y abajo Mis calificaciones, Simular un parcial y Continúa donde te quedaste
 */
function CourseCard({
  subject,
  total,
  catalog,
  examEnabled,
  now,
  booking,
  removed,
}: {
  subject: MySubject;
  /** Clases publicadas del curso. null si no se pudo leer el catálogo */
  total: number | null;
  /** El catálogo dice qué clases tiene cada unidad. null si no se pudo leer */
  catalog: StoreCatalog | null;
  examEnabled: boolean;
  now: Date;
  booking: BookingLink | undefined;
  /** El curso se eliminó. Se conserva hasta que venza, con una marca */
  removed: boolean;
}) {
  const lessons = subjectLessons(subject);
  const end = subjectFirstEnd(subject);
  const varies = endsVary(subject);
  const soon = daysLeft(end, now) <= EXPIRY_WARNING_DAYS;
  const next = continueLessonOf(subject);
  // El servidor solo arma el simulador con la unidad completa. Sin ella el botón no sale, para no ofrecer algo que
  // después se rechaza
  const examBlock = examUnitOf(subject, catalog);
  const units = subject.blocks.filter((block) => block.lessons.length > 0);
  // El avance es de las clases que tiene. Con una sola unidad también llega al 100 %, y el anillo dice que es de lo
  // comprado cuando no tiene el curso entero
  const percent = courseProgress(subject);
  const whole = progressScope(subject, total) === 'course';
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
          className="m-0 text-base font-extrabold tracking-tight text-fg"
        >
          {subject.title}
        </h2>
        <p className="m-0 text-xs text-fg-muted">{access}</p>
        {removed ? <Badge className="self-start">{courseDeletionText.student.badge}</Badge> : null}
        {soon ? (
          <Expiry endsAt={end} now={now} first={varies} course={subject} removed={removed} />
        ) : null}
        {booking ? <BookingButton link={booking} /> : null}
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <ProgressRing
          percent={percent}
          label={(whole ? text.ringLabel : text.ringLabelOwned)(subject.title, percent)}
          bottom={whole ? text.ringBottom : text.ringBottomOwned}
        />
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
        {/* Las calificaciones se guardan por unidad. Con una sola, un enlace. Con varias, uno por unidad */}
        {units.map((unit) => (
          <Link
            key={unit.id}
            to={quizGradesPath(unit.id)}
            aria-label={text.gradesFor(units.length === 1 ? subject.title : unit.title)}
            className="inline-flex min-h-6 items-center text-xs text-primary-ink underline underline-offset-4"
          >
            {units.length === 1 ? text.grades : text.gradesOfUnit(unit.title)}
          </Link>
        ))}
        {examBlock ? <ExamBlockLink blockId={examBlock.id} enabled={() => examEnabled} /> : null}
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

function PendingOrders({
  orders,
  slips,
  now,
}: {
  orders: MyOrder[];
  /** Los enlaces a la ficha de cada compra pendiente que el servidor guardó */
  slips: readonly PaymentInstructions[];
  now: Date;
}) {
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
          const slip = instructionsOfOrder(slips, order.id);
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
                {/* Sin enlace guardado, como en una compra con carrito, no se promete mostrar la ficha aquí */}
                {slip ? null : <p className="text-sm text-fg-muted">{text.pendingNoSlip}</p>}
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {slip ? <PaymentSlipLink slip={slip} /> : null}
                  <Button asChild variant="secondary">
                    <Link
                      to={`${t.lanes.commerce.paths.purchaseResult}?orden=${order.id}`}
                      aria-label={text.pendingSeeStatusFor(title)}
                    >
                      {text.pendingSeeStatus}
                    </Link>
                  </Button>
                </div>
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
const noExpiredAccess: LoadExpiredAccess = () => Promise.resolve({ ok: true, expired: [] });

function ExpiredSection({ rows }: { rows: ReturnType<typeof expiredRows> }) {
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
  /** Lo que ya tiene, para no recomendárselo. Si falla, lo dicen sus clases */
  loadAccess?: LoadAccess;
  /** Lo vencido y lo quitado, para la sección Vencidos. Si falla, la sección no sale */
  loadExpiredAccess?: LoadExpiredAccess;
  /** Por omisión manda la bandera courseBooking. Apagada no se pide nada */
  bookingEnabled?: boolean;
  loadBookingLinks?: LoadBookingLinks;
  /** El seguimiento por WhatsApp y Meet. Por omisión manda la bandera courseSupport. Apagada no se pide nada */
  supportEnabled?: boolean;
  /** El enlace a la ficha de cada pago en espera. Solo se pide si hay alguno con OXXO o SPEI */
  loadPaymentInstructions?: LoadPaymentInstructions;
  /** Por omisión manda la bandera partialExam. Apagada no sale Simular un parcial */
  examEnabled?: boolean;
  /** La marca de lo que ya no está a la venta. Por omisión manda la bandera courseDeletion. Apagada no se pide nada */
  removedEnabled?: boolean;
  loadRemovedCourses?: LoadRemovedCourses;
  now?: () => Date;
}

export function MyCoursesScreen({
  loadCourseLessons = defaultLoadCourseLessons,
  loadOrders = defaultLoadOrders,
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  loadExpiredAccess = defaultLoadExpiredAccess,
  bookingEnabled = isFeatureEnabled('courseBooking'),
  loadBookingLinks = defaultLoadBookingLinks,
  supportEnabled = isFeatureEnabled('courseSupport'),
  loadPaymentInstructions = defaultLoadPaymentInstructions,
  examEnabled = isFeatureEnabled('partialExam'),
  removedEnabled = isFeatureEnabled('courseDeletion'),
  loadRemovedCourses = defaultLoadRemovedCourses,
  now = () => new Date(),
  ...subscription
}: MyCoursesScreenProps) {
  const load = useCallback(async () => {
    const [courses, orders, booking, catalog, removed, access] = await Promise.all([
      loadCourseLessons(),
      // Los pagos en espera son un extra. Si fallan, los cursos se ven igual
      loadOrders().catch(() => ({ ok: false as const })),
      // Lo mismo las asesorías, y con la bandera apagada ni se piden
      bookingEnabled
        ? loadBookingLinks().catch(() => ({ ok: false as const }))
        : Promise.resolve({ ok: false as const }),
      // Y el catálogo, que da el total de clases de cada curso y los recomendados
      loadCatalog().catch(() => ({ ok: false as const })),
      // Y los cursos eliminados, que solo ponen una marca
      removedEnabled ? loadRemovedCourses().catch(() => NO_REMOVED) : NO_REMOVED,
      // Y sus accesos, que solo quitan de los recomendados lo que ya tiene
      loadAccess().catch(() => ({ ok: false as const })),
    ]);
    // La ficha solo se pide si hay un pago en espera con OXXO o SPEI. Si falla, el pago se ve igual sin su botón
    const waiting =
      orders.ok &&
      orders.orders.some(
        (order) => order.status === 'pending' && hasHostedInstructions(order.method),
      );
    const slips = waiting
      ? await loadPaymentInstructions().catch(() => ({ ok: false as const }))
      : { ok: false as const };
    return { courses, orders, booking, catalog, slips, removed, access };
  }, [
    loadCourseLessons,
    loadOrders,
    bookingEnabled,
    loadBookingLinks,
    loadCatalog,
    loadAccess,
    loadPaymentInstructions,
    removedEnabled,
    loadRemovedCourses,
  ]);
  const { state, retry } = useLoaded(load);
  // Los vencidos solo se piden cuando la lista respondió. En otro dispositivo o sin sesión el servidor no los da
  const answered = state.status === 'ready' && state.value.courses.ok;
  const { state: ended } = useLoaded(answered ? loadExpiredAccess : noExpiredAccess);
  const endedRows =
    ended.status === 'ready' && ended.value.ok ? expiredRows(ended.value.expired) : [];
  const email = useCloud(({ state: cloud }) =>
    cloud.status === 'linked' ? cloud.identity.email : null,
  );
  const current = now();
  // El avance del servidor, completado con lo que guardó este dispositivo
  const serverSubjects =
    state.status === 'ready' && state.value.courses.ok
      ? state.value.courses.courses.subjects
      : NO_SUBJECTS;
  const subjects = useResolvedSubjects(serverSubjects);

  let body;
  let hasCourses = false;
  let picks: Course[] = [];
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
    const { removed } = state.value;
    const catalog = state.value.catalog.ok ? state.value.catalog.catalog : null;
    const totalBySubject = catalogLessonTotals(catalog);
    if (catalog) {
      picks = recommendedCourses(
        catalog,
        subjects,
        state.value.access.ok ? state.value.access.access : [],
        current,
      );
    }
    const slips = state.value.slips.ok ? state.value.slips.instructions : NO_SLIPS;
    body = (
      <>
        {pending.length > 0 ? <PendingOrders orders={pending} slips={slips} now={current} /> : null}
        {subjects.length === 0 && ended.status === 'loading' ? (
          // Sin esto diría un momento que nunca tuvo cursos a quien sí los tuvo
          <LoadingState label={text.loading} />
        ) : subjects.length === 0 ? (
          <>
            <EmptyState
              title={endedRows.length > 0 ? text.endedTitle : text.emptyTitle}
              description={endedRows.length > 0 ? text.endedBody : text.emptyBody}
              action={
                <Button asChild variant={endedRows.length > 0 ? 'secondary' : 'primary'}>
                  <Link to={storePath}>{text.goToStore}</Link>
                </Button>
              }
            />
            <p className="m-0 text-sm text-fg-muted">
              {text.missingLead}{' '}
              <Link
                to={shellNavText.paths.purchases}
                className="font-semibold text-primary-ink underline underline-offset-4"
              >
                {text.missingPurchases}
              </Link>{' '}
              {text.missingOr}{' '}
              <Link
                to={shellNavText.paths.help}
                className="font-semibold text-primary-ink underline underline-offset-4"
              >
                {text.missingHelp}
              </Link>
              . {email ? text.missingAccount(email) : null}
            </p>
          </>
        ) : (
          <section aria-label={text.subjectsRegion} className="flex flex-col gap-4">
            {subjects.map((subject) => (
              <CourseCard
                key={subject.id}
                subject={subject}
                total={totalBySubject.get(subject.id) ?? null}
                catalog={catalog}
                examEnabled={examEnabled}
                now={current}
                booking={bookingBySubject.get(subject.id)}
                removed={removed.has(subject.id)}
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
        <ExpiredSection rows={endedRows} />
      </>
    );
  }

  return (
    <>
      <ScreenHeader title={text.title} />
      <MyCoursesTabs />
      {/* Lámina 10. En computadora dos columnas, los cursos a la izquierda y Tu instructor, a un mensaje a la derecha. En
          el teléfono una sola, primero los cursos. Sin seguimiento la columna derecha no ocupa lugar */}
      <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:items-start lg:gap-[0.8125rem]">
        <div className="flex min-w-0 flex-col gap-3 lg:w-[calc(50%-0.40625rem)] lg:shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p className="screen-lead m-0">{text.description}</p>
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
      <RecommendedCourses courses={picks} />
    </>
  );
}
