// Carga de alumnos (8.3, paso 6) y comparación contra el servidor (paso 5, "contra el real").
// Este módulo habla con el servidor solo a través de ImportClient, que las pruebas reemplazan por un cliente
// simulado. El cliente real usa la llave de servicio que pone Ricardo y que ninguna sesión lee ni pide.
//
// Idempotencia. Cada cuenta se busca por correo antes de crearla, y los accesos los da la función del
// servidor import_student_access, que no repite un acceso de migración que ya existe, ni siquiera quitado.
// Correr la carga dos veces, o retomarla después de un corte, no duplica nada.
// Una cuenta que ya existe sin correo confirmado, o borrada, no recibe accesos. Se cuenta aparte, porque dar
// acceso a un correo que nadie confirmó lo deja a quien lo registre primero.
// Atribución. Toda cuenta que se carga, con compras o sin ellas, pasa por mark_arrived_alone con la razón migration
// antes de que entre (20261218000001_attribution.sql). Así ningún enlace de promotor la alcanza y Administración no
// la cuenta como alumno nuevo (admin_new_students). Una cuenta sin compras no tiene otra marca de que viene del sitio
// anterior. Si ya tenía su atribución, no cambia, porque se escribe una sola vez.
// No envía ningún correo. El correo de migración es otro bloque (M3) y otra compuerta.
//
// Privacidad. Los errores se resumen con un código, nunca con el mensaje del servidor, que puede citar el correo
import { allKeys, type ImportPlan } from './plan.ts';
import { ImportError } from './schema.ts';

export type GrantState = 'granted' | 'existing';

export interface ExistingUser {
  id: string;
  /** El correo de la cuenta ya se confirmó */
  confirmed: boolean;
  /** La cuenta está borrada (borrado suave) */
  deleted: boolean;
}

export interface ImportClient {
  /** Cuentas que ya existen, por correo normalizado */
  findUsers(emails: readonly string[]): Promise<Map<string, ExistingUser>>;
  /** De las llaves pedidas, las que existen en el catálogo (legacy_key) */
  knownKeys(keys: readonly string[]): Promise<Set<string>>;
  /** Llaves de las clases de cada bloque pedido, con nulo para la que no trae llave */
  blockLessons(blockKeys: readonly string[]): Promise<Map<string, (string | null)[]>>;
  /** Crea la cuenta sin contraseña y con el correo confirmado. Devuelve nulo si ya existía */
  createUser(email: string): Promise<string | null>;
  /**
   * Deja la cuenta como llegó sola por la migración (mark_arrived_alone con la razón migration). Devuelve si escribió
   * la fila. false es que ya tenía su atribución, que no se cambia
   */
  markMigrated(userId: string): Promise<boolean>;
  /** Da los accesos de migración de una cuenta en una sola transacción, sin repetir */
  importAccess(
    userId: string,
    keys: readonly string[],
    startsAt: string,
    endsAt: string,
  ): Promise<{ key: string; state: GrantState }[]>;
}

const BATCH = 100;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function findAll(
  client: ImportClient,
  emails: readonly string[],
): Promise<Map<string, ExistingUser>> {
  const found = new Map<string, ExistingUser>();
  for (const part of chunk(emails, BATCH)) {
    for (const [email, user] of await client.findUsers(part)) found.set(email, user);
  }
  return found;
}

async function knownAll(client: ImportClient, keys: readonly string[]): Promise<Set<string>> {
  const known = new Set<string>();
  for (const part of chunk(keys, BATCH)) {
    for (const key of await client.knownKeys(part)) known.add(key);
  }
  return known;
}

export interface BlockProblem {
  block: string;
  /** Cuántas clases del bloque en el servidor no son del curso, o no traen llave */
  foreignLessons: number;
}

/**
 * Un bloque que se da por comprar un curso solo puede tener en el servidor clases de ese curso, cuya llave es
 * lesson:c<curso> o lesson:c<curso>-l<n>. Si trae una clase de otro curso, o una sin llave, darlo regalaría
 * contenido que no se compró
 */
