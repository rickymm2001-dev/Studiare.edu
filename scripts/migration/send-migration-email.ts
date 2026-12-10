// Correo de migración (M3, docs/PLAN_PREGRADO.md 8.3 paso 7 y 4.10). Manda a cada alumno migrado que aún no tiene
// contraseña el correo "tu cuenta ya está en la nueva Studiare", con un enlace de un solo uso para crearla.
//
// Cómo se usa (los detalles, en docs/CORREO.md)
//   node scripts/migration/send-migration-email.ts                      en seco. Cuenta cuántos saldrían. No genera
//                                                                        enlaces ni manda nada
//   node scripts/migration/send-migration-email.ts --only a@b.mx         en seco, solo para esa cuenta
//   node scripts/migration/send-migration-email.ts --send --only a@b.mx  manda de verdad a ese único correo, para la
//                                                                        prueba con Ricardo
//   node scripts/migration/send-migration-email.ts --send --all          manda a todas las cuentas que falten. Es la
//                                                                        compuerta 4 del plan: solo con el sí de Ricardo
//
// Variables de entorno. Dependen del modo y nunca se leen de un archivo del repo ni se imprimen
//   en seco y solo uno en seco   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//   con --send                   además RESEND_API_KEY, EMAIL_FROM y APP_URL. SUPPORT_EMAIL es opcional
//   MIGRATION_STATE_DIR          carpeta del avance y del reporte. Debe estar FUERA del repo
//
// Garantías
//   - Reanudable e idempotente. El avance (migration-email-ledger.ndjson) apunta a cada alumno ya atendido. Un
//     alumno mandado no se vuelve a mandar. Además cada correo lleva la clave de repetición de Resend por alumno
//     y la base solo lista cuentas sin contraseña, así que quien ya creó la suya deja de salir
//   - Ritmo de resend.ts (RESEND_PACE_MS). Con 429 o con una llave que no sirve se detiene, sin marcar al alumno
//   - La salida estándar solo trae conteos. Los correos de los alumnos viven únicamente en el archivo de avance, que
//     está fuera del repo, y solo los de quienes rebotaron o fallaron, para poder atenderlos
//   - El correo sale con renderEmail('migration_welcome') de las funciones, con la misma plantilla que se prueba
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { renderEmail, type EmailSender } from '../../supabase/functions/_shared/email.ts';
import {
  RESEND_PACE_MS,
  ResendError,
  createResendSender,
} from '../../supabase/functions/_shared/resend.ts';

/** Una cuenta migrada sin contraseña, como la devuelve la base (migration_accounts_without_password) */
export interface PendingAccount {
  userId: string;
  email: string;
}

/** Cómo quedó un alumno. sent salió. rejected, Resend lo rechazó (dirección mala), no se reintenta. failed, otro motivo, se reintenta */
export type LedgerStatus = 'sent' | 'rejected' | 'failed';

export interface LedgerEntry {
  user: string;
  status: LedgerStatus;
  at: string;
  /** El nombre del error de Resend o del paso que falló. Nunca un mensaje con datos */
  code?: string;
  /** Solo en rejected y failed, para atender a la persona. Nunca en sent */
  email?: string;
}

/** El avance. Lo que ya quedó y dónde anotar lo nuevo */
export interface Ledger {
  read(): LedgerEntry[];
  append(entry: LedgerEntry): void;
}

export interface MigrationDeps {
  listPending: () => Promise<PendingAccount[]>;
  /** Pide a Supabase el token del enlace de crear contraseña. null si no se pudo */
  createToken: (email: string) => Promise<string | null>;
  /** null en seco: nunca se manda */
  sender: EmailSender | null;
  ledger: Ledger;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
  /** APP_URL. Con él se arma el enlace. En seco no hace falta */
  appUrl: string | null;
  supportEmail: string | null;
  /** Líneas de avance para la salida estándar. Solo conteos */
  log: (line: string) => void;
}

export interface MigrationOptions {
  send: boolean;
  /** Un solo correo, en minúsculas, o null para todos los que falten */
  only: string | null;
}

