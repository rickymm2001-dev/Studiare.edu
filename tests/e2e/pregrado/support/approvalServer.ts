// Servidor simulado de la aprobación de cursos, las clases de muestra y los precios en borrador, para las pruebas de
// punta a punta. Trabaja sobre el mismo mundo del servidor de cursos y contesta solo sus funciones. Cuando un instructor
// publica algo que nunca se ha aprobado, instr_set_status lo deja pendiente y lo demás sigue al servidor de contenido
// (route.fallback). Todo es de prueba
import type { BrowserContext, Request } from '@playwright/test';
import type { FakeSupabaseServer } from '../../support/fakeSupabase';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import type { CourseServer } from './courseServer';
import type { CatalogStatus } from './courseWorld';

export type NodeKind = 'subject' | 'block' | 'lesson';
/** Los tres estados del mundo y el que agrega la aprobación */
export type NodeStatus = CatalogStatus | 'pending';

export interface FakeDraftRow {
  key: string;
  amount: number | null;
  months: number | null;
}

export interface ApprovalCall {
  name: string;
  args: Record<string, unknown>;
}

export interface ApprovalServer {
  calls: ApprovalCall[];
  callsTo: (name: string) => ApprovalCall[];
  /** Los precios en borrador por curso, como los guardó el admin */
  drafts: Map<string, { rows: FakeDraftRow[]; saved_at: string }>;
  statusOf: (kind: NodeKind, id: string) => NodeStatus;
  /** Deja algo enviado a aprobación, como si un instructor lo acabara de mandar y nunca se hubiera publicado */
  submit: (kind: NodeKind, id: string) => void;
}

interface Node {
  id: string;
  status: NodeStatus;
}

const NAMES = new Set([
  'admin_approve_course_node',
  'admin_pending_counts',
  'admin_set_free_sample',
  'admin_read_price_draft',
  'admin_save_price_draft',
  'admin_clear_price_draft',
]);

const cors = (request: Request): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  vary: 'origin',
});

class Refusal extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
const invalid = (message: string) => new Refusal('22023', message);

/** El correo del token. El servidor de nube ya revisó que la sesión exista */
function emailOf(request: Request): string {
  const part = (request.headers().authorization ?? '').replace(/^Bearer\s+/i, '').split('.')[1];
  if (!part) return '';
  try {
    const payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as {
      email?: string;
    };
    return payload.email ?? '';
  } catch {
    return '';
  }
}

