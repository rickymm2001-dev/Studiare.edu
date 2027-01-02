// Mis cursos. Arriba, un resumen por curso con su avance, la clase en que va y Continuar (CourseSummaryCard). Debajo, la
// tabla con todas las clases y el cuestionario de cada una (LessonsTable). A un lado, el instructor, la sesión semanal
// en vivo y el grupo de estudio. Antes que nada van los pagos en espera (OXXO o SPEI), con el botón que abre la ficha
// cuando el servidor guardó su enlace, y el estado del pago. Sin cursos invita a la tienda. Las devoluciones se piden en
// Mis compras.
// Los cuestionarios se piden aparte, una vez por unidad, y si fallan la tabla sale sin esa columna, lo dice y deja reintentar.
// Al final, Vencidos, con lo que ya terminó y el botón para volver a comprarlo. Lo devuelto dice Devuelto y no lo ofrece.
// Esa sección se pide aparte y si falla, o el servidor todavía no tiene my_expired_access, simplemente no sale
import { Ellipsis, ReceiptText, Store } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { useCloud } from '@/app/cloudState';
import { usePreferences } from '@/app/preferences';
import { isFeatureEnabled } from '@/config/featureFlags';
import {
  hasHostedInstructions,
  instructionsOfOrder,
  type PaymentInstructions,
} from '@/data/catalog/paymentInstructions';
import {
  pendingOrders,
  type MyCourseLessonsResult,
  type MyOrder,
  type MySubject,
  upcomingDue,
} from '@/data/catalog/myCourses';
import { longDate } from '@/features/billing/planState';
import type { Course } from '@/features/catalog/model';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { myCoursesText } from '@/i18n/lanes/myCourses';
import { panelsNav } from '@/i18n/lanes/panelsNav';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Menu, MenuItem } from '@/ui/components/menu';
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
  defaultLoadUnitGrades,
  type LoadAccess,
  type LoadBookingLinks,
  type LoadCatalog,
  type LoadCourseLessons,
  type LoadExpiredAccess,
  type LoadOrders,
  type LoadPaymentInstructions,
  type LoadRemovedCourses,
  type LoadUnitGrades,
} from './loaders';
import { CourseSummaryCard } from './CourseSummaryCard';
import { LessonsTable } from './LessonsTable';
import { MySupportSection } from '@/features/support/MySupportSection';
import { LoadFailed } from './parts';
import { PaymentSlipLink } from '@/features/purchase/PaymentSlipLink';
import { MyCoursesTabs } from './MyCoursesTabs';
import { recommendedCourses } from './recommended';
import { RecommendedCourses } from './RecommendedCourses';
import { MySubscriptionSection, type MySubscriptionSectionProps } from './MySubscriptionSection';
import {
  catalogLessonTotals,
  expiredRows,
  type ExpiredRow,
  unitIdsOf,
  type UnitQuizzes,
} from './myCoursesView';
import { coursePath, storePath } from './paths';
import { useLoaded } from './useLoaded';
import { useResolvedSubjects } from './useResolvedSubjects';

const text = contentLaneText.myCourses;
const NO_SUBJECTS: readonly MySubject[] = [];
const NO_REMOVED: ReadonlySet<string> = new Set();
const NO_SLIPS: readonly PaymentInstructions[] = [];
/** Al entrar o crear la cuenta se regresa a esta pantalla */
const BACK_HERE = { from: contentLaneText.paths.myCourses };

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

/**
 * Si había una sesión y terminó. Lo sabe la app cuando otro equipo la cerró, o porque este equipo la tenía guardada al
 * abrir la pantalla y el servidor ya no la acepta. Quien nunca entró no cumple ninguna
 */
function useSessionEnded(): boolean {
  const closedByOther = useCloud(
    ({ state }) => state.status === 'signed-out' && state.reason === 'other_device',
  );
  const stored = usePreferences((prefs) => prefs.sessionUserId !== null);
  const [storedOnOpen] = useState(stored);
  return closedByOther || stored || storedOnOpen;
}

