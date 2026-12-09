// Carga de alumnos (8.3, paso 6) y comparación contra el servidor (paso 5, "contra el real").
// Este módulo habla con el servidor solo a través de ImportClient, que las pruebas reemplazan por un cliente
// simulado. El cliente real usa la llave de servicio que pone Ricardo y que ninguna sesión lee ni pide.
//
// Idempotencia. Cada cuenta se busca por correo antes de crearla, y los accesos los da la función del
// servidor import_student_access, que no repite un acceso de migración que ya existe, ni siquiera quitado.
// Correr la carga dos veces, o retomarla después de un corte, no duplica nada.
// No envía ningún correo. El correo de migración es otro bloque (M3) y otra compuerta.
//
// Privacidad. Los errores se resumen con un código, nunca con el mensaje del servidor, que puede citar el correo
import { allKeys, type ImportPlan } from './plan.ts';
import { ImportError } from './schema.ts';

export type GrantState = 'granted' | 'existing';

export interface ImportClient {
  /** Cuentas que ya existen. Correo normalizado a identificador */
  findUsers(emails: readonly string[]): Promise<Map<string, string>>;
  /** De las llaves pedidas, las que existen en el catálogo (legacy_key) */
  knownKeys(keys: readonly string[]): Promise<Set<string>>;
  /** Crea la cuenta sin contraseña. Devuelve nulo si ya existía */
  createUser(email: string): Promise<string | null>;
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
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const part of chunk(emails, BATCH)) {
    for (const [email, id] of await client.findUsers(part)) found.set(email, id);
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

export interface ServerComparison {
  accountsExisting: number;
  accountsToCreate: number;
  /** Llaves del plan que no existen en el catálogo del servidor. La carga real se niega si hay alguna */
  missingKeys: string[];
}

/** Solo lee. Dice qué cuentas ya existen y qué llaves del catálogo faltan */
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
  return {
    accountsExisting: existing.size,
    accountsToCreate: plan.accounts.length - existing.size,
    missingKeys: keys.filter((key) => !known.has(key)),
  };
}

export interface LoadFailure {
  /** Posición de la cuenta en el plan (empieza en 1). Nunca el correo */
  account: number;
  step: 'find' | 'create' | 'access';
  code: string;
}

export interface LoadResult {
  accountsCreated: number;
  accountsExisting: number;
  grantsGranted: number;
  grantsExisting: number;
  failures: LoadFailure[];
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

/**
 * Carga el plan. Antes de escribir revisa que todas las llaves existan en el catálogo, y si falta alguna
 * se detiene sin crear nada. Después va cuenta por cuenta. Un fallo de una cuenta no frena a las demás
 * y queda en failures para repetir la corrida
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
  };
  let position = 0;
  for (const account of plan.accounts) {
    position += 1;
    let userId = existing.get(account.email) ?? null;
    if (userId === null) {
      try {
        userId = await client.createUser(account.email);
        if (userId !== null) result.accountsCreated += 1;
      } catch (error) {
        result.failures.push({ account: position, step: 'create', code: errorCode(error) });
        continue;
      }
      if (userId === null) {
        // Otra corrida la creó entre la búsqueda y el alta
        try {
          userId = (await client.findUsers([account.email])).get(account.email) ?? null;
        } catch (error) {
          result.failures.push({ account: position, step: 'find', code: errorCode(error) });
          continue;
        }
        if (userId === null) {
          result.failures.push({ account: position, step: 'find', code: 'not_found' });
          continue;
        }
        result.accountsExisting += 1;
      }
    } else {
      result.accountsExisting += 1;
    }
    if (account.grants.length === 0) continue;
    try {
      const states = await client.importAccess(
        userId,
        account.grants.map((grant) => grant.key),
        plan.startsAt,
        plan.endsAt,
      );
      for (const state of states) {
        if (state.state === 'granted') result.grantsGranted += 1;
        else result.grantsExisting += 1;
      }
    } catch (error) {
      result.failures.push({ account: position, step: 'access', code: errorCode(error) });
    }
  }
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
      const map = new Map<string, string>();
      if (Array.isArray(data)) {
        for (const row of data as { email?: unknown; user_id?: unknown }[]) {
          if (typeof row.email === 'string' && typeof row.user_id === 'string')
            map.set(row.email.toLowerCase(), row.user_id);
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
    async createUser(email) {
      const { data, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
      if (error) {
        if (error.code === 'email_exists') return null;
        throw Object.assign(new Error('auth'), { code: error.code ?? `http_${error.status ?? 0}` });
      }
      return data.user.id;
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