export async function checkBlocks(plan: ImportPlan, client: ImportClient): Promise<BlockProblem[]> {
  const blocks = Object.keys(plan.blockOwners).sort();
  const problems: BlockProblem[] = [];
  const lessonsByBlock = new Map<string, (string | null)[]>();
  for (const part of chunk(blocks, BATCH)) {
    for (const [block, lessons] of await client.blockLessons(part))
      lessonsByBlock.set(block, lessons);
  }
  for (const block of blocks) {
    const cid = plan.blockOwners[block] ?? '';
    const own = new RegExp(`^lesson:c${cid}(?:-l\\d+)?$`);
    const foreign = (lessonsByBlock.get(block) ?? []).filter(
      (key) => key === null || !own.test(key),
    );
    if (foreign.length > 0) problems.push({ block, foreignLessons: foreign.length });
  }
  return problems;
}

export interface ServerComparison {
  accountsExisting: number;
  accountsToCreate: number;
  /** Cuentas que ya existen sin correo confirmado. La carga no les da accesos */
  accountsUnconfirmed: number;
  /** Cuentas que ya existen y están borradas. La carga no les da accesos */
  accountsDeleted: number;
  /** Llaves del plan que no existen en el catálogo del servidor. La carga real se niega si hay alguna */
  missingKeys: string[];
  /** Bloques del plan que en el servidor traen clases de otros cursos. La carga real se niega si hay alguno */
  blockProblems: BlockProblem[];
}

/** Solo lee. Dice qué cuentas ya existen, qué llaves del catálogo faltan y si algún bloque se desbordaría */
export async function compareWithServer(
  plan: ImportPlan,
  client: ImportClient,
): Promise<ServerComparison> {
  const existing = await findAll(
    client,
    plan.accounts.map((account) => account.email),
  );
  const keys = allKeys(plan);
  const known = await knownAll(client, keys);
  const users = [...existing.values()];
  return {
    accountsExisting: existing.size,
    accountsToCreate: plan.accounts.length - existing.size,
    accountsUnconfirmed: users.filter((user) => !user.confirmed && !user.deleted).length,
    accountsDeleted: users.filter((user) => user.deleted).length,
    missingKeys: keys.filter((key) => !known.has(key)),
    blockProblems: await checkBlocks(plan, client),
  };
}

export interface LoadFailure {
  /** Posición de la cuenta en el plan (empieza en 1). Nunca el correo */
  account: number;
  step: 'find' | 'create' | 'attribution' | 'access';
  code: string;
}

export interface SkippedAccount {
  /** Posición de la cuenta en el plan (empieza en 1). Nunca el correo */
  account: number;
  reason: 'sin_confirmar' | 'borrada';
  /** Accesos que no se dieron por esto */
  grants: number;
}

export interface LoadResult {
  accountsCreated: number;
  accountsExisting: number;
  grantsGranted: number;
  grantsExisting: number;
  failures: LoadFailure[];
  skipped: SkippedAccount[];
  /** Diferencias entre lo que se hizo y lo que decía el plan. Vacío cuando todo cuadra */
  mismatches: string[];
}

function errorCode(error: unknown): string {
  if (error && typeof error === 'object') {
    const record = error as { code?: unknown; status?: unknown; name?: unknown };
    if (typeof record.code === 'string' && /^[\w.-]{1,40}$/.test(record.code)) return record.code;
    if (typeof record.status === 'number') return `http_${record.status}`;
    if (typeof record.name === 'string' && /^\w{1,40}$/.test(record.name)) return record.name;
  }
  return 'error';
}