export interface MigrationSummary {
  /** Cuentas migradas sin contraseña que lista la base (con --only, solo la pedida si está) */
  pending: number;
  /** De ellas, las que el avance ya da por mandadas o rechazadas */
  alreadyDone: number;
  /** Las que saldrían. En seco es todo lo que hay, con --send lo que se intentó */
  toSend: number;
  sent: number;
  rejected: number;
  failed: number;
  /** Por qué se detuvo antes de terminar, o null */
  stoppedBy: 'rate_limited' | 'unauthorized' | null;
}

/** La ruta de la página de crear contraseña. La vigila una prueba contra src/i18n/lanes/migration.ts */
export const CREATE_PASSWORD_PATH = '/bienvenida/crear-contrasena';

/**
 * La clave de repetición de Resend. Lleva una huella del token: un reintento genera un token nuevo que invalida el
 * anterior, y el correo con el único enlace vigente tiene que salir. Si el mismo token se repite, la clave también
 */
export function idempotencyKeyOf(userId: string, token: string): string {
  return `migration_welcome:${userId}:${createHash('sha256').update(token).digest('hex').slice(0, 12)}`;
}

/** El enlace del correo, con el token en la consulta. La página lo canjea al guardar la contraseña */
export function welcomeLink(appUrl: string, tokenHash: string): string {
  const target = new URL(appUrl);
  target.pathname = `${target.pathname.replace(/\/+$/, '')}${CREATE_PASSWORD_PATH}`;
  target.searchParams.set('token_hash', tokenHash);
  return target.toString();
}

/** Los alumnos que el avance da por atendidos. Un fallo se reintenta, lo demás no */
function doneUsers(entries: readonly LedgerEntry[]): Set<string> {
  const done = new Set<string>();
  for (const entry of entries) {
    if (entry.status === 'sent' || entry.status === 'rejected') done.add(entry.user);
  }
  return done;
}

/** Paso obligatorio antes del envío masivo. El enlace vence con la caducidad de OTP del correo de Supabase */
export const OTP_REMINDER =
  'Antes de mandar, sube la caducidad de OTP del correo en Supabase (Authentication, Emails) a 24 horas y manda en horario de lectura';

export async function runMigrationEmails(
  deps: MigrationDeps,
  options: MigrationOptions,
): Promise<MigrationSummary> {
  const only = options.only?.trim().toLowerCase() ?? null;
  let accounts = await deps.listPending();
  if (only !== null) accounts = accounts.filter((a) => a.email.trim().toLowerCase() === only);
  const done = doneUsers(deps.ledger.read());
  const todo = accounts.filter((account) => !done.has(account.userId));
  const summary: MigrationSummary = {
    pending: accounts.length,
    alreadyDone: accounts.length - todo.length,
    toSend: todo.length,
    sent: 0,
    rejected: 0,
    failed: 0,
    stoppedBy: null,
  };
  if (!options.send) {
    deps.log(
      `En seco. Cuentas sin contraseña ${summary.pending}, ya atendidas ${summary.alreadyDone}, saldrían ${summary.toSend}`,
    );
    deps.log(OTP_REMINDER);
    return summary;
  }
  if (deps.sender === null || deps.appUrl === null) {
    throw new Error('Falta el envío o APP_URL para mandar');
  }

  let requested = false;
  for (const account of todo) {
    const record = (status: LedgerStatus, code?: string) => {
      deps.ledger.append({
        user: account.userId,
        status,
        at: deps.now().toISOString(),
        ...(code ? { code } : {}),
        // El correo solo se guarda de quien hay que atender
        ...(status === 'sent' ? {} : { email: account.email }),
      });
    };
    const token = await deps.createToken(account.email);
    if (token === null) {
      record('failed', 'link');
      summary.failed += 1;
      continue;
    }
    let rendered: ReturnType<typeof renderEmail>;
    try {
      rendered = renderEmail(
        'migration_welcome',
        {},
        {
          appUrl: deps.appUrl,
          supportEmail: deps.supportEmail,
          alias: null,
          actionUrl: welcomeLink(deps.appUrl, token),
        },
      );
    } catch {
      record('failed', 'render');
      summary.failed += 1;
      continue;
    }
    // El ritmo de Resend. Se espera antes de cada petición menos de la primera
    if (requested) await deps.sleep(RESEND_PACE_MS);
    requested = true;
    try {
      await deps.sender.send({
        ...rendered,
        to: account.email,
        idempotencyKey: idempotencyKeyOf(account.userId, token),
      });
      record('sent');
      summary.sent += 1;
    } catch (error) {
      if (!(error instanceof ResendError)) {
        record('failed', 'send');
        summary.failed += 1;
      } else if (error.failure === 'rate_limited' || error.failure === 'unauthorized') {
        // Los demás fallarían igual. Este alumno no se marca, para que la siguiente corrida lo intente
        summary.stoppedBy = error.failure;
        break;
      } else if (error.code === 'invalid_idempotent_request') {
        // Con la huella del token en la clave no debería pasar. Si pasa no se da por mandado: el enlace de ese
        // correo ya no sirve, así que se reintenta con uno nuevo
        record('failed', 'idempotent_conflict');
        summary.failed += 1;
      } else if (error.failure === 'rejected') {
        record('rejected', error.code ?? `http_${String(error.status)}`);
        summary.rejected += 1;
      } else {
        record('failed', error.failure);
        summary.failed += 1;
      }
    }
  }
  deps.log(
    `Mandados ${summary.sent}, rebotes ${summary.rejected}, fallos ${summary.failed}, ya atendidos ${summary.alreadyDone}${
      summary.stoppedBy ? `, se detuvo por ${summary.stoppedBy}` : ''
    }`,
  );
  return summary;
}