/** Se instala después del servidor de cursos y del de contenido. Playwright atiende primero la última ruta registrada */
export async function installApprovalServer(
  context: BrowserContext,
  cloud: FakeSupabaseServer,
  courses: CourseServer,
): Promise<ApprovalServer> {
  const { world } = courses;
  const calls: ApprovalCall[] = [];
  const drafts: ApprovalServer['drafts'] = new Map();

  const rowsOf = (kind: unknown): Node[] =>
    kind === 'subject'
      ? world.subjects
      : kind === 'block'
        ? world.blocks
        : kind === 'lesson'
          ? world.lessons
          : [];
  const nodeOf = (kind: unknown, id: unknown): Node => {
    const row = rowsOf(kind).find((one) => one.id === id);
    if (!row) throw invalid('Eso ya no existe');
    return row;
  };
  const statusOf = (kind: NodeKind, id: string) => nodeOf(kind, id).status;
  // Lo que el mundo ya trae publicado o escondido cuenta como aprobado, igual que en la migración
  const approved = new Set(
    [...world.subjects, ...world.blocks, ...world.lessons]
      .filter((row) => row.status !== 'draft')
      .map((row) => row.id),
  );
  const publish = (row: Node) => {
    row.status = 'published';
    approved.add(row.id);
  };

  const blocksIn = (subjectId: string) =>
    world.blocks.filter((block) => block.subjectId === subjectId);
  const lessonsIn = (kind: NodeKind, id: string) => {
    if (kind === 'lesson') return world.lessons.filter((lesson) => lesson.id === id);
    const blocks = new Set(kind === 'block' ? [id] : blocksIn(id).map((block) => block.id));
    return world.lessons.filter((lesson) => blocks.has(lesson.blockId));
  };
  const subjectIdOf = (kind: NodeKind, id: string): string => {
    if (kind === 'subject') return id;
    const blockId =
      kind === 'block' ? id : world.lessons.find((lesson) => lesson.id === id)?.blockId;
    const subjectId = world.blocks.find((block) => block.id === blockId)?.subjectId;
    if (!subjectId) throw invalid('Eso ya no existe');
    return subjectId;
  };
  const hasPrice = (lessonId: string) => {
    const now = new Date().toISOString();
    return world.products.some(
      (product) =>
        product.kind === 'lesson' &&
        product.targetId === lessonId &&
        world.prices.some(
          (price) =>
            price.productId === product.id &&
            price.billing === 'one_time' &&
            price.validFrom <= now,
        ),
    );
  };
  const isPending = (row: Node) => row.status === 'pending';
  const neverOut = (row: Node) => row.status === 'draft' || row.status === 'pending';

  const approve = (kind: NodeKind, id: string) => {
    const before = statusOf(kind, id);
    const subjectId = subjectIdOf(kind, id);
    const asked = lessonsIn(kind, id).filter(isPending);
    const ready = asked.filter((lesson) => lesson.isFreeSample || hasPrice(lesson.id));
    const missing = asked
      .filter((lesson) => !ready.includes(lesson))
      .map((lesson) => ({ lesson_id: lesson.id, title: lesson.title }));
    if (ready.length === 0 && missing.length > 0) return { approved: 0, missing_price: missing };
    ready.forEach(publish);
    const isLive = (lesson: Node) => lesson.status === 'published';
    const blocks = blocksIn(subjectId).filter((block) => {
      const own = lessonsIn('block', block.id);
      const wanted = kind === 'subject' || (kind === 'block' && block.id === id);
      return (
        (neverOut(block) && own.some((lesson) => ready.includes(lesson))) ||
        (isPending(block) && wanted && own.some(isLive))
      );
    });
    blocks.forEach(publish);
    const subject = nodeOf('subject', subjectId);
    const opensSubject =
      neverOut(subject) &&
      (ready.length > 0 || blocks.length > 0 || (kind === 'subject' && isPending(subject))) &&
      blocksIn(subjectId).some(
        (block) => block.status === 'published' && lessonsIn('block', block.id).some(isLive),
      );
    if (opensSubject) publish(subject);
    if (ready.length === 0 && blocks.length === 0 && !opensSubject) {
      if (before === 'draft')
        throw invalid('Todavía es un borrador. Se aprueba cuando el instructor lo envía');
      if (before === 'pending')
        throw invalid('No tiene clases enviadas a aprobación, así que no hay nada que publicar');
    }
    return { approved: ready.length, missing_price: missing };
  };

  const handlers: Record<string, (args: Record<string, unknown>) => unknown> = {
    admin_approve_course_node: (args) => approve(args.p_kind as NodeKind, String(args.p_id)),
    admin_pending_counts: () => ({
      lessons: world.lessons.filter(isPending).length,
      subjects: world.subjects.filter(
        (subject) =>
          isPending(subject) ||
          blocksIn(subject.id).some(isPending) ||
          lessonsIn('subject', subject.id).some(isPending),
      ).length,
    }),
    admin_set_free_sample: (args) => {
      nodeOf(args.p_kind, args.p_id);
      const on = args.p_on === true;
      const changed = lessonsIn(args.p_kind as NodeKind, String(args.p_id)).filter(
        (lesson) => lesson.isFreeSample !== on,
      );
      for (const lesson of changed) lesson.isFreeSample = on;
      return changed.length;
    },
    admin_read_price_draft: (args) => drafts.get(String(args.p_subject)) ?? null,
    admin_save_price_draft: (args) => {
      nodeOf('subject', args.p_subject);
      drafts.set(String(args.p_subject), {
        rows: args.p_rows as FakeDraftRow[],
        saved_at: new Date().toISOString(),
      });
      return null;
    },
    admin_clear_price_draft: (args) => {
      drafts.delete(String(args.p_subject));
      return null;
    },
  };

  await context.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    const isSubmit = name === 'instr_set_status';
    if (request.method() !== 'POST' || (!isSubmit && !NAMES.has(name))) {
      await route.fallback();
      return;
    }
    const headers = { ...cors(request), 'content-type': 'application/json' };
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, headers, body: JSON.stringify(body) });
    const role = cloud.userByEmail(emailOf(request))?.role;
    const isAdmin = role === 'admin' || role === 'owner';
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;

    if (isSubmit) {
      const row = rowsOf(args.p_kind).find((one) => one.id === args.p_id);
      if (!row || args.p_status !== 'published') {
        await route.fallback();
        return;
      }
      if (isAdmin || approved.has(row.id)) {
        approved.add(row.id);
        await route.fallback();
        return;
      }
      calls.push({ name, args });
      row.status = 'pending';
      await json('pending');
      return;
    }

    calls.push({ name, args });
    if (!isAdmin) {
      const body = { code: '42501', message: 'aprobación simulada', details: null, hint: null };
      await json(body, 403);
      return;
    }
    try {
      await json(handlers[name]?.(args) ?? null);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      await json({ code: error.code, message: error.message, details: null, hint: null }, 400);
    }
  });

  return {
    calls,
    callsTo: (name) => calls.filter((call) => call.name === name),
    drafts,
    statusOf,
    submit: (kind, id) => {
      nodeOf(kind, id).status = 'pending';
      approved.delete(id);
    },
  };
}