/** Compara lo hecho contra el plan. Las cuentas omitidas o con fallo explican lo que falta */
export function verifyLoad(plan: ImportPlan, result: LoadResult): string[] {
  const mismatches: string[] = [];
  const total = plan.accounts.length;
  const failedAccounts = new Set(result.failures.map((f) => f.account));
  const skippedAccounts = new Set(result.skipped.map((s) => s.account));
  const okAccounts = plan.accounts.filter(
    (_, i) => !failedAccounts.has(i + 1) && !skippedAccounts.has(i + 1),
  );
  const expectedGrants = okAccounts.reduce((sum, account) => sum + account.grants.length, 0);
  if (result.grantsGranted + result.grantsExisting !== expectedGrants) {
    mismatches.push(
      `Los accesos dados y existentes (${result.grantsGranted + result.grantsExisting}) no son los del plan (${expectedGrants})`,
    );
  }
  if (
    result.accountsCreated + result.accountsExisting + failedAccounts.size <
    total - skippedAccounts.size
  ) {
    mismatches.push('Hay cuentas del plan que no se crearon ni se encontraron');
  }
  if (result.skipped.length > 0) {
    mismatches.push(
      `Quedaron ${result.skipped.length} cuentas sin accesos por no estar confirmadas o estar borradas`,
    );
  }
  return mismatches;
}

/**
 * Carga el plan. Antes de escribir revisa que todas las llaves existan en el catálogo y que ningún bloque traiga
 * clases de otros cursos, y si algo falla se detiene sin crear nada. Después va cuenta por cuenta. Un fallo de
 * una cuenta no frena a las demás y queda en failures para repetir la corrida
 */
export async function loadPlan(plan: ImportPlan, client: ImportClient): Promise<LoadResult> {
  const keys = allKeys(plan);
  const known = await knownAll(client, keys);
  const missing = keys.filter((key) => !known.has(key));
  if (missing.length > 0) {
    throw new ImportError(
      `Faltan ${missing.length} llaves del plan en el catálogo del servidor. No se escribió nada. Corre seco-servidor para verlas`,
    );
  }
  const problems = await checkBlocks(plan, client);
  if (problems.length > 0) {
    throw new ImportError(
      `${problems.length} bloques del plan traen en el servidor clases de otros cursos. No se escribió nada. Corre seco-servidor para verlos`,
    );
  }
  const existing = await findAll(
    client,
    plan.accounts.map((account) => account.email),
  );
  const result: LoadResult = {
    accountsCreated: 0,
    accountsExisting: 0,
    grantsGranted: 0,
    grantsExisting: 0,
    failures: [],
    skipped: [],
    mismatches: [],
  };
  let position = 0;
  for (const account of plan.accounts) {
    position += 1;
    let user: ExistingUser | null = existing.get(account.email) ?? null;
    if (user === null) {
      let createdId: string | null;
      try {
        createdId = await client.createUser(account.email);
      } catch (error) {
        result.failures.push({ account: position, step: 'create', code: errorCode(error) });
        continue;
      }
      if (createdId !== null) {
        result.accountsCreated += 1;
        user = { id: createdId, confirmed: true, deleted: false };
      } else {
        // Otra corrida la creó entre la búsqueda y el alta
        try {
          user = (await client.findUsers([account.email])).get(account.email) ?? null;
        } catch (error) {
          result.failures.push({ account: position, step: 'find', code: errorCode(error) });
          continue;
        }
        if (user === null) {
          result.failures.push({ account: position, step: 'find', code: 'not_found' });
          continue;
        }
        result.accountsExisting += 1;
      }
    } else {
      result.accountsExisting += 1;
    }
    if (user.deleted || !user.confirmed) {
      result.skipped.push({
        account: position,
        reason: user.deleted ? 'borrada' : 'sin_confirmar',
        grants: account.grants.length,
      });
      continue;
    }
    // Antes de los accesos, y también para la cuenta sin compras. Si falla no se dan sus accesos en esta corrida, así la
    // cuenta queda entera en failures y se repite
    try {
      await client.markMigrated(user.id);
    } catch (error) {
      result.failures.push({ account: position, step: 'attribution', code: errorCode(error) });
      continue;
    }
    if (account.grants.length === 0) continue;
    try {
      const states = await client.importAccess(
        user.id,
        account.grants.map((grant) => grant.key),
        plan.startsAt,
        plan.endsAt,
      );
      if (states.length < account.grants.length) {
        result.failures.push({ account: position, step: 'access', code: 'estados_incompletos' });
        continue;
      }
      for (const state of states) {
        if (state.state === 'granted') result.grantsGranted += 1;
        else result.grantsExisting += 1;
      }
    } catch (error) {
      result.failures.push({ account: position, step: 'access', code: errorCode(error) });
    }
  }
  result.mismatches = verifyLoad(plan, result);
  return result;
}

