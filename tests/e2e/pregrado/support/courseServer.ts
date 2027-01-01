// El servidor de cursos simulado de las pruebas de pregrado. Se pone encima del Supabase simulado (fakeSupabase.ts,
// que atiende sesión, roles y dispositivos) y contesta con context.route lo que es de cursos: tablas de la vitrina,
// funciones RPC de alumno y de administración, funciones de borde (pago, reproductor, archivo) y el objeto firmado
// de un archivo. Registra cada llamada para que las pruebas comprueben lo que la app le pidió al servidor.
//
// Las reglas de verdad viven aquí, como en producción viven en la base: el servidor decide el precio, quién tiene
// acceso y cuál es la respuesta correcta. El navegador solo recibe lo que esas funciones le dan. Nada de esto entra
// al build de la app. Todos los datos son inventados
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Request, Route } from '@playwright/test';
import type { FakeSupabaseServer } from '../../support/fakeSupabase';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import {
  buildWorld,
  type CourseWorld,
  type ProductKind,
  type WorldLesson,
  type WorldProduct,
  type WorldQuiz,
} from './courseWorld';
import { creditSplit } from './creditMath';

export type GrantScope = 'lesson' | 'block' | 'subject' | 'tools' | 'all_courses' | 'ai';
export type OrderState =
  'pending' | 'paid' | 'expired' | 'failed' | 'canceled' | 'refunded' | 'disputed';
export type OrderMethod = 'card' | 'oxxo' | 'spei' | 'mercadopago';

export interface Grant {
  id: string;
  userId: string;
  scope: GrantScope;
  targetId: string | null;
  startsAt: string;
  endsAt: string;
  source: 'purchase' | 'subscription' | 'manual' | 'migration';
  orderId: string | null;
  note: string | null;
  createdAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
}

export interface Order {
  id: string;
  userId: string;
  productId: string;
  listPriceMxn: number;
  chargedMxn: number;
  /** Los créditos que cubrieron parte del precio */
  creditsMxn?: number;
  method: OrderMethod | null;
  status: OrderState;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string | null;
}

export interface RefundRequest {
  id: string;
  orderId: string;
  userId: string;
  status: 'requested' | 'approved' | 'refunding' | 'refunded' | 'rejected' | 'void';
  reason: string;
  note: string | null;
  requestedAt: string;
}

export interface AlertRow {
  id: number;
  kind: string;
  userId: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
  resolvedAt: string | null;
}

export interface Promoter {
  userId: string;
  directPct: number;
  secondPct: number;
  since: string;
  revokedAt: string | null;
}

export interface ServerCall {
  /** rpc, function, table o storage */
  kind: 'rpc' | 'function' | 'table' | 'storage';
  name: string;
  body: unknown;
}

/** Un fallo que el servidor devuelve a propósito, una sola vez */
export interface InjectedFailure {
  status: number;
  body: Record<string, unknown>;
}

/** Un renglón de la bitácora de una persona, como lo devuelve admin_person_log */
export interface PersonLogRow {
  userId: string;
  at: string;
  source: 'role' | 'promoter' | 'course';
  action: string;
  actorAlias: string | null;
  detail: Record<string, unknown>;
  note: string | null;
}

/** Una compra con carrito. Reúne las órdenes de sus cursos */
export interface CartCheckout {
  id: string;
  userId: string;
  orderIds: string[];
  method: OrderMethod;
  couponCode: string | null;
  /** El alumno ya sacó una ficha de OXXO o una transferencia en la pasarela y no la ha pagado */
  voucher?: boolean;
}

export interface CourseServer {
  world: CourseWorld;
  grants: Grant[];
  orders: Order[];
  checkouts: CartCheckout[];
  /** El tope de OXXO en pesos que dice el servidor. null es sin tope */
  setOxxoMax(mxn: number | null): void;
  /** El saldo de créditos por invitar. null los apaga, como la bandera del servidor */
  setCredits(mxn: number | null): void;
  /** Qué parte cubren los créditos y el cobro mínimo de una compra, en pesos. Por omisión 50 y sin mínimo */
  setCreditRules(rules: { maxSharePercent?: number; minChargeMxn?: number | null }): void;
  refunds: RefundRequest[];
  alerts: AlertRow[];
  promoters: Promoter[];
  /** La bitácora de las personas. El servidor agrega aquí cada alta de promotor y cada rol de instructor */
  personLog: PersonLogRow[];
  calls: ServerCall[];
  /** Llamadas de un tipo y un nombre, en orden */
  callsTo(kind: ServerCall['kind'], name: string): ServerCall[];
  /** Da un acceso a una cuenta, como el pago, la migración o el admin. Devuelve el id del acceso */
  grantAccess(
    email: string,
    input: {
      scope: GrantScope;
      targetId?: string | null;
      endsAt?: string;
      source?: Grant['source'];
    },
  ): Grant;
  /** Crea una orden de una cuenta en el estado dado. Si es pagada también da su acceso */
  createOrder(
    email: string,
    input: {
      productId: string;
      status: OrderState;
      method?: OrderMethod | null;
      expiresAt?: string;
    },
  ): Order;
  /** Cambia el estado de una orden, como lo haría el aviso de Stripe. Pagada da su acceso */
  setOrderStatus(orderId: string, status: OrderState): void;
  /** La clase se sirve con el video de respaldo en YouTube */
  useYoutube(lessonId: string): void;
  /** La clase se sirve desde Bunny, como al terminar el cambio de video */
  useBunny(lessonId: string): void;
  /** Los segundos vistos de una clase por una cuenta */
  setWatched(email: string, lessonId: string, seconds: number): void;
  /** Cambia el precio vigente de un producto, como el admin */
  setPrice(productId: string, amountMxn: number): void;
  /** La próxima llamada a esta función o RPC falla una vez con este cuerpo */
  failNext(name: string, failure: InjectedFailure): void;
  /** Las respuestas de create-course-checkout, para forzar un caso. Sin esto, decide el servidor */
  checkoutOverride: ((productId: string, method: OrderMethod) => InjectedFailure | null) | null;
  /** Los avisos que el reproductor mandó al servidor de progreso */
  progressCalls(): ServerCall[];
  /** Avisa que esta cuenta existe, para que los paneles de administración puedan mostrar su correo */
  know(email: string): void;
}

const DAY = 86_400_000;

/** El precio es un número del servidor. Aquí se escribe con dos decimales como lo manda Postgres */
const iso = (ms: number): string => new Date(ms).toISOString();

interface Caller {
  userId: string;
  email: string;
  role: string;
}

const CORS = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  'access-control-expose-headers': 'content-range, x-supabase-api-version',
  vary: 'origin',
});

function decodePayload(token: string): { sub?: string; email?: string } | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as {
      sub?: string;
      email?: string;
    };
  } catch {
    return null;
  }
}

class RpcFailure extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.message === 'string' ? body.message : 'fallo simulado');
    this.status = status;
    this.body = body;
  }
}

const pgFail = (code: string, message: string, status = 400): RpcFailure =>
  new RpcFailure(status, { code, message, details: null, hint: null });
const noSession = (): RpcFailure => pgFail('42501', 'permission denied for function simulada', 401);