function failureView(
  result: Extract<MyCourseLessonsResult, { ok: false }>,
  retry: () => void,
  sessionEnded: boolean,
) {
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
        description={sessionEnded ? text.unauthorizedBody : text.signedOutBody}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link to={accessLaneText.paths.signIn} state={BACK_HERE}>
                {text.signIn}
              </Link>
            </Button>
            {sessionEnded ? null : (
              <Button asChild variant="secondary">
                <Link to={accessLaneText.paths.signUp} state={BACK_HERE}>
                  {text.signUp}
                </Link>
              </Button>
            )}
          </div>
        }
      />
    );
  }
  return <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />;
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
  /** Los cuestionarios de una unidad. Se llama una vez por unidad y si falla la tabla lo dice sin detenerse */
  loadUnitGrades?: LoadUnitGrades;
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
  loadUnitGrades = defaultLoadUnitGrades,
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
  const sessionEnded = useSessionEnded();
  // Los vencidos solo se piden cuando la lista respondió. En otro dispositivo o sin sesión el servidor no los da
  const answered = state.status === 'ready' && state.value.courses.ok;
  const { state: ended } = useLoaded(answered ? loadExpiredAccess : noExpiredAccess);
  const endedRows =
    ended.status === 'ready' && ended.value.ok ? expiredRows(ended.value.expired) : [];
  const email = useCloud(({ state: cloud }) =>
    cloud.status === 'linked' ? cloud.identity.email : null,
  );
  // Quien da cursos casi nunca compró uno. Lo suyo está en su panel, así que eso va primero y la tienda después
  const teaches = usePreferences((prefs) => prefs.role === 'instructor');
  const current = now();
  // El avance del servidor, completado con lo que guardó este dispositivo
  const serverSubjects =
    state.status === 'ready' && state.value.courses.ok
      ? state.value.courses.courses.subjects
      : NO_SUBJECTS;
  const subjects = useResolvedSubjects(serverSubjects);

  // Una llamada por unidad, todas a la vez. La llave es texto para no volver a pedir si la lista no cambió
  const unitKey = unitIdsOf(serverSubjects).join(' ');
  const loadQuizzes = useCallback(async (): Promise<UnitQuizzes> => {
    const ids = unitKey === '' ? [] : unitKey.split(' ');
    return new Map(
      await Promise.all(
        ids.map(async (id) => {
          const result = await loadUnitGrades(id).catch(() => ({ ok: false as const }));
          return [id, result.ok ? result.grades.quizzes : null] as const;
        }),
      ),
    );
  }, [unitKey, loadUnitGrades]);
  const { state: quizState, retry: retryQuizzes } = useLoaded(loadQuizzes);
  const quizzes = quizState.status === 'ready' ? quizState.value : null;

  let body;
  let hasCourses = false;
  let picks: Course[] = [];
  if (state.status === 'loading') {
    body = <LoadingState label={text.loading} />;
  } else if (state.status === 'error') {
    body = <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />;
  } else if (!state.value.courses.ok) {
    body = failureView(state.value.courses, retry, sessionEnded);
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
              title={
                endedRows.length > 0
                  ? text.endedTitle
                  : teaches
                    ? myCoursesText.teacher.title
                    : text.emptyTitle
              }
              description={
                endedRows.length > 0
                  ? text.endedBody
                  : teaches
                    ? myCoursesText.teacher.body
                    : text.emptyBody
              }
              action={
                <span className="flex flex-wrap justify-center gap-2">
                  {teaches ? (
                    <Button asChild>
                      <Link to={panelsNav.paths.instructor}>{myCoursesText.teacher.toPanel}</Link>
                    </Button>
                  ) : null}
                  <Button
                    asChild
                    variant={teaches || endedRows.length > 0 ? 'secondary' : 'primary'}
                  >
                    <Link to={storePath}>{text.goToStore}</Link>
                  </Button>
                </span>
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
          // Desde la computadora chica, los resúmenes a todo lo ancho y debajo la tabla con el instructor a un lado. En
          // la grande el instructor sube junto a los resúmenes. Esa columna guarda su lugar mientras carga, y lo suelta si
          // ningún curso tiene seguimiento
          <div className="group/cursos grid min-w-0 grid-cols-1 items-start gap-4 xl:has-data-my-support:grid-cols-[minmax(0,1fr)_19.5rem] min-[90rem]:has-data-my-support:grid-cols-[minmax(0,1fr)_21.5rem] min-[90rem]:has-data-my-support:grid-rows-[auto_1fr]">
            <section
              aria-label={text.subjectsRegion}
              className={cn(
                'col-span-full grid min-w-0 grid-cols-1 gap-4 min-[90rem]:group-has-data-my-support/cursos:col-span-1',
                subjects.length > 1 && 'lg:grid-cols-2',
              )}
            >
              {subjects.map((subject, index) => (
                <CourseSummaryCard
                  key={subject.id}
                  subject={subject}
                  total={totalBySubject.get(subject.id) ?? null}
                  catalog={catalog}
                  examEnabled={examEnabled}
                  now={current}
                  booking={bookingBySubject.get(subject.id)}
                  removed={removed.has(subject.id)}
                  primary={index === 0}
                  solo={subjects.length === 1}
                />
              ))}
            </section>
            <LessonsTable subjects={subjects} quizzes={quizzes} onRetryQuizzes={retryQuizzes} />
            {supportEnabled ? (
              <div className="min-w-0 empty:hidden min-[90rem]:group-has-data-my-support/cursos:col-start-2 min-[90rem]:group-has-data-my-support/cursos:row-span-2 min-[90rem]:group-has-data-my-support/cursos:row-start-1">
                <MySupportSection />
              </div>
            ) : null}
          </div>
        )}
        <ExpiredSection rows={endedRows} />
      </>
    );
  }

  return (
    <>
      <ScreenHeader title={text.title} />
      <div className="flex items-center justify-between gap-3">
        <MyCoursesTabs />
        {hasCourses ? (
          <Menu
            trigger={
              <Button
                type="button"
                variant="light"
                size="icon"
                className="shrink-0"
                aria-label={myCoursesText.moreOptions}
              >
                <Ellipsis aria-hidden />
              </Button>
            }
          >
            <MenuItem asChild>
              <Link to={storePath}>
                <Store aria-hidden />
                {text.moreCourses}
              </Link>
            </MenuItem>
            <MenuItem asChild>
              <Link to={shellNavText.paths.purchases}>
                <ReceiptText aria-hidden />
                {text.refundsLink}
              </Link>
            </MenuItem>
          </Menu>
        ) : null}
      </div>
      <MySubscriptionSection {...subscription} />
      {body}
      <RecommendedCourses courses={picks} />
    </>
  );
}