// ===================================================================== Avance en archivo

/** La carpeta del avance debe estar fuera del repo, porque ahí viven correos de alumnos */
export function assertOutsideRepo(dir: string, repoRoot: string): void {
  const path = relative(resolve(repoRoot), resolve(dir));
  const inside =
    path === '' || (!path.startsWith('..') && !path.startsWith(sep) && !/^[a-z]:/i.test(path));
  if (inside) throw new Error('La carpeta del avance debe estar fuera del repo');
}

export const LOCK_FILE = 'migration-email.lock';

/** Candado de una sola corrida. Dos a la vez generarían tokens que se invalidan entre sí. Devuelve cómo soltarlo */
export function acquireLock(dir: string): () => void {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, LOCK_FILE);
  let handle: number;
  try {
    handle = openSync(file, 'wx');
  } catch {
    throw new Error(
      `Ya hay otra corrida del correo de migración. Si no es así, borra ${LOCK_FILE} de la carpeta del avance`,
    );
  }
  writeSync(handle, String(process.pid));
  closeSync(handle);
  return () => {
    try {
      unlinkSync(file);
    } catch {
      // Ya no estaba
    }
  };
}

export const LEDGER_FILE = 'migration-email-ledger.ndjson';

/** El avance en un archivo ndjson, una línea por alumno atendido. Lo que no se entiende se ignora */
export function fileLedger(dir: string): Ledger {
  const file = join(dir, LEDGER_FILE);
  return {
    read() {
      if (!existsSync(file)) return [];
      const entries: LedgerEntry[] = [];
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (line.trim() === '') continue;
        try {
          const value = JSON.parse(line) as Partial<LedgerEntry>;
          if (
            typeof value.user === 'string' &&
            (value.status === 'sent' || value.status === 'rejected' || value.status === 'failed')
          ) {
            entries.push(value as LedgerEntry);
          }
        } catch {
          // Una línea a medias, por un corte, se ignora
        }
      }
      return entries;
    },
    append(entry) {
      mkdirSync(dir, { recursive: true });
      appendFileSync(file, `${JSON.stringify(entry)}\n`, 'utf8');
    },
  };
}

// ===================================================================== Línea de comandos

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