/** La dirección a la que viaja la llave. Solo un proyecto de Supabase por https, o esta máquina para pruebas */
export function isAllowedSupabaseUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username !== '' || url.password !== '') return false;
    return (
      (url.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)) ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
    );
  } catch {
    return false;
  }
}

interface RpcResult {
  data: unknown;
  error: { code?: string; message?: string } | null;
}

/** Cliente real con la llave de servicio. Solo se crea desde la CLI con la bandera explícita, nunca en pruebas */
export async function createServiceClient(url: string, serviceKey: string): Promise<ImportClient> {
  if (!isAllowedSupabaseUrl(url)) {
    throw new ImportError('SUPABASE_URL no es un proyecto de Supabase permitido');
  }
  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const rpc = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    const { data, error } = (await supabase.rpc(name, args)) as RpcResult;
    if (error) {
      // Solo el código. El mensaje del servidor puede traer el correo
      throw Object.assign(new Error('rpc'), { code: error.code ?? 'rpc_error' });
    }
    return data;
  };
  return {
    async findUsers(emails) {
      const data = await rpc('student_import_existing_users', { p_emails: [...emails] });
      const map = new Map<string, ExistingUser>();
      if (Array.isArray(data)) {
        for (const row of data as {
          email?: unknown;
          user_id?: unknown;
          email_confirmed_at?: unknown;
          deleted_at?: unknown;
        }[]) {
          if (typeof row.email === 'string' && typeof row.user_id === 'string') {
            map.set(row.email.toLowerCase(), {
              id: row.user_id,
              confirmed: row.email_confirmed_at !== null && row.email_confirmed_at !== undefined,
              deleted: row.deleted_at !== null && row.deleted_at !== undefined,
            });
          }
        }
      }
      return map;
    },
    async knownKeys(keys) {
      const data = await rpc('student_import_known_keys', { p_keys: [...keys] });
      return new Set(
        Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string') : [],
      );
    },
    async blockLessons(blockKeys) {
      const data = await rpc('student_import_block_lessons', { p_keys: [...blockKeys] });
      const map = new Map<string, (string | null)[]>();
      if (Array.isArray(data)) {
        for (const row of data as { block_key?: unknown; lesson_key?: unknown }[]) {
          if (typeof row.block_key !== 'string') continue;
          const list = map.get(row.block_key) ?? [];
          list.push(typeof row.lesson_key === 'string' ? row.lesson_key : null);
          map.set(row.block_key, list);
        }
      }
      return map;
    },
    async createUser(email) {
      const { data, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
      if (error) {
        if (error.code === 'email_exists') return null;
        throw Object.assign(new Error('auth'), { code: error.code ?? `http_${error.status ?? 0}` });
      }
      return data.user.id;
    },
    async markMigrated(userId) {
      const data = await rpc('mark_arrived_alone', { p_user: userId, p_reason: 'migration' });
      return data === true;
    },
    async importAccess(userId, keys, startsAt, endsAt) {
      const data = await rpc('import_student_access', {
        p_user: userId,
        p_keys: [...keys],
        p_starts_at: startsAt,
        p_ends_at: endsAt,
      });
      const out: { key: string; state: GrantState }[] = [];
      if (Array.isArray(data)) {
        for (const row of data as { legacy_key?: unknown; state?: unknown }[]) {
          if (
            typeof row.legacy_key === 'string' &&
            (row.state === 'granted' || row.state === 'existing')
          )
            out.push({ key: row.legacy_key, state: row.state });
        }
      }
      return out;
    },
  };
}