export async function installCourseServer(
  context: BrowserContext,
  cloud: FakeSupabaseServer,
): Promise<CourseServer> {
  const world = buildWorld();
  const grants: Grant[] = [];
  const orders: Order[] = [];
  const checkouts: CartCheckout[] = [];
  let cartOxxoMaxMxn: number | null = null;
  // Los créditos por invitar del alumno. null es la bandera apagada en el servidor
  let creditsMxn: number | null = null;
  let creditShare = 50;
  let cartMinChargeMxn: number | null = null;
  const refunds: RefundRequest[] = [];
  const alerts: AlertRow[] = [];
  const promoters: Promoter[] = [];
  const personLog: PersonLogRow[] = [];
  const calls: ServerCall[] = [];
  const watched = new Map<string, number>();
  // Cuándo llegó el último aviso del reproductor y las clases que el alumno marcó como vistas, como las guarda la
  // migración 20270121000009_lesson_seen_marks.sql. La marca va aparte de lo reproducido
  const watchedAt = new Map<string, string>();
  const seenMarks = new Set<string>();
  const youtubeLessons = new Set<string>();
  const failures = new Map<string, InjectedFailure>();
  let checkoutOverride: CourseServer['checkoutOverride'] = null;

  const userIdOf = (email: string): string => {
    const user = cloud.userByEmail(email);
    if (!user) throw new Error(`No hay una cuenta con el correo ${email}`);
    return user.id;
  };
  const emailOfId = (id: string): string | null => {
    for (const email of knownEmails) if (cloud.userByEmail(email)?.id === id) return email;
    return null;
  };
  const knownEmails = new Set<string>();
  const remember = (email: string): void => {
    knownEmails.add(email.trim().toLowerCase());
  };

  // -- Búsquedas del catálogo
  const subjectOf = (id: string) => world.subjects.find((row) => row.id === id);
  const blockOf = (id: string) => world.blocks.find((row) => row.id === id);
  const lessonOf = (id: string) => world.lessons.find((row) => row.id === id);
  const productOf = (id: string) => world.products.find((row) => row.id === id);
  const currentPrice = (productId: string) =>
    [...world.prices]
      .filter((row) => row.productId === productId && row.billing === 'one_time')
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
  const subjectIdOfLesson = (lesson: WorldLesson): string | undefined =>
    blockOf(lesson.blockId)?.subjectId;

  const targetTitle = (kind: ProductKind, targetId: string | null): string | null => {
    if (kind === 'plan' || targetId === null) return null;
    if (kind === 'lesson') return lessonOf(targetId)?.title ?? null;
    if (kind === 'block') return blockOf(targetId)?.title ?? null;
    return subjectOf(targetId)?.title ?? null;
  };
  const productTitle = (product: WorldProduct): string | null =>
    product.kind === 'plan' ? product.plan : targetTitle(product.kind, product.targetId);

  // -- Accesos
  const now = (): number => Date.now();
  const isActive = (grant: Grant): boolean =>
    grant.revokedAt === null &&
    Date.parse(grant.startsAt) <= now() &&
    Date.parse(grant.endsAt) > now();
  const covers = (grant: Grant, lesson: WorldLesson): boolean => {
    if (grant.scope === 'all_courses') return true;
    if (grant.scope === 'lesson') return grant.targetId === lesson.id;
    if (grant.scope === 'block') return grant.targetId === lesson.blockId;
    if (grant.scope === 'subject') return grant.targetId === subjectIdOfLesson(lesson);
    return false;
  };
  const hasAccess = (userId: string, lesson: WorldLesson): boolean =>
    lesson.isFreeSample ||
    grants.some((grant) => grant.userId === userId && isActive(grant) && covers(grant, lesson));

  const addGrant = (userId: string, input: Parameters<CourseServer['grantAccess']>[1]): Grant => {
    const grant: Grant = {
      id: randomUUID(),
      userId,
      scope: input.scope,
      targetId: input.targetId ?? null,
      startsAt: iso(now() - DAY),
      endsAt: input.endsAt ?? iso(now() + 180 * DAY),
      source: input.source ?? 'manual',
      orderId: null,
      note: null,
      createdAt: iso(now()),
      revokedAt: null,
      revokeReason: null,
    };
    grants.push(grant);
    return grant;
  };

  const monthsFromNow = (months: number): string => {
    const date = new Date(now());
    date.setUTCMonth(date.getUTCMonth() + months);
    return iso(date.getTime());
  };

  const addOrder = (
    userId: string,
    input: {
      productId: string;
      status: OrderState;
      method?: OrderMethod | null;
      expiresAt?: string;
    },
  ): Order => {
    const price = currentPrice(input.productId)?.amountMxn ?? 0;
    const order: Order = {
      id: randomUUID(),
      userId,
      productId: input.productId,
      listPriceMxn: price,
      chargedMxn: price,
      method: input.method ?? null,
      status: input.status,
      createdAt: iso(now() - 2 * DAY),
      paidAt: input.status === 'paid' ? iso(now() - 2 * DAY) : null,
      expiresAt: input.expiresAt ?? (input.status === 'pending' ? iso(now() + 3 * DAY) : null),
    };
    orders.push(order);
    if (order.status === 'paid') payOrder(order);
    return order;
  };

  const payOrder = (order: Order): void => {
    order.status = 'paid';
    order.paidAt ??= iso(now());
    const product = productOf(order.productId);
    if (!product || product.kind === 'plan' || grants.some((grant) => grant.orderId === order.id))
      return;
    const grant = addGrant(order.userId, {
      scope: product.kind,
      targetId: product.targetId,
      endsAt: monthsFromNow(product.accessMonths ?? 12),
      source: 'purchase',
    });
    grant.orderId = order.id;
  };

  // -- Quién llama
  const callerOf = (request: Request): Caller | null => {
    const header = request.headers().authorization ?? '';
    const token = header.replace(/^Bearer\s+/i, '');
    const payload = token ? decodePayload(token) : null;
    if (!payload?.sub || !payload.email) return null;
    const user = cloud.userByEmail(payload.email);
    if (user?.id !== payload.sub) return null;
    remember(payload.email);
    return { userId: user.id, email: user.email, role: user.role };
  };
  const requireUser = (caller: Caller | null): Caller => {
    if (!caller) throw noSession();
    return caller;
  };
  const requireAdmin = (caller: Caller | null): Caller => {
    const user = requireUser(caller);
    if (user.role !== 'admin' && user.role !== 'owner') {
      throw pgFail('42501', 'no tienes permiso para esto', 403);
    }
    return user;
  };

  const aliasOf = (userId: string): string | null => {
    const email = emailOfId(userId);
    return email ? (cloud.userByEmail(email)?.alias ?? null) : null;
  };

  // -- Funciones del alumno
  const myAccess = (caller: Caller) =>
    grants
      .filter((grant) => grant.userId === caller.userId && isActive(grant))
      .map((grant) => {
        const lesson =
          grant.scope === 'lesson' && grant.targetId ? lessonOf(grant.targetId) : undefined;
        const block =
          grant.scope === 'block' && grant.targetId
            ? blockOf(grant.targetId)
            : lesson
              ? blockOf(lesson.blockId)
              : undefined;
        const subject =
          grant.scope === 'subject' && grant.targetId
            ? subjectOf(grant.targetId)
            : block
              ? subjectOf(block.subjectId)
              : undefined;
        const title =
          grant.scope === 'lesson'
            ? (lesson?.title ?? null)
            : grant.scope === 'block'
              ? (block?.title ?? null)
              : grant.scope === 'subject'
                ? (subject?.title ?? null)
                : null;
        return {
          scope: grant.scope,
          subject_id: subject?.id ?? null,
          block_id: block?.id ?? null,
          lesson_id: lesson?.id ?? null,
          title,
          subject_title: grant.scope === 'subject' ? null : (subject?.title ?? null),
          starts_at: grant.startsAt,
          ends_at: grant.endsAt,
          source: grant.source,
        };
      });

  const myCourseLessons = (caller: Caller) => {
    const rows: Record<string, unknown>[] = [];
    for (const lesson of world.lessons) {
      if (lesson.status !== 'published') continue;
      const covering = grants.filter(
        (grant) => grant.userId === caller.userId && isActive(grant) && covers(grant, lesson),
      );
      if (covering.length === 0) continue;
      const block = blockOf(lesson.blockId);
      const subject = block ? subjectOf(block.subjectId) : undefined;
      if (!block || !subject) continue;
      const seconds = watched.get(`${caller.userId}:${lesson.id}`) ?? 0;
      rows.push({
        subject_id: subject.id,
        subject_slug: subject.slug,
        subject_title: subject.title,
        subject_position: subject.position,
        block_id: block.id,
        block_slug: block.slug,
        block_title: block.title,
        block_position: block.position,
        lesson_id: lesson.id,
        lesson_title: lesson.title,
        lesson_description: lesson.description,
        lesson_position: lesson.position,
        duration_seconds: lesson.durationSeconds,
        ends_at: covering
          .map((g) => g.endsAt)
          .sort()
          .at(-1),
        watched_seconds: seconds,
        watched_percent:
          lesson.durationSeconds && lesson.durationSeconds > 0
            ? Math.min(100, Math.round((100 * seconds) / lesson.durationSeconds))
            : null,
      });
    }
    return rows;
  };

  // El avance por clase, como my_lesson_progress. Solo las clases con algo visto o con marca, y con acceso vigente
  const myLessonProgress = (caller: Caller) => {
    const rows: Record<string, unknown>[] = [];
    for (const lesson of world.lessons) {
      const key = `${caller.userId}:${lesson.id}`;
      const seconds = watched.get(key) ?? 0;
      const marked = seenMarks.has(key);
      if (seconds <= 0 && !marked) continue;
      if (!hasAccess(caller.userId, lesson)) continue;
      rows.push({
        lesson_id: lesson.id,
        watched_seconds: Math.floor(seconds),
        watched_percent:
          lesson.durationSeconds && lesson.durationSeconds > 0
            ? Math.min(100, Math.round((100 * seconds) / lesson.durationSeconds))
            : null,
        seen_marked: marked,
        last_watched_at: watchedAt.get(key) ?? null,
      });
    }
    return rows;
  };
  // Pone o quita la marca, como set_lesson_seen. Sin acceso no guarda nada
  const setLessonSeen = (caller: Caller, args: Record<string, unknown>) => {
    const lesson = lessonOf(String(args.p_lesson));
    if (!lesson || !hasAccess(caller.userId, lesson)) return { ok: false, reason: 'no_access' };
    const key = `${caller.userId}:${lesson.id}`;
    const seen = args.p_seen === true;
    if (seen) seenMarks.add(key);
    else seenMarks.delete(key);
    return { ok: true, recorded: true, seen };
  };

  const orderTitle = (order: Order): string | null => {
    const product = productOf(order.productId);
    return product ? productTitle(product) : null;
  };

  const myOrders = (caller: Caller) =>
    orders
      .filter((order) => order.userId === caller.userId)
      .map((order) => ({
        id: order.id,
        product_id: order.productId,
        kind: productOf(order.productId)?.kind ?? 'subject',
        title: orderTitle(order),
        list_price_mxn: order.listPriceMxn,
        credits_applied_mxn: order.creditsMxn ?? 0,
        charged_mxn: order.chargedMxn,
        method: order.method,
        status: order.status,
        created_at: order.createdAt,
        paid_at: order.paidAt,
        expires_at: order.expiresAt,
      }));

  const orderAccess = (order: Order): boolean => {
    if (order.status !== 'paid') return false;
    return grants.some((grant) => grant.orderId === order.id && isActive(grant));
  };

  const myOrderStatus = (caller: Caller, args: Record<string, unknown>) => {
    const order = orders.find((row) => row.id === args.p_order && row.userId === caller.userId);
    if (!order) return [];
    return [
      {
        id: order.id,
        status: order.status,
        method: order.method,
        title: orderTitle(order),
        charged_mxn: order.chargedMxn,
        paid_at: order.paidAt,
        expires_at: order.expiresAt,
        has_access: orderAccess(order),
      },
    ];
  };

  // Los 7 días de la política, para que las capturas no contradigan al carrito
  const REFUND_WINDOW_DAYS = 7;
  const myCourseRefunds = (caller: Caller) =>
    orders
      .filter((order) => order.userId === caller.userId && order.paidAt !== null)
      .map((order) => {
        const request = refunds.find((row) => row.orderId === order.id);
        const deadline = Date.parse(order.paidAt ?? '') + REFUND_WINDOW_DAYS * DAY;
        const open = order.status === 'paid' && !request && deadline > now();
        return {
          order_id: order.id,
          title: orderTitle(order),
          charged_mxn: order.chargedMxn,
          paid_at: order.paidAt,
          order_status: order.status,
          request_id: request?.id ?? null,
          request_status: request?.status ?? null,
          resolution_note: request?.status === 'rejected' ? request.note : null,
          can_request: open,
          reason: open ? null : request ? 'already_requested' : 'outside_window',
          deadline_on: new Date(deadline).toISOString().slice(0, 10),
        };
      });

  const requestCourseRefund = (caller: Caller, args: Record<string, unknown>) => {
    const reason = typeof args.p_reason === 'string' ? args.p_reason.trim() : '';
    if (reason.length < 1 || reason.length > 500) throw pgFail('22023', 'motivo no válido');
    const order = orders.find((row) => row.id === args.p_order && row.userId === caller.userId);
    if (!order) return { ok: false, reason: 'not_found' };
    if (refunds.some((row) => row.orderId === order.id))
      return { ok: false, reason: 'already_requested' };
    if (order.status !== 'paid') return { ok: false, reason: 'not_paid' };
    refunds.push({
      id: randomUUID(),
      orderId: order.id,
      userId: caller.userId,
      status: 'requested',
      reason,
      note: null,
      requestedAt: iso(now()),
    });
    return { ok: true };
  };

  const lessonMaterials = (caller: Caller, args: Record<string, unknown>) => {
    const lesson = lessonOf(String(args.p_lesson));
    if (!lesson || !hasAccess(caller.userId, lesson)) return { ok: false, reason: 'no_access' };
    return {
      ok: true,
      items: lesson.materials.map((m) => ({
        id: m.id,
        kind: m.kind,
        part: m.part,
        title: m.title,
      })),
    };
  };

  const quizOf = (id: string): WorldQuiz | undefined => world.quizzes.find((row) => row.id === id);
  /** Los intentos enviados en esta prueba, en el orden en que llegaron */
  const quizAttempts: {
    id: string;
    userId: string;
    quizId: string;
    submittedAt: string;
    score: number;
    correctCount: number;
    gradedCount: number;
  }[] = [];
  const lessonQuizzes = (caller: Caller, args: Record<string, unknown>) => {
    const lesson = lessonOf(String(args.p_lesson));
    if (!lesson || !hasAccess(caller.userId, lesson)) return { ok: false, reason: 'no_access' };
    return {
      ok: true,
      items: world.quizzes
        .filter((quiz) => quiz.lessonId === lesson.id && quiz.status === 'published')
        .map((quiz) => ({
          id: quiz.id,
          title: quiz.title,
          scope: 'lesson',
          time_limit_seconds: quiz.timeLimitSeconds,
          question_count: quiz.questions.length,
          status: quiz.status,
        })),
    };
  };
  const quizAccess = (caller: Caller, quiz: WorldQuiz): boolean => {
    const lesson = lessonOf(quiz.lessonId);
    return lesson ? hasAccess(caller.userId, lesson) : false;
  };
  const quizForAttempt = (caller: Caller, args: Record<string, unknown>) => {
    const quiz = quizOf(String(args.p_quiz));
    if (!quiz || !quizAccess(caller, quiz)) return { ok: false, reason: 'no_access' };
    return {
      ok: true,
      quiz: { id: quiz.id, title: quiz.title, time_limit_seconds: quiz.timeLimitSeconds },
      attempt_id: null,
      seconds_left: null,
      questions: quiz.questions.map((question) => ({
        id: question.id,
        kind: question.kind,
        prompt: question.prompt,
        options: question.options,
        graded: true,
      })),
    };
  };
  const sameSet = (a: string[], b: string[]): boolean =>
    a.length === b.length && [...a].sort().every((value, index) => value === [...b].sort()[index]);
  const submitQuizAttempt = (caller: Caller, args: Record<string, unknown>) => {
    const quiz = quizOf(String(args.p_quiz));
    if (!quiz || !quizAccess(caller, quiz)) return { ok: false, reason: 'no_access' };
    const answers = (args.p_answers ?? {}) as Record<string, string | string[]>;
    let correctCount = 0;
    const results = quiz.questions.map((question) => {
      const given = answers[question.id];
      const list = given === undefined ? [] : Array.isArray(given) ? given : [given];
      let status: 'correct' | 'incorrect' | 'unanswered' = 'unanswered';
      if (list.length > 0) {
        const right =
          question.kind === 'fill_blank'
            ? question.correct.includes((list[0] ?? '').trim().toLowerCase())
            : sameSet(list, question.correct);
        status = right ? 'correct' : 'incorrect';
        if (right) correctCount += 1;
      }
      return {
        question_id: question.id,
        status,
        correct: question.correct,
        explanation: question.explanation,
      };
    });
    const attemptId = randomUUID();
    const score = Math.round((100 * correctCount) / quiz.questions.length);
    quizAttempts.push({
      id: attemptId,
      userId: caller.userId,
      quizId: quiz.id,
      submittedAt: new Date().toISOString(),
      score,
      correctCount,
      gradedCount: quiz.questions.length,
    });
    return {
      ok: true,
      attempt_id: attemptId,
      score,
      correct_count: correctCount,
      graded_count: quiz.questions.length,
      open_count: 0,
      late: false,
      results,
    };
  };

  // -- Historial de cuestionarios (20270121000002_my_quiz_attempts.sql), en pequeño. La pantalla de inicio, que no abre
  // nada, y Mis calificaciones de un curso. Solo fecha, calificación y conteos, nunca las respuestas
  const attemptsOf = (userId: string, quizId: string) =>
    quizAttempts
      .filter((row) => row.userId === userId && row.quizId === quizId)
      .reverse()
      .map((row) => ({
        id: row.id,
        submitted_at: row.submittedAt,
        score: row.score,
        correct_count: row.correctCount,
        graded_count: row.gradedCount,
        open_count: 0,
        late: false,
      }));
  const bestOf = (attempts: { score: number }[]): number | null =>
    attempts.length === 0 ? null : Math.max(...attempts.map((attempt) => attempt.score));
  const quizOverview = (caller: Caller, args: Record<string, unknown>) => {
    const quiz = quizOf(String(args.p_quiz));
    if (!quiz || !quizAccess(caller, quiz)) return { ok: false, reason: 'no_access' };
    const lesson = lessonOf(quiz.lessonId);
    const block = lesson ? blockOf(lesson.blockId) : undefined;
    const attempts = attemptsOf(caller.userId, quiz.id);
    return {
      ok: true,
      quiz: {
        id: quiz.id,
        title: quiz.title,
        time_limit_seconds: quiz.timeLimitSeconds,
        question_count: quiz.questions.length,
      },
      course: block ? { id: block.id, title: block.title } : null,
      open: null,
      attempt_count: attempts.length,
      best_score: bestOf(attempts),
      attempts,
    };
  };
  const myQuizGrades = (caller: Caller, args: Record<string, unknown>) => {
    const block = blockOf(String(args.p_block));
    const subject = block ? subjectOf(block.subjectId) : undefined;
    if (!block || !subject) return { ok: false, reason: 'no_access' };
    const quizzes = world.quizzes.flatMap((quiz) => {
      const lesson = lessonOf(quiz.lessonId);
      if (lesson?.blockId !== block.id) return [];
      const attempts = attemptsOf(caller.userId, quiz.id);
      const canOpen = quiz.status === 'published' && quizAccess(caller, quiz);
      if (!canOpen && attempts.length === 0) return [];
      return [
        {
          id: quiz.id,
          title: quiz.title,
          scope: 'lesson',
          lesson_id: lesson.id,
          lesson_title: lesson.title,
          question_count: quiz.questions.length,
          time_limit_seconds: quiz.timeLimitSeconds,
          can_open: canOpen,
          attempt_count: attempts.length,
          best_score: bestOf(attempts),
          last_score: attempts[0]?.score ?? null,
          last_at: attempts[0]?.submitted_at ?? null,
          attempts: attempts.slice(0, 10),
        },
      ];
    });
    return {
      ok: true,
      course: { id: block.id, title: block.title, subject_title: subject.title },
      quizzes,
    };
  };

  // -- Simulador de parcial (20270104000001_partial_exam.sql), en pequeño. Todas las preguntas publicadas de las clases
  // del bloque, 75 segundos por pregunta, sin la correcta antes de entregar y una sola entrega por intento
  interface PartialExam {
    id: string;
    userId: string;
    blockId: string;
    questionIds: string[];
    startedAt: string;
    deadline: number;
    result: Record<string, unknown> | null;
  }
  const partialExams: PartialExam[] = [];
  const examBlockLessons = (blockId: string) =>
    world.lessons
      .filter((lesson) => lesson.blockId === blockId && lesson.status !== 'draft')
      .sort((a, b) => a.position - b.position);
  const examPool = (blockId: string) =>
    examBlockLessons(blockId).flatMap((lesson) =>
      world.quizzes
        .filter((quiz) => quiz.lessonId === lesson.id && quiz.status === 'published')
        .flatMap((quiz) => quiz.questions.map((question) => ({ question, lesson }))),
    );
  const canTakeExam = (caller: Caller, blockId: string): boolean => {
    const block = blockOf(blockId);
    const lessons = examBlockLessons(blockId);
    return (
      block !== undefined &&
      block.status !== 'draft' &&
      lessons.length > 0 &&
      lessons.every((lesson) => hasAccess(caller.userId, lesson))
    );
  };
  const examBlockJson = (blockId: string) => {
    const block = blockOf(blockId);
    return {
      id: blockId,
      title: block?.title ?? '',
      subject_title: subjectOf(block?.subjectId ?? '')?.title ?? '',
    };
  };
  const partialExamBlocks = (caller: Caller) => ({
    ok: true,
    items: world.blocks
      .filter((block) => canTakeExam(caller, block.id))
      .map((block) => ({
        block_id: block.id,
        title: block.title,
        subject_title: subjectOf(block.subjectId)?.title ?? '',
        available: examPool(block.id).length,
      })),
  });
  const openExamOf = (caller: Caller, blockId: string) =>
    partialExams.find(
      (exam) =>
        exam.userId === caller.userId &&
        exam.blockId === blockId &&
        exam.result === null &&
        exam.deadline > now(),
    );
  const myPartialExams = (caller: Caller, args: Record<string, unknown>) => {
    const blockId = String(args.p_block);
    if (!canTakeExam(caller, blockId)) return { ok: false, reason: 'no_access' };
    const open = openExamOf(caller, blockId);
    return {
      ok: true,
      block: examBlockJson(blockId),
      seconds_per_question: 75,
      max_questions: 60,
      available: examPool(blockId).length,
      open: open
        ? {
            attempt_id: open.id,
            question_count: open.questionIds.length,
            seconds_left: Math.max(0, Math.ceil((open.deadline - now()) / 1000)),
          }
        : null,
      history: partialExams
        .filter(
          (exam) =>
            exam.userId === caller.userId && exam.blockId === blockId && exam.result !== null,
        )
        .reverse()
        .slice(0, 10)
        .map((exam) => ({
          attempt_id: exam.id,
          status: exam.result?.status,
          started_at: exam.startedAt,
          submitted_at: exam.result?.submitted_at,
          question_count: exam.questionIds.length,
          correct_count: exam.result?.correct_count,
          graded_count: exam.result?.graded_count,
        })),
    };
  };
  const startPartialExam = (caller: Caller, args: Record<string, unknown>) => {
    const blockId = String(args.p_block);
    if (!canTakeExam(caller, blockId)) return { ok: false, reason: 'no_access' };
    const pool = examPool(blockId);
    if (pool.length === 0) return { ok: false, reason: 'no_questions' };
    let exam = openExamOf(caller, blockId);
    const resumed = exam !== undefined;
    if (!exam) {
      const wanted = typeof args.p_count === 'number' ? args.p_count : pool.length;
      const count = Math.min(Math.max(1, wanted), 60, pool.length);
      exam = {
        id: randomUUID(),
        userId: caller.userId,
        blockId,
        questionIds: pool.slice(0, count).map((entry) => entry.question.id),
        startedAt: iso(now()),
        deadline: now() + count * 75 * 1000,
        result: null,
      };
      partialExams.push(exam);
    }
    const chosen = exam.questionIds
      .map((id) => pool.find((entry) => entry.question.id === id))
      .filter((entry) => entry !== undefined);
    return {
      ok: true,
      resumed,
      attempt: {
        id: exam.id,
        question_count: chosen.length,
        seconds_per_question: 75,
        time_limit_seconds: chosen.length * 75,
        seconds_left: Math.max(0, Math.ceil((exam.deadline - now()) / 1000)),
      },
      block: examBlockJson(blockId),
      lessons: examBlockLessons(blockId)
        .filter((lesson) => chosen.some((entry) => entry.lesson.id === lesson.id))
        .map((lesson) => ({ id: lesson.id, title: lesson.title, position: lesson.position })),
      questions: chosen.map(({ question, lesson }) => ({
        id: question.id,
        lesson_id: lesson.id,
        kind: question.kind,
        prompt: question.prompt,
        options: question.options,
      })),
    };
  };
  const submitPartialExam = (caller: Caller, args: Record<string, unknown>) => {
    const exam = partialExams.find(
      (row) => row.id === args.p_attempt && row.userId === caller.userId,
    );
    if (!exam || !canTakeExam(caller, exam.blockId)) return { ok: false, reason: 'no_access' };
    if (exam.result) return { ...exam.result, repeated: true };
    const answers = (args.p_answers ?? {}) as Record<string, string | string[]>;
    const pool = examPool(exam.blockId);
    const review = exam.questionIds.flatMap((id) => {
      const entry = pool.find((row) => row.question.id === id);
      if (!entry) return [];
      const { question, lesson } = entry;
      const given = answers[id];
      const list = given === undefined ? [] : Array.isArray(given) ? given : [given];
      let status: 'correct' | 'incorrect' | 'unanswered' = 'unanswered';
      if (list.length > 0) {
        const right =
          question.kind === 'fill_blank'
            ? question.correct.includes((list[0] ?? '').trim().toLowerCase())
            : sameSet(list, question.correct);
        status = right ? 'correct' : 'incorrect';
      }
      return [
        {
          question_id: id,
          lesson_id: lesson.id,
          kind: question.kind,
          prompt: question.prompt,
          options: question.options,
          status,
          answer: given ?? null,
          correct: question.correct,
          explanation: question.explanation,
        },
      ];
    });
    const correct = review.filter((item) => item.status === 'correct').length;
    exam.result = {
      ok: true,
      attempt_id: exam.id,
      status: 'submitted',
      submitted_at: iso(now()),
      question_count: review.length,
      correct_count: correct,
      graded_count: review.length,
      open_count: 0,
      by_lesson: examBlockLessons(exam.blockId)
        .filter((lesson) => review.some((item) => item.lesson_id === lesson.id))
        .map((lesson) => {
          const mine = review.filter((item) => item.lesson_id === lesson.id);
          return {
            lesson_id: lesson.id,
            title: lesson.title,
            position: lesson.position,
            correct: mine.filter((item) => item.status === 'correct').length,
            graded: mine.length,
          };
        }),
      review,
    };
    return { ...exam.result, repeated: false };
  };

  const myReferralLink = (caller: Caller) => ({
    token: Buffer.from(caller.userId.replaceAll('-', ''), 'hex').toString('hex').slice(0, 32),
    registered: 3,
  });

  // -- Administración
  const findStudent = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const wanted = String(args.p_email).trim().toLowerCase();
    const hit = cloud.userByEmail(wanted);
    if (!hit) return [];
    return [
      {
        user_id: hit.id,
        alias: hit.alias,
        email: hit.email,
        role: hit.role,
        created_at: hit.createdAt,
      },
    ];
  };

  const stateOf = (grant: Grant): 'active' | 'upcoming' | 'expired' | 'revoked' => {
    if (grant.revokedAt !== null) return 'revoked';
    if (Date.parse(grant.startsAt) > now()) return 'upcoming';
    return Date.parse(grant.endsAt) > now() ? 'active' : 'expired';
  };
  const grantTitle = (grant: Grant): string | null => {
    if (
      grant.scope === 'tools' ||
      grant.scope === 'all_courses' ||
      grant.scope === 'ai' ||
      grant.targetId === null
    )
      return null;
    return targetTitle(grant.scope, grant.targetId);
  };
  const userAccess = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    return grants
      .filter((grant) => grant.userId === args.p_user)
      .map((grant) => ({
        id: grant.id,
        scope: grant.scope,
        title: grantTitle(grant),
        source: grant.source,
        state: stateOf(grant),
        starts_at: grant.startsAt,
        ends_at: grant.endsAt,
        created_at: grant.createdAt,
        note: grant.note,
        revoked_at: grant.revokedAt,
        revoke_reason: grant.revokeReason,
      }));
  };
  const giveCourseAccess = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    // Como el servidor real, el panel solo da estos alcances. ai lo da únicamente un plan
    const scopes = ['lesson', 'block', 'subject', 'tools', 'all_courses'];
    if (typeof args.p_scope !== 'string' || !scopes.includes(args.p_scope)) {
      throw pgFail('22023', 'Ese alcance no existe');
    }
    const grant = addGrant(String(args.p_user), {
      scope: args.p_scope as GrantScope,
      targetId: (args.p_target as string | null) ?? null,
      endsAt: String(args.p_ends_at),
      source: 'manual',
    });
    grant.note = (args.p_note as string | null) ?? null;
    return grant.id;
  };
  const revokeCourseAccess = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const grant = grants.find((row) => row.id === args.p_grant);
    if (grant?.revokedAt !== null) return false;
    grant.revokedAt = iso(now());
    grant.revokeReason = 'admin';
    return true;
  };

  const adminOrders = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const status = args.p_status as string | null;
    const all = orders.filter((order) => status === null || order.status === status);
    const offset = Number(args.p_offset ?? 0);
    const limit = Number(args.p_limit ?? 25);
    return all.slice(offset, offset + limit).map((order) => ({
      id: order.id,
      user_id: order.userId,
      alias: aliasOf(order.userId),
      email: emailOfId(order.userId),
      kind: productOf(order.productId)?.kind ?? 'subject',
      title: orderTitle(order),
      list_price_mxn: order.listPriceMxn,
      credits_applied_mxn: order.creditsMxn ?? 0,
      charged_mxn: order.chargedMxn,
      method: order.method,
      status: order.status,
      created_at: order.createdAt,
      paid_at: order.paidAt,
      incident_count: 0,
      total: all.length,
    }));
  };

  // El buscador de compras. Filtra por lo que la pantalla manda de estado, forma de pago y correo. Las fechas y el
  // identificador de la pasarela los prueba supabase/tests/admin_order_search_test.sql contra la base
  const adminSearchOrders = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const status = (args.p_status as string | null | undefined) ?? null;
    const method = (args.p_method as string | null | undefined) ?? null;
    const email = ((args.p_email as string | null | undefined) ?? '').trim().toLowerCase();
    const all = orders.filter(
      (order) =>
        (status === null || order.status === status) &&
        (method === null || order.method === method) &&
        (email === '' || (emailOfId(order.userId) ?? '').toLowerCase().includes(email)),
    );
    const offset = Number(args.p_offset ?? 0);
    const limit = Number(args.p_limit ?? 25);
    return all.slice(offset, offset + limit).map((order) => ({
      id: order.id,
      user_id: order.userId,
      alias: aliasOf(order.userId),
      email: emailOfId(order.userId),
      kind: productOf(order.productId)?.kind ?? 'subject',
      title: orderTitle(order),
      list_price_mxn: order.listPriceMxn,
      credits_applied_mxn: order.creditsMxn ?? 0,
      discount_mxn: 0,
      charged_mxn: order.chargedMxn,
      method: order.method,
      provider: null,
      status: order.status,
      created_at: order.createdAt,
      paid_at: order.paidAt,
      expires_at: order.expiresAt,
      coupon_code: null,
      checkout_id: null,
      incident_count: 0,
      total: all.length,
    }));
  };

  // El detalle de una compra. Lo mismo que el buscador, más lo que la pantalla pinta de su pasarela. El acceso, la
  // devolución y los contracargos los prueba supabase/tests/admin_order_search_test.sql contra la base
  const adminOrderDetail = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const order = orders.find((item) => item.id === args.p_order);
    if (!order) return null;
    return {
      id: order.id,
      user_id: order.userId,
      alias: aliasOf(order.userId),
      email: emailOfId(order.userId),
      status: order.status,
      method: order.method,
      provider: null,
      kind: productOf(order.productId)?.kind ?? 'subject',
      title: orderTitle(order),
      block_title: null,
      subject_title: null,
      access_months: null,
      currency: 'mxn',
      list_price_mxn: order.listPriceMxn,
      credits_applied_mxn: order.creditsMxn ?? 0,
      discount_mxn: 0,
      charged_mxn: order.chargedMxn,
      coupon_code: null,
      checkout_id: null,
      checkout_items: null,
      checkout_charged_mxn: null,
      checkout_session_id: null,
      payment_intent_id: null,
      created_at: order.createdAt,
      paid_at: order.paidAt,
      expires_at: order.expiresAt,
      updated_at: null,
      incident_count: 0,
      access: null,
      refund: null,
      reversal: null,
      dispute: null,
    };
  };

  const adminProducts = (caller: Caller) => {
    requireAdmin(caller);
    return world.products.flatMap((product) => {
      const base = {
        product_id: product.id,
        kind: product.kind,
        plan: product.plan,
        target_id: product.targetId,
        title: productTitle(product),
        context_title:
          product.kind === 'lesson' && product.targetId
            ? (subjectOf(blockOf(lessonOf(product.targetId)?.blockId ?? '')?.subjectId ?? '')
                ?.title ?? null)
            : product.kind === 'block' && product.targetId
              ? (subjectOf(blockOf(product.targetId)?.subjectId ?? '')?.title ?? null)
              : null,
        access_months: product.accessMonths,
        visible: product.visible,
        created_at: product.createdAt,
      };
      const current = currentPrice(product.id);
      const row: Record<string, unknown> = {
        ...base,
        price_id: current?.id ?? null,
        amount_mxn: current?.amountMxn ?? null,
        billing: current?.billing ?? null,
        valid_from: current?.validFrom ?? null,
        stripe_price_id: null,
      };
      return [row];
    });
  };
  const priceHistory = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const rows = world.prices
      .filter((price) => price.productId === args.p_product)
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom));
    return rows.map((price, index) => ({
      id: price.id,
      amount_mxn: price.amountMxn,
      billing: price.billing,
      stripe_price_id: null,
      valid_from: price.validFrom,
      created_by: null,
      is_current: index === 0,
    }));
  };
  const createProduct = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const product: WorldProduct = {
      id: randomUUID(),
      kind: args.p_kind as ProductKind,
      targetId: String(args.p_target),
      plan: null,
      accessMonths: Number(args.p_access_months),
      visible: false,
      createdAt: iso(now()),
    };
    world.products.push(product);
    return product.id;
  };
  const updateProduct = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const product = productOf(String(args.p_product));
    if (!product) throw pgFail('22023', 'producto desconocido');
    product.accessMonths = (args.p_access_months as number | null) ?? null;
    product.visible = Boolean(args.p_visible);
    return null;
  };
  const setProductPrice = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const amount = Number(args.p_amount_mxn);
    if (!(amount > 0)) throw pgFail('22023', 'El precio debe ser mayor que cero');
    const price = {
      id: randomUUID(),
      productId: String(args.p_product),
      amountMxn: amount,
      billing: args.p_billing as 'one_time' | 'month' | 'year',
      validFrom: iso(now()),
    };
    world.prices.push(price);
    return price.id;
  };

  const instructorIds = new Set<string>();
  const adminInstructors = (caller: Caller) => {
    requireAdmin(caller);
    // Los administradores también pueden dar cursos, sin cambiar de rol
    const staff = [...knownEmails].flatMap((email) => {
      const user = cloud.userByEmail(email);
      return user && (user.role === 'admin' || user.role === 'owner') ? [user.id] : [];
    });
    return [...new Set([...instructorIds, ...staff])].map((userId) => ({
      user_id: userId,
      alias: aliasOf(userId),
      email: emailOfId(userId),
      subject_count: world.subjects.filter((subject) => subject.instructorId === userId).length,
    }));
  };
  const adminSubjects = (caller: Caller) => {
    requireAdmin(caller);
    return world.subjects.map((subject) => ({
      id: subject.id,
      title: subject.title,
      status: subject.status,
      instructor_id: subject.instructorId,
      instructor_alias: subject.instructorId ? aliasOf(subject.instructorId) : null,
    }));
  };
  const setInstructorRole = (caller: Caller | null, args: Record<string, unknown>) => {
    const admin = requireAdmin(caller);
    const userId = String(args.p_user);
    const enabled = args.p_enabled === true;
    // Como la base, sin cambio no hay renglón en la bitácora. Primero se valida y después se escribe
    if (instructorIds.has(userId) === enabled) return null;
    if (enabled) instructorIds.add(userId);
    else {
      instructorIds.delete(userId);
      for (const subject of world.subjects) {
        if (subject.instructorId === userId) subject.instructorId = null;
      }
    }
    personLog.push({
      userId,
      at: iso(now()),
      source: 'role',
      action: 'role_changed',
      actorAlias: aliasOf(admin.userId),
      detail: enabled
        ? { old_role: 'student', new_role: 'instructor' }
        : { old_role: 'instructor', new_role: 'student' },
      note: null,
    });
    return null;
  };
  const assignSubjectInstructor = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const subject = subjectOf(String(args.p_subject));
    if (!subject) throw pgFail('22023', 'materia desconocida');
    subject.instructorId = (args.p_instructor as string | null) ?? null;
    return null;
  };

  const adminAlerts = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const rows = alerts.filter(
      (alert) => args.p_include_resolved === true || alert.resolvedAt === null,
    );
    const offset = Number(args.p_offset ?? 0);
    const limit = Number(args.p_limit ?? 25);
    return rows.slice(offset, offset + limit).map((alert) => ({
      id: alert.id,
      kind: alert.kind,
      user_id: alert.userId,
      alias: alert.userId ? aliasOf(alert.userId) : null,
      email: alert.userId ? emailOfId(alert.userId) : null,
      detail: alert.detail,
      created_at: alert.createdAt,
      resolved_at: alert.resolvedAt,
      total: rows.length,
    }));
  };
  const attendAlert = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const alert = alerts.find((row) => row.id === Number(args.p_id));
    if (alert?.resolvedAt !== null) return false;
    alert.resolvedAt = iso(now());
    return true;
  };

  const adminPromoters = (caller: Caller) => {
    requireAdmin(caller);
    return promoters.map((promoter) => ({
      user_id: promoter.userId,
      alias: aliasOf(promoter.userId),
      email: emailOfId(promoter.userId),
      direct_pct: promoter.directPct,
      second_pct: promoter.secondPct,
      since: promoter.since,
      revoked_at: promoter.revokedAt,
      students: 0,
    }));
  };
  const setPromoter = (caller: Caller | null, args: Record<string, unknown>) => {
    const admin = requireAdmin(caller);
    const userId = String(args.p_user);
    if (userId === admin.userId)
      throw pgFail('42501', 'No puedes darte de alta como promotor a ti mismo', 403);
    const existing = promoters.find((row) => row.userId === userId);
    const direct = (args.p_direct_pct as number | null) ?? existing?.directPct ?? 10;
    const second = (args.p_second_pct as number | null) ?? existing?.secondPct ?? 5;
    personLog.push({
      userId,
      at: iso(now()),
      source: 'promoter',
      action: existing?.revokedAt === null ? 'update' : 'add',
      actorAlias: aliasOf(admin.userId),
      detail: { direct_pct: direct, second_pct: second },
      note: (args.p_note as string | null) ?? null,
    });
    if (existing) {
      existing.directPct = direct;
      existing.secondPct = second;
      existing.revokedAt = null;
    } else {
      promoters.push({
        userId,
        directPct: direct,
        secondPct: second,
        since: iso(now()),
        revokedAt: null,
      });
    }
    return null;
  };

  const revokePromoter = (caller: Caller | null, args: Record<string, unknown>) => {
    const admin = requireAdmin(caller);
    const userId = String(args.p_user);
    const existing = promoters.find((row) => row.userId === userId && row.revokedAt === null);
    if (!existing) return false;
    existing.revokedAt = iso(now());
    personLog.push({
      userId,
      at: iso(now()),
      source: 'promoter',
      action: 'revoke',
      actorAlias: aliasOf(admin.userId),
      detail: { direct_pct: existing.directPct, second_pct: existing.secondPct },
      note: (args.p_note as string | null) ?? null,
    });
    return true;
  };
  /** admin_person_log. Lo más nuevo primero, con el alias de quien actuó y nunca su correo ni su id */
  const adminPersonLog = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const limit = Math.min(Math.max(Number(args.p_limit ?? 50), 1), 200);
    return personLog
      .filter((row) => row.userId === args.p_user)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, limit)
      .map((row) => ({
        at: row.at,
        source: row.source,
        action: row.action,
        actor_alias: row.actorAlias,
        detail: row.detail,
        note: row.note,
      }));
  };

  const refundQueue = (caller: Caller) => {
    requireAdmin(caller);
    return refunds.map((request) => {
      const order = orders.find((row) => row.id === request.orderId);
      return {
        request_id: request.id,
        order_id: request.orderId,
        status: request.status,
        student_alias: aliasOf(request.userId),
        student_email: emailOfId(request.userId),
        title: order ? orderTitle(order) : null,
        method: order?.method ?? null,
        charged_mxn: order?.chargedMxn ?? 0,
        paid_at: order?.paidAt ?? iso(now()),
        requested_at: request.requestedAt,
        request_reason: request.reason,
        is_exception: false,
        manual_review: false,
        review_reasons: [],
        payout: null,
        resolution_note: request.note,
        resolved_at: null,
        stripe_refund_id: null,
        transfer_reference: null,
        attempts: 0,
        order_status: order?.status ?? 'paid',
        days_since_paid: 2,
        watched_percent_at_request: 10,
        current_watched_percent: 10,
        files_downloaded: 0,
        current_eligible: true,
        current_reason: null,
        stale: false,
        refunding_since: null,
      };
    });
  };
  const resolveRefund = (caller: Caller | null, args: Record<string, unknown>) => {
    requireAdmin(caller);
    const request = refunds.find((row) => row.id === args.p_request);
    if (request?.status !== 'requested') return { ok: false, reason: 'not_pending' };
    request.status = args.p_decision === 'approve' ? 'approved' : 'rejected';
    request.note = String(args.p_note);
    return { ok: true };
  };

  // -- Carrito y cupones. El servidor decide los precios y los descuentos, el navegador solo manda ids y un código.
  // Cupones de la simulación (tipados aquí, no son de ningún producto real). PRUEBA10 descuenta un porcentaje fijo
  const CART_MAX_ITEMS = 10;
  const CART_COUPONS: Record<string, { percent: number } | { reason: string }> = {
    PRUEBA10: { percent: 10 },
    AGOTADO: { reason: 'exhausted' },
    VENCIDO: { reason: 'expired' },
  };
  const ownsProduct = (
    userId: string,
    product: { kind: string; targetId: string | null },
  ): boolean =>
    grants.some(
      (grant) =>
        grant.userId === userId &&
        isActive(grant) &&
        grant.scope === product.kind &&
        grant.targetId === product.targetId,
    );
  const cartQuote = (userId: string, ids: string[], code: string | null, useCredits = false) => {
    const oxxo = cartOxxoMaxMxn;
    const reject = (extra: Record<string, unknown>) => ({
      ok: false,
      oxxo_max_mxn: oxxo,
      ...extra,
    });
    if (ids.length === 0 || new Set(ids).size !== ids.length) return reject({ reason: 'invalid' });
    if (ids.length > CART_MAX_ITEMS)
      return reject({ reason: 'too_many_items', max_items: CART_MAX_ITEMS });
    for (const id of ids) {
      const product = productOf(id);
      if (!product?.visible || product.kind === 'plan')
        return reject({ reason: 'unavailable', product_id: id });
      if (!currentPrice(id)) return reject({ reason: 'no_price', product_id: id });
      if (ownsProduct(userId, product)) return reject({ reason: 'already_owned', product_id: id });
    }
    let coupon: { percent: number } | null = null;
    const clean = code?.trim().toUpperCase() ?? '';
    if (clean !== '') {
      const found = CART_COUPONS[clean];
      if (!found) return reject({ reason: 'coupon_invalid', coupon_reason: 'not_found' });
      if ('reason' in found)
        return reject({ reason: 'coupon_invalid', coupon_reason: found.reason });
      coupon = found;
    }
    const lines = ids.map((id) => {
      const product = productOf(id) as NonNullable<ReturnType<typeof productOf>>;
      const list = (currentPrice(id) as NonNullable<ReturnType<typeof currentPrice>>).amountMxn;
      const discount = coupon ? Math.round((list * coupon.percent) / 100) : 0;
      return {
        product_id: id,
        price_id: (currentPrice(id) as NonNullable<ReturnType<typeof currentPrice>>).id,
        title: productTitle(product) ?? '',
        kind: product.kind,
        list_mxn: list,
        discount_mxn: discount,
        charged_mxn: list - discount,
        credits_mxn: 0,
        list_cents: Math.round(list * 100),
        discount_cents: discount * 100,
        amount_cents: Math.round((list - discount) * 100),
      };
    });
    const sum = (pick: (line: (typeof lines)[number]) => number) =>
      lines.reduce((total, line) => total + pick(line), 0);
    // Sobre lo que queda después del cupón, con la misma cuenta que credit_split
    const balance = creditsMxn ?? 0;
    const minCharge = cartMinChargeMxn === null ? null : Math.round(cartMinChargeMxn * 100);
    const split = creditSplit({
      net: lines.map((line) => line.amount_cents),
      available: Math.round(balance * 100),
      share: creditShare,
      minLine: null,
      minCharge,
    });
    const net = sum((line) => line.amount_cents);
    const credits =
      creditsMxn === null
        ? {}
        : {
            credits: {
              available_mxn: balance,
              usable_mxn: split.total / 100,
              max_share_percent: creditShare,
              limited_by_min: split.limited,
              min_charge_mxn: cartMinChargeMxn,
            },
          };
    // Un total bajo el mínimo solo sigue si los créditos lo dejan en 0
    if (minCharge !== null && net < minCharge && !(useCredits && split.total === net)) {
      return reject({ reason: 'min_charge', min_charge_mxn: cartMinChargeMxn, ...credits });
    }
    const applied = useCredits ? split.total / 100 : 0;
    if (applied > 0) {
      lines.forEach((line, index) => {
        const use = split.use[index] ?? 0;
        line.credits_mxn = use / 100;
        line.amount_cents -= use;
        line.charged_mxn = line.amount_cents / 100;
      });
    }
    return {
      ok: true,
      lines,
      credits_total_mxn: applied,
      ...credits,
      list_total_mxn: sum((l) => l.list_mxn),
      discount_total_mxn: sum((l) => l.discount_mxn),
      charged_total_mxn: sum((l) => l.charged_mxn),
      amount_cents: sum((l) => l.amount_cents),
      coupon_id: coupon ? randomUUID() : null,
      coupon_code: coupon ? clean : null,
      oxxo_max_mxn: oxxo,
    };
  };
  const quoteCourseCart = (caller: Caller, args: Record<string, unknown>) =>
    cartQuote(
      caller.userId,
      Array.isArray(args.p_products) ? args.p_products.map(String) : [],
      typeof args.p_coupon === 'string' ? args.p_coupon : null,
      args.p_use_credits === true,
    );
  const checkoutStatusOf = (checkout: CartCheckout): 'pending' | 'paid' | 'failed' => {
    const mine = orders.filter((order) => checkout.orderIds.includes(order.id));
    if (mine.length > 0 && mine.every((order) => order.status === 'paid')) return 'paid';
    if (mine.some((order) => order.status === 'failed')) return 'failed';
    return 'pending';
  };
  const myCheckoutStatus = (caller: Caller, args: Record<string, unknown>) => {
    const checkout = checkouts.find(
      (row) => row.id === args.p_checkout && row.userId === caller.userId,
    );
    if (!checkout) return [];
    const mine = orders.filter((order) => checkout.orderIds.includes(order.id));
    return [
      {
        id: checkout.id,
        status: checkoutStatusOf(checkout),
        method: checkout.method,
        list_total_mxn: mine.reduce((total, order) => total + order.listPriceMxn, 0),
        discount_total_mxn: mine.reduce(
          (total, order) => total + order.listPriceMxn - order.chargedMxn - (order.creditsMxn ?? 0),
          0,
        ),
        charged_total_mxn: mine.reduce((total, order) => total + order.chargedMxn, 0),
        coupon_code: checkout.couponCode,
        paid_at: mine.every((order) => order.paidAt) ? (mine[0]?.paidAt ?? null) : null,
        expires_at: mine[0]?.expiresAt ?? null,
        items: mine.map((order) => ({
          order_id: order.id,
          product_id: order.productId,
          title: orderTitle(order),
          status: order.status,
          charged_mxn: order.chargedMxn,
          discount_mxn: order.listPriceMxn - order.chargedMxn - (order.creditsMxn ?? 0),
          credits_mxn: order.creditsMxn ?? 0,
          has_access: orderAccess(order),
        })),
      },
    ];
  };
  // Como my_checkouts. Una compra ya cancelada sale cancelada, y nace en el mismo instante que sus órdenes
  const myCheckouts = (caller: Caller) =>
    checkouts
      .filter((checkout) => checkout.userId === caller.userId)
      .map((checkout) => {
        const mine = orders.filter((order) => checkout.orderIds.includes(order.id));
        const canceled = mine.length > 0 && mine.every((order) => order.status === 'canceled');
        return {
          id: checkout.id,
          status: canceled ? 'canceled' : checkoutStatusOf(checkout),
          method: checkout.method,
          charged_total_mxn: mine.reduce((total, order) => total + order.chargedMxn, 0),
          discount_total_mxn: 0,
          item_count: mine.length,
          created_at: mine[0]?.createdAt ?? iso(now()),
          paid_at: mine[0]?.paidAt ?? null,
        };
      });

  // -- Despacho de RPC
  type Handler = (caller: Caller | null, args: Record<string, unknown>) => unknown;
  const student =
    (fn: (caller: Caller, args: Record<string, unknown>) => unknown): Handler =>
    (caller, args) =>
      fn(requireUser(caller), args);
  const rpcs: Record<string, Handler> = {
    my_access: student((caller) => myAccess(caller)),
    my_course_lessons: student((caller) => myCourseLessons(caller)),
    my_lesson_progress: student((caller) => myLessonProgress(caller)),
    set_lesson_seen: student(setLessonSeen),
    my_orders: student((caller) => myOrders(caller)),
    my_order_status: student(myOrderStatus),
    // El servidor simulado no guarda enlaces a fichas de pago. La pantalla dice entonces dónde están los datos
    my_payment_instructions: student(() => []),
    quote_course_cart: student(quoteCourseCart),
    my_checkout_status: student(myCheckoutStatus),
    my_checkouts: student((caller) => myCheckouts(caller)),
    // El servidor simulado cobra sin billetera. Mis compras dice entonces la forma de pago de la compra
    my_purchase_wallets: student(() => []),
    // Ningún alumno de estas pruebas es promotor. Sin esta respuesta el menú dice solo Invitar y no ofrece créditos
    my_commissions: student(() => ({ promoter: false })),
    my_credits: student(() =>
      creditsMxn === null
        ? { enabled: false }
        : {
            enabled: true,
            rules: {
              percent: 10,
              available_after_days: 7,
              expires_months: 12,
              max_share_percent: creditShare,
              with_coupon: true,
            },
            summary: {
              available_mxn: creditsMxn,
              pending_mxn: 25,
              next_expiry_on: creditsMxn > 0 ? '2027-12-20' : null,
              next_expiry_mxn: creditsMxn > 0 ? creditsMxn : null,
            },
            total: 2,
            rows: [
              {
                kind: 'earn',
                amount_mxn: 25,
                status: 'pending',
                created_on: '2027-01-18',
                available_on: '2027-01-25',
                expires_on: '2028-01-25',
              },
              {
                kind: 'earn',
                amount_mxn: creditsMxn,
                status: 'available',
                created_on: '2026-12-13',
                available_on: '2026-12-20',
                expires_on: '2027-12-20',
              },
            ],
          },
    ),
    my_course_refunds: student((caller) => myCourseRefunds(caller)),
    request_course_refund: student(requestCourseRefund),
    lesson_materials: student(lessonMaterials),
    lesson_quizzes: student(lessonQuizzes),
    quiz_for_attempt: student(quizForAttempt),
    submit_quiz_attempt: student(submitQuizAttempt),
    quiz_overview: student(quizOverview),
    my_quiz_grades: student(myQuizGrades),
    partial_exam_blocks: student(partialExamBlocks),
    my_partial_exams: student(myPartialExams),
    start_partial_exam: student(startPartialExam),
    submit_partial_exam: student(submitPartialExam),
    my_referral_link: student((caller) => myReferralLink(caller)),
    claim_attribution: student(() => 'alone'),
    // Registro anticipado de los cursos próximos. Sin la bandera courseWaitlist prendida el servidor no devuelve ninguno
    public_upcoming_courses: () => [],
    admin_find_student: findStudent,
    admin_user_access: userAccess,
    admin_give_course_access: giveCourseAccess,
    admin_revoke_course_access: revokeCourseAccess,
    admin_list_orders: adminOrders,
    admin_search_orders: adminSearchOrders,
    admin_order_detail: adminOrderDetail,
    admin_list_order_incidents: (caller) => {
      requireAdmin(caller);
      return [];
    },
    // Las herramientas de la apertura (20270122000005_opening_tools.sql) que Personas y Configuración leen al abrirse.
    // Vacías, para que los paneles se vean como siempre. El aviso general apagado lo contesta el servidor base
    admin_accounts_without_password: (caller) => {
      requireAdmin(caller);
      return [];
    },
    admin_person_sign_in: (caller) => {
      requireAdmin(caller);
      return { has_password: true, last_sign_in_at: null };
    },
    admin_site_notice: (caller) => {
      requireAdmin(caller);
      return { enabled: false, text: '', tone: 'notice', updated_at: null };
    },
    admin_list_products: (caller) => adminProducts(requireAdmin(caller)),
    admin_price_history: priceHistory,
    admin_create_product: createProduct,
    admin_update_product: updateProduct,
    admin_set_product_price: setProductPrice,
    admin_list_instructors: (caller) => adminInstructors(requireAdmin(caller)),
    admin_list_subjects: (caller) => adminSubjects(requireAdmin(caller)),
    admin_set_instructor_role: setInstructorRole,
    admin_assign_subject_instructor: assignSubjectInstructor,
    admin_list_alerts: adminAlerts,
    admin_attend_alert: attendAlert,
    admin_list_attribution: (caller) => {
      requireAdmin(caller);
      return [];
    },
    admin_list_promoters: (caller) => adminPromoters(requireAdmin(caller)),
    admin_set_promoter: setPromoter,
    admin_revoke_promoter: revokePromoter,
    // Todavía nadie ha vendido, así que cada promotor sale en ceros y no hay pagos del mes
    admin_list_commission_balances: (caller) =>
      adminPromoters(requireAdmin(caller)).map((row) => ({
        promoter_id: row.user_id,
        alias: row.alias,
        email: row.email,
        active: row.revoked_at === null,
        direct_pct: row.direct_pct,
        second_pct: row.second_pct,
        available_mxn: 0,
        pending_mxn: 0,
        paid_mxn: 0,
        balance_mxn: 0,
      })),
    admin_list_commission_cuts: (caller) => {
      requireAdmin(caller);
      return [];
    },
    admin_list_credit_balances: (caller) => {
      requireAdmin(caller);
      return [];
    },
    admin_list_commission_skips: (caller) => {
      requireAdmin(caller);
      return [];
    },
    admin_list_waitlist: (caller) => {
      requireAdmin(caller);
      return [];
    },
    admin_waitlist_counts: (caller) => {
      requireAdmin(caller);
      return { total: 0, byInterest: {}, byStage: {} };
    },
    admin_person_log: adminPersonLog,
    admin_course_refund_queue: (caller) => refundQueue(requireAdmin(caller)),
    admin_resolve_course_refund: resolveRefund,
    admin_money_incidents: (caller) => {
      requireAdmin(caller);
      return [];
    },
    admin_find_course_orders: (caller) => {
      requireAdmin(caller);
      return [];
    },
  };

  // -- Funciones de borde
  const checkout = (caller: Caller | null, body: Record<string, unknown>) => {
    const user = requireUser(caller);
    const productId = String(body.productId);
    const method = body.method as OrderMethod;
    if (!['card', 'oxxo', 'spei'].includes(method)) {
      throw new RpcFailure(400, { error: 'invalid' });
    }
    const forced = checkoutOverride?.(productId, method);
    if (forced) throw new RpcFailure(forced.status, forced.body);
    const product = productOf(productId);
    if (!product?.visible) throw new RpcFailure(400, { error: 'unavailable' });
    if (!currentPrice(productId)) throw new RpcFailure(400, { error: 'no_price' });
    const target = product.targetId;
    const owned = grants.some(
      (grant) =>
        grant.userId === user.userId &&
        isActive(grant) &&
        grant.scope === product.kind &&
        grant.targetId === target,
    );
    if (owned) throw new RpcFailure(409, { error: 'already_owned' });
    const order = addOrder(user.userId, { productId, status: 'pending', method });
    order.createdAt = iso(now());
    if (method === 'card') {
      return {
        status: 'open',
        orderId: order.id,
        url: `https://checkout.stripe.com/c/pay/cs_test_simulada_${order.id}`,
      };
    }
    return { status: 'pending_payment', orderId: order.id, method };
  };

  const cartCheckout = (caller: Caller | null, body: Record<string, unknown>) => {
    const user = requireUser(caller);
    const method = body.method as OrderMethod;
    if (!['card', 'oxxo', 'spei', 'mercadopago'].includes(method))
      throw new RpcFailure(400, { error: 'invalid' });
    const ids = Array.isArray(body.productIds) ? body.productIds.map(String) : [];
    const quote = cartQuote(
      user.userId,
      ids,
      typeof body.couponCode === 'string' ? body.couponCode : null,
      body.useCredits === true,
    ) as Record<string, unknown> & { ok: boolean };
    if (!quote.ok) {
      const reason = String(quote.reason);
      const status =
        reason === 'coupon_invalid'
          ? 422
          : reason === 'invalid' || reason === 'too_many_items'
            ? 400
            : reason === 'unavailable'
              ? 404
              : 409;
      throw new RpcFailure(status, {
        error: reason,
        ...(quote.product_id ? { productId: quote.product_id } : {}),
        ...(quote.coupon_reason ? { couponReason: quote.coupon_reason } : {}),
      });
    }
    if (body.expectedTotalCents !== quote.amount_cents) {
      throw new RpcFailure(409, { error: 'price_changed', amountCents: quote.amount_cents });
    }
    if (
      method === 'oxxo' &&
      cartOxxoMaxMxn !== null &&
      Number(quote.charged_total_mxn) > cartOxxoMaxMxn
    ) {
      throw new RpcFailure(409, { error: 'method_limit' });
    }
    // Como el servidor. Una compra en espera con alguno de estos cursos se cancela y se reemplaza. Si espera una ficha
    // sin pagar, solo cuando el alumno la descarta
    for (const previous of checkouts.filter((row) => row.userId === user.userId)) {
      const mine = orders.filter((order) => previous.orderIds.includes(order.id));
      const blocks = mine.some(
        (order) => order.status === 'pending' && ids.includes(order.productId),
      );
      if (!blocks) continue;
      if (previous.voucher && body.discardCheckoutId !== previous.id) {
        throw new RpcFailure(409, {
          error: 'pending_overlap',
          checkoutId: previous.id,
          voucher: true,
        });
      }
      for (const order of mine) order.status = 'canceled';
    }
    const checkoutId = randomUUID();
    const orderIds = (
      quote.lines as { product_id: string; charged_mxn: number; credits_mxn: number }[]
    ).map((line) => {
      const order = addOrder(user.userId, {
        productId: line.product_id,
        status: 'pending',
        method,
      });
      order.chargedMxn = line.charged_mxn;
      order.creditsMxn = line.credits_mxn;
      order.createdAt = iso(now());
      return order.id;
    });
    checkouts.push({
      id: checkoutId,
      userId: user.userId,
      orderIds,
      method,
      couponCode: (quote.coupon_code as string | null) ?? null,
    });
    // El cupón y los créditos cubrieron todo. Como el servidor, queda pagada con su acceso y no se abre ninguna pasarela
    if (quote.amount_cents === 0) {
      for (const order of orders.filter((row) => orderIds.includes(row.id))) payOrder(order);
      creditsMxn = (creditsMxn ?? 0) - Number(quote.credits_total_mxn);
      return { status: 'paid', checkoutId };
    }
    if (method === 'card') {
      return {
        status: 'open',
        checkoutId,
        url: `https://checkout.stripe.com/c/pay/cs_test_simulada_${checkoutId}`,
      };
    }
    if (method === 'mercadopago') {
      return {
        status: 'open',
        checkoutId,
        url: `https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=simulada-${checkoutId}`,
      };
    }
    return { status: 'pending_payment', checkoutId, method };
  };

  const lessonPlayback = (caller: Caller | null, body: Record<string, unknown>) => {
    const user = requireUser(caller);
    const lesson = lessonOf(String(body.lessonId));
    if (!lesson || !hasAccess(user.userId, lesson))
      throw new RpcFailure(403, { error: 'no_access' });
    if (youtubeLessons.has(lesson.id)) {
      return {
        mode: 'youtube',
        embedUrl:
          'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&iv_load_policy=3',
        expiresAt: null,
        part: 1,
        parts: [{ part: 1, title: lesson.title, durationSeconds: lesson.durationSeconds }],
        durationSeconds: lesson.durationSeconds,
        watermark: { email: user.email, code: 'PRUEBA' },
        resumeSeconds: 0,
        // El video de respaldo también avisa su avance, igual que el servidor de verdad
        progressTracking: true,
        fallback: true,
        staff: false,
      };
    }
    return {
      mode: 'bunny',
      embedUrl: `https://player.mediadelivery.net/embed/000000/${lesson.id}`,
      expiresAt: iso(now() + 3600_000),
      part: 1,
      parts: [{ part: 1, title: lesson.title, durationSeconds: lesson.durationSeconds }],
      durationSeconds: lesson.durationSeconds,
      watermark: { email: user.email, code: 'PRUEBA' },
      resumeSeconds: 0,
      progressTracking: true,
      fallback: false,
      staff: false,
    };
  };
  const lessonProgress = (caller: Caller | null, body: Record<string, unknown>) => {
    const user = requireUser(caller);
    const key = `${user.userId}:${String(body.lessonId)}`;
    watched.set(key, (watched.get(key) ?? 0) + Number(body.delta ?? 0));
    watchedAt.set(key, iso(now()));
    return { ok: true };
  };
  const lessonFile = (caller: Caller | null, body: Record<string, unknown>) => {
    const user = requireUser(caller);
    const lesson = world.lessons.find((row) => row.materials.some((m) => m.id === body.asset));
    if (!lesson || !hasAccess(user.userId, lesson))
      throw new RpcFailure(403, { error: 'no_access' });
    return {
      url: `${FAKE_SUPABASE_URL}/storage/v1/object/sign/lesson-files/prueba/${String(body.asset)}.pdf?token=simulado`,
    };
  };
  const functions: Record<string, Handler> = {
    'create-course-checkout': checkout,
    'create-cart-checkout': cartCheckout,
    'lesson-playback': lessonPlayback,
    'lesson-progress': lessonProgress,
    'lesson-file': lessonFile,
  };

  // -- Tablas de la vitrina, con los filtros eq y las columnas de select
  const tables: Record<string, () => Record<string, unknown>[]> = {
    subjects: () =>
      world.subjects.map((s) => ({
        id: s.id,
        slug: s.slug,
        title: s.title,
        description: s.description,
        position: s.position,
        status: s.status,
        instructor_id: s.instructorId,
      })),
    blocks: () =>
      world.blocks.map((b) => ({
        id: b.id,
        subject_id: b.subjectId,
        slug: b.slug,
        title: b.title,
        description: b.description,
        position: b.position,
        status: b.status,
      })),
    lessons: () =>
      world.lessons.map((l) => ({
        id: l.id,
        block_id: l.blockId,
        title: l.title,
        description: l.description,
        duration_seconds: l.durationSeconds,
        position: l.position,
        is_free_sample: l.isFreeSample,
        status: l.status,
      })),
    products: () =>
      world.products.map((p) => ({
        id: p.id,
        kind: p.kind,
        lesson_id: p.kind === 'lesson' ? p.targetId : null,
        block_id: p.kind === 'block' ? p.targetId : null,
        subject_id: p.kind === 'subject' ? p.targetId : null,
        access_months: p.accessMonths,
        visible: p.visible,
      })),
    current_product_prices: () =>
      world.products.flatMap((p) => {
        const price = currentPrice(p.id);
        return price
          ? [
              {
                id: price.id,
                product_id: p.id,
                amount_mxn: price.amountMxn,
                billing: price.billing,
                stripe_price_id: null,
                valid_from: price.validFrom,
              },
            ]
          : [];
      }),
  };

  const serveTable = (name: string, request: Request, url: URL) => {
    const source = tables[name];
    if (!source) return undefined;
    let rows = source();
    for (const [key, value] of url.searchParams) {
      if (key === 'select' || key === 'order' || key === 'limit') continue;
      const match = /^eq\.(.*)$/.exec(value);
      if (match) rows = rows.filter((row) => String(row[key]) === match[1]);
    }
    const order = url.searchParams.get('order');
    if (order) {
      const [column, direction] = order.split('.');
      if (column) {
        rows = [...rows].sort((a, b) => {
          const left = a[column] as number | string;
          const right = b[column] as number | string;
          const result = left < right ? -1 : left > right ? 1 : 0;
          return direction === 'desc' ? -result : result;
        });
      }
    }
    const select = url.searchParams.get('select') ?? '*';
    if (select !== '*') {
      const columns = select.split(',').map((column) => column.trim());
      rows = rows.map((row) => Object.fromEntries(columns.map((column) => [column, row[column]])));
    }
    if ((request.headers().accept ?? '').includes('pgrst.object')) {
      return rows.length === 1
        ? { status: 200, body: rows[0] }
        : {
            status: 406,
            body: { code: 'PGRST116', message: 'JSON object requested', details: null, hint: null },
          };
    }
    return { status: 200, body: rows };
  };

  const fulfillJson = async (
    route: Route,
    request: Request,
    status: number,
    body: unknown,
  ): Promise<void> => {
    await route.fulfill({
      status,
      headers: CORS(request),
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  };

  const NAMES_FOR_FAILURE = new Set([...Object.keys(rpcs), ...Object.keys(functions)]);

  await context.route(`${FAKE_SUPABASE_URL}/**`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fallback();
      return;
    }
    const url = new URL(request.url());
    const path = url.pathname;
    let body: unknown;
    try {
      body = request.postDataJSON();
    } catch {
      body = null;
    }
    const args = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;

    // El objeto firmado de un archivo, sin sesión y con la dirección que dio lesson-file
    if (path.startsWith('/storage/v1/object/sign/lesson-files/') && request.method() === 'GET') {
      calls.push({ kind: 'storage', name: path, body: null });
      await route.fulfill({
        status: 200,
        headers: CORS(request),
        contentType: 'application/pdf',
        body: '%PDF-1.4\n% archivo de prueba\n%%EOF\n',
      });
      return;
    }

    const rpcName = path.startsWith('/rest/v1/rpc/') ? path.slice('/rest/v1/rpc/'.length) : null;
    const fnName = path.startsWith('/functions/v1/') ? path.slice('/functions/v1/'.length) : null;
    const tableName =
      path.startsWith('/rest/v1/') && !rpcName && request.method() === 'GET'
        ? path.slice('/rest/v1/'.length)
        : null;

    if (tableName && tables[tableName]) {
      calls.push({ kind: 'table', name: tableName, body: Object.fromEntries(url.searchParams) });
      const reply = serveTable(tableName, request, url);
      if (reply) {
        await fulfillJson(route, request, reply.status, reply.body);
        return;
      }
    }

    const name = rpcName ?? fnName;
    if (name && NAMES_FOR_FAILURE.has(name)) {
      const handler = rpcName ? rpcs[name] : functions[name];
      if (!handler) {
        await route.fallback();
        return;
      }
      calls.push({ kind: rpcName ? 'rpc' : 'function', name, body });
      const injected = failures.get(name);
      if (injected) {
        failures.delete(name);
        await fulfillJson(route, request, injected.status, injected.body);
        return;
      }
      try {
        const caller = callerOf(request);
        const result = handler(caller, args);
        await fulfillJson(route, request, 200, result === undefined ? null : result);
      } catch (error) {
        if (error instanceof RpcFailure) {
          await fulfillJson(route, request, error.status, error.body);
          return;
        }
        throw error;
      }
      return;
    }
    await route.fallback();
  });

  // El reproductor de YouTube, simulado. Al recibir listening contesta con el minuto 12 de 1200, como su widget
  await context.route('https://www.youtube-nocookie.com/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body:
        '<!doctype html><html lang="es"><body><p>YouTube simulado</p><script>' +
        "window.addEventListener('message',function(e){var d;try{d=JSON.parse(e.data)}catch(_){return}" +
        "if(d&&d.event==='listening'){parent.postMessage(JSON.stringify({event:'infoDelivery',id:d.id,channel:'widget'," +
        "info:{currentTime:12,duration:1200,playerState:1}}),'*')}});" +
        '</script></body></html>',
    });
  });
  // El reproductor de Bunny, simulado. Una página mínima que avisa que está lista, como player.js
  await context.route('https://player.mediadelivery.net/**', async (route) => {
    calls.push({ kind: 'function', name: 'player', body: route.request().url() });
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body:
        '<!doctype html><html lang="es"><body><p>Reproductor simulado</p><script>' +
        "var send=function(p){parent.postMessage(JSON.stringify(Object.assign({context:'player.js',version:'0.0.11'},p)),'*')};" +
        "send({event:'ready'});" +
        "window.addEventListener('message',function(e){var d;try{d=JSON.parse(e.data)}catch(_){return}" +
        "if(d&&d.method==='addEventListener'&&d.value==='timeupdate'){" +
        "for(var s=0;s<=16;s++){send({event:'timeupdate',value:{seconds:s,duration:1200},listener:'timeupdate'})}" +
        "send({event:'ended'})}});" +
        '</script></body></html>',
    });
  });
  // La página de Mercado Pago, simulada. Nunca se sale a Mercado Pago
  await context.route('https://www.mercadopago.com.mx/**', async (route) => {
    calls.push({ kind: 'function', name: 'mercadopago-checkout', body: route.request().url() });
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html lang="es"><head><title>Mercado Pago simulado</title></head><body><h1>Mercado Pago simulado</h1></body></html>',
    });
  });
  // La página de pago de Stripe, simulada. Nunca se sale a Stripe
  await context.route('https://checkout.stripe.com/**', async (route) => {
    calls.push({ kind: 'function', name: 'stripe-checkout', body: route.request().url() });
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html lang="es"><head><title>Pago simulado</title></head><body><h1>Pago simulado</h1></body></html>',
    });
  });

  return {
    world,
    grants,
    orders,
    checkouts,
    setOxxoMax: (mxn) => {
      cartOxxoMaxMxn = mxn;
    },
    setCredits: (mxn) => {
      creditsMxn = mxn;
    },
    setCreditRules: (rules) => {
      if (rules.maxSharePercent !== undefined) creditShare = rules.maxSharePercent;
      if (rules.minChargeMxn !== undefined) cartMinChargeMxn = rules.minChargeMxn;
    },
    refunds,
    alerts,
    promoters,
    personLog,
    calls,
    callsTo: (kind, name) => calls.filter((call) => call.kind === kind && call.name === name),
    grantAccess(email, input) {
      remember(email);
      return addGrant(userIdOf(email), input);
    },
    createOrder(email, input) {
      remember(email);
      return addOrder(userIdOf(email), input);
    },
    setOrderStatus(orderId, status) {
      const order = orders.find((row) => row.id === orderId);
      if (!order) throw new Error(`No hay una orden ${orderId}`);
      if (status === 'paid') payOrder(order);
      else order.status = status;
    },
    useYoutube(lessonId) {
      youtubeLessons.add(lessonId);
    },
    useBunny(lessonId) {
      youtubeLessons.delete(lessonId);
    },
    setWatched(email, lessonId, seconds) {
      watched.set(`${userIdOf(email)}:${lessonId}`, seconds);
    },
    setPrice(productId, amountMxn) {
      world.prices.push({
        id: randomUUID(),
        productId,
        amountMxn,
        billing: 'one_time',
        validFrom: iso(now()),
      });
    },
    failNext(name, failure) {
      failures.set(name, failure);
    },
    get checkoutOverride() {
      return checkoutOverride;
    },
    set checkoutOverride(value) {
      checkoutOverride = value;
    },
    know: remember,
    progressCalls: () =>
      calls.filter((call) => call.kind === 'function' && call.name === 'lesson-progress'),
  };
}

/** Una alerta de prueba para el panel de avisos */
export function pushAlert(
  server: CourseServer,
  kind: string,
  detail: Record<string, unknown> = {},
): AlertRow {
  const alert: AlertRow = {
    id: server.alerts.length + 101,
    kind,
    userId: null,
    detail,
    createdAt: new Date().toISOString(),
    resolvedAt: null,
  };
  server.alerts.push(alert);
  return alert;
}