export interface CliEnv {
  SUPABASE_URL?: string | undefined;
  SUPABASE_SERVICE_ROLE_KEY?: string | undefined;
  RESEND_API_KEY?: string | undefined;
  EMAIL_FROM?: string | undefined;
  APP_URL?: string | undefined;
  SUPPORT_EMAIL?: string | undefined;
  MIGRATION_STATE_DIR?: string | undefined;
}

/** Los nombres de las variables que faltan para el modo pedido. Nunca sus valores */
export function missingEnv(env: CliEnv, send: boolean): string[] {
  const needed: (keyof CliEnv)[] = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
  if (send) needed.push('RESEND_API_KEY', 'EMAIL_FROM', 'APP_URL');
  return needed.filter((name) => !env[name]?.trim());
}

export interface CliArgs {
  send: boolean;
  all: boolean;
  only: string | null;
}

/** Lee las banderas. Mandar de verdad pide --only o --all, nunca por omisión */
export function parseCli(argv: readonly string[]): CliArgs {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      send: { type: 'boolean', default: false },
      all: { type: 'boolean', default: false },
      only: { type: 'string' },
    },
    strict: true,
  });
  const only = values.only?.trim().toLowerCase() ?? null;
  if (values.send && only === null && !values.all) {
    throw new Error('Para mandar usa --only con un correo (la prueba) o --all (todas las cuentas)');
  }
  if (values.all && only !== null) throw new Error('Usa --only o --all, no los dos');
  if (only !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(only)) {
    throw new Error('El correo de --only no es válido');
  }
  return { send: values.send, all: values.all, only };
}

/** El valor sin espacios, o undefined si falta o queda vacío */
function trimmed(value: string | undefined): string | undefined {
  const text = value?.trim();
  return text === undefined || text === '' ? undefined : text;
}

async function main(): Promise<void> {
  const args = parseCli(process.argv.slice(2));
  const env = process.env as CliEnv;
  const missing = missingEnv(env, args.send);
  if (missing.length > 0) {
    console.error(`Faltan variables de entorno ${missing.join(', ')}`);
    process.exitCode = 2;
    return;
  }
  const stateDir = resolve(
    trimmed(env.MIGRATION_STATE_DIR) ?? join(homedir(), 'studiare-migracion'),
  );
  assertOutsideRepo(stateDir, REPO_ROOT);

  const { createClient } = await import('@supabase/supabase-js');
  const admin = createClient(env.SUPABASE_URL as string, env.SUPABASE_SERVICE_ROLE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const sender: EmailSender | null = args.send
    ? createResendSender({
        apiKey: env.RESEND_API_KEY as string,
        from: env.EMAIL_FROM as string,
        replyTo: env.SUPPORT_EMAIL ?? null,
        fetch,
      })
    : null;

  const release = args.send ? acquireLock(stateDir) : () => undefined;
  let summary: MigrationSummary;
  try {
    summary = await runMigrationEmails(
      {
        async listPending() {
          const reply = await admin.rpc('migration_accounts_without_password');
          if (reply.error) throw new Error('No se pudo leer la lista de cuentas migradas');
          return (reply.data as { user_id: string; email: string }[]).map((row) => ({
            userId: row.user_id,
            email: row.email,
          }));
        },
        async createToken(email) {
          const reply = await admin.auth.admin.generateLink({ type: 'recovery', email });
          const data = reply.data as { properties?: { hashed_token?: unknown } } | null;
          const token = data?.properties?.hashed_token;
          return reply.error || typeof token !== 'string' || token === '' ? null : token;
        },
        sender,
        ledger: fileLedger(stateDir),
        sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
        now: () => new Date(),
        appUrl: trimmed(env.APP_URL) ?? null,
        supportEmail: trimmed(env.SUPPORT_EMAIL) ?? null,
        log: (line) => {
          console.log(line);
        },
      },
      { send: args.send, only: args.only },
    );
  } finally {
    release();
  }
  if (summary.stoppedBy !== null || summary.failed > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  main().catch((error: unknown) => {
    // Solo el motivo general. Nunca un mensaje que pudiera traer una dirección
    console.error(error instanceof Error ? error.message.slice(0, 200) : 'Falló el envío');
    process.exitCode = 1;
  });
}
