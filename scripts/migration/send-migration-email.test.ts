// Correo de migración (M3). Todo con un Resend simulado y listas inventadas. Ningún correo real, ninguna red
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrationLaneText } from '../../src/i18n/lanes/migration.ts';
import { createFakeResend } from '../../supabase/functions/_shared/fakeResend.ts';
import { RESEND_PACE_MS, createResendSender } from '../../supabase/functions/_shared/resend.ts';
import {
  CREATE_PASSWORD_PATH,
  LEDGER_FILE,
  acquireLock,
  assertOutsideRepo,
  fileLedger,
  idempotencyKeyOf,
  missingEnv,
  parseCli,
  runMigrationEmails,
  welcomeLink,
  type Ledger,
  type LedgerEntry,
  type MigrationDeps,
  type PendingAccount,
} from './send-migration-email.ts';

const APP = 'https://app.ejemplo.mx';
const accounts: PendingAccount[] = [
  { userId: 'u1', email: 'uno@alumnos.ejemplo.mx' },
  { userId: 'u2', email: 'dos@alumnos.ejemplo.mx' },
  { userId: 'u3', email: 'tres@alumnos.ejemplo.mx' },
];

function memoryLedger(initial: LedgerEntry[] = []): Ledger & { entries: LedgerEntry[] } {
  const entries = [...initial];
  return {
    entries,
    read: () => [...entries],
    append: (entry) => {
      entries.push(entry);
    },
  };
}

function setup(
  options: {
    list?: PendingAccount[];
    ledger?: Ledger;
    send?: boolean;
    script?: Parameters<typeof createFakeResend>[0]['script'];
  } = {},
) {
  let clock = 0;
  const fake = createFakeResend({
    apiKey: 'llave-de-prueba',
    now: () => clock,
    ...(options.script ? { script: options.script } : {}),
  });
  const sleeps: number[] = [];
  const logs: string[] = [];
  const tokens: string[] = [];
  const ledger = options.ledger ?? memoryLedger();
  const deps: MigrationDeps = {
    listPending: () => Promise.resolve(options.list ?? accounts),
    createToken: (email) => {
      tokens.push(email);
      return Promise.resolve(`token${String(tokens.length).padStart(4, '0')}abcd`);
    },
    sender:
      options.send === false
        ? null
        : createResendSender({
            apiKey: 'llave-de-prueba',
            from: 'Studiare <hola@ejemplo.mx>',
            fetch: fake.fetch,
          }),
    ledger,
    sleep: (ms) => {
      sleeps.push(ms);
      clock += ms;
      return Promise.resolve();
    },
    now: () => new Date('2027-01-11T18:00:00Z'),
    appUrl: APP,
    supportEmail: null,
    log: (line) => logs.push(line),
  };
  return { deps, fake, sleeps, logs, tokens, ledger };
}

describe('correo de migración', () => {
  it('en seco cuenta cuántos saldrían sin generar enlaces ni mandar nada', async () => {
    const run = setup({ send: false });
    const summary = await runMigrationEmails(run.deps, { send: false, only: null });
    expect(summary).toMatchObject({ pending: 3, alreadyDone: 0, toSend: 3, sent: 0 });
    expect(run.tokens).toEqual([]);
    expect(run.fake.requests).toEqual([]);
    expect(run.ledger.read()).toEqual([]);
  });

  it('la salida estándar solo trae conteos, nunca correos ni enlaces', async () => {
    const run = setup();
    await runMigrationEmails(run.deps, { send: true, only: null });
    const output = run.logs.join('\n');
    expect(output).not.toMatch(/@|https?:|token/);
    expect(output).toContain('Mandados 3');
  });

  it('manda uno por alumno, con su enlace, su clave de repetición y el ritmo de Resend', async () => {
    const run = setup();
    const summary = await runMigrationEmails(run.deps, { send: true, only: null });
    expect(summary).toMatchObject({ sent: 3, rejected: 0, failed: 0, stoppedBy: null });
    expect(run.fake.accepted).toHaveLength(3);
    const first = run.fake.accepted[0];
    expect(first?.body.to).toEqual(['uno@alumnos.ejemplo.mx']);
    expect(first?.body.subject).toBe('Tu cuenta ya está en la nueva Studiare');
    expect(String(first?.body.text)).toContain(
      `${APP}${CREATE_PASSWORD_PATH}?token_hash=token0001abcd`,
    );
    expect(first?.headers['idempotency-key']).toBe(idempotencyKeyOf('u1', 'token0001abcd'));
    expect(run.sleeps).toEqual([RESEND_PACE_MS, RESEND_PACE_MS]);
  });

  it('el avance de los mandados no guarda correos y se reanuda sin repetir a nadie', async () => {
    const ledger = memoryLedger();
    await runMigrationEmails(setup({ ledger }).deps, { send: true, only: null });
    expect(ledger.entries.map((e) => e.status)).toEqual(['sent', 'sent', 'sent']);
    expect(JSON.stringify(ledger.entries)).not.toContain('@');
    const again = setup({ ledger });
    const summary = await runMigrationEmails(again.deps, { send: true, only: null });
    expect(summary).toMatchObject({ alreadyDone: 3, toSend: 0, sent: 0 });
    expect(again.fake.requests).toEqual([]);
    expect(again.tokens).toEqual([]);
  });

  it('un rebote queda en el reporte con su correo y no se reintenta. Un fallo del servidor sí', async () => {
    const ledger = memoryLedger();
    const first = setup({
      ledger,
      script: (_request, index) =>
        index === 0
          ? { status: 422, name: 'validation_error' }
          : index === 1
            ? { status: 500, name: 'internal_server_error' }
            : undefined,
    });
    const summary = await runMigrationEmails(first.deps, { send: true, only: null });
    expect(summary).toMatchObject({ sent: 1, rejected: 1, failed: 1 });
    expect(ledger.entries.find((e) => e.status === 'rejected')).toMatchObject({
      user: 'u1',
      code: 'validation_error',
      email: 'uno@alumnos.ejemplo.mx',
    });
    const second = setup({ ledger });
    const resumed = await runMigrationEmails(second.deps, { send: true, only: null });
    // Solo u2, el del fallo del servidor, vuelve a intentarse
    expect(resumed).toMatchObject({ alreadyDone: 2, toSend: 1, sent: 1 });
    expect(second.fake.accepted[0]?.body.to).toEqual(['dos@alumnos.ejemplo.mx']);
  });

  it('con el límite de Resend o una llave mala se detiene sin marcar al alumno', async () => {
    const ledger = memoryLedger();
    const run = setup({
      ledger,
      script: (_request, index) =>
        index === 1 ? { status: 429, name: 'rate_limit_exceeded' } : undefined,
    });
    const summary = await runMigrationEmails(run.deps, { send: true, only: null });
    expect(summary).toMatchObject({ sent: 1, stoppedBy: 'rate_limited' });
    expect(ledger.entries.map((e) => e.user)).toEqual(['u1']);
    expect(run.fake.requests).toHaveLength(2);
  });

  it('un 409 de repetición nunca cuenta como mandado. Queda failed y se reintenta', async () => {
    const run = setup({
      script: (_request, index) =>
        index === 0 ? { status: 409, name: 'invalid_idempotent_request' } : undefined,
    });
    const summary = await runMigrationEmails(run.deps, { send: true, only: null });
    expect(summary).toMatchObject({ sent: 2, failed: 1, rejected: 0 });
    expect(run.ledger.read()[0]).toMatchObject({
      user: 'u1',
      status: 'failed',
      code: 'idempotent_conflict',
    });
    const again = setup({ ledger: run.ledger });
    const resumed = await runMigrationEmails(again.deps, { send: true, only: null });
    expect(resumed).toMatchObject({ toSend: 1, sent: 1 });
  });

  it('la clave de repetición lleva la huella del token, así un reintento con enlace nuevo sí sale', async () => {
    expect(idempotencyKeyOf('u1', 'tokenA')).toMatch(/^migration_welcome:u1:[0-9a-f]{12}$/);
    expect(idempotencyKeyOf('u1', 'tokenA')).toBe(idempotencyKeyOf('u1', 'tokenA'));
    expect(idempotencyKeyOf('u1', 'tokenA')).not.toBe(idempotencyKeyOf('u1', 'tokenB'));
    const run = setup();
    await runMigrationEmails(run.deps, { send: true, only: 'uno@alumnos.ejemplo.mx' });
    expect(run.fake.accepted[0]?.headers['idempotency-key']).toBe(
      idempotencyKeyOf('u1', 'token0001abcd'),
    );
  });

  it('el resumen en seco recuerda subir la caducidad del OTP', async () => {
    const run = setup({ send: false });
    await runMigrationEmails(run.deps, { send: false, only: null });
    expect(run.logs.join('\n')).toContain('24 horas');
  });

  it('el candado deja una sola corrida y se suelta al terminar', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm3-lock-'));
    try {
      const release = acquireLock(dir);
      expect(() => {
        acquireLock(dir);
      }).toThrow('otra corrida');
      release();
      const again = acquireLock(dir);
      again();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('un enlace que Supabase no da deja un fallo y sigue con los demás', async () => {
    const run = setup();
    const original = run.deps.createToken;
    let calls = 0;
    run.deps.createToken = (email) => (++calls === 2 ? Promise.resolve(null) : original(email));
    const summary = await runMigrationEmails(run.deps, { send: true, only: null });
    expect(summary).toMatchObject({ sent: 2, failed: 1 });
    expect(run.ledger.read().find((e) => e.status === 'failed')).toMatchObject({
      user: 'u2',
      code: 'link',
    });
  });

  it('un solo destinatario manda solo a ese correo, sin importar mayúsculas', async () => {
    const run = setup();
    const summary = await runMigrationEmails(run.deps, {
      send: true,
      only: 'DOS@alumnos.ejemplo.mx',
    });
    expect(summary).toMatchObject({ pending: 1, sent: 1 });
    expect(run.fake.accepted.map((r) => r.body.to)).toEqual([['dos@alumnos.ejemplo.mx']]);
    // Un correo que no está en la lista no manda nada
    const none = await runMigrationEmails(setup().deps, { send: true, only: 'nadie@x.mx' });
    expect(none).toMatchObject({ pending: 0, sent: 0 });
  });

  it('mandar sin envío configurado lanza en lugar de seguir', async () => {
    const run = setup({ send: false });
    await expect(runMigrationEmails(run.deps, { send: true, only: null })).rejects.toThrow();
  });
});

describe('línea de comandos y avance', () => {
  it('por omisión es en seco. Mandar pide --only o --all, y no los dos', () => {
    expect(parseCli([])).toEqual({ send: false, all: false, only: null });
    expect(parseCli(['--send', '--only', 'A@B.mx'])).toEqual({
      send: true,
      all: false,
      only: 'a@b.mx',
    });
    expect(parseCli(['--send', '--all'])).toEqual({ send: true, all: true, only: null });
    expect(() => parseCli(['--send'])).toThrow('--only');
    expect(() => parseCli(['--all', '--only', 'a@b.mx'])).toThrow();
    expect(() => parseCli(['--only', 'no-es-correo'])).toThrow();
    expect(() => parseCli(['--otra'])).toThrow();
  });

  it('dice qué variables faltan por nombre, según el modo', () => {
    expect(missingEnv({}, false)).toEqual(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);
    expect(missingEnv({ SUPABASE_URL: 'x', SUPABASE_SERVICE_ROLE_KEY: 'y' }, true)).toEqual([
      'RESEND_API_KEY',
      'EMAIL_FROM',
      'APP_URL',
    ]);
    expect(
      missingEnv(
        {
          SUPABASE_URL: 'x',
          SUPABASE_SERVICE_ROLE_KEY: 'y',
          RESEND_API_KEY: 'z',
          EMAIL_FROM: 'a',
          APP_URL: 'b',
        },
        true,
      ),
    ).toEqual([]);
  });

  it('la carpeta del avance debe estar fuera del repo', () => {
    const repo = join(tmpdir(), 'repo-falso');
    expect(() => {
      assertOutsideRepo(join(repo, 'datos'), repo);
    }).toThrow('fuera del repo');
    expect(() => {
      assertOutsideRepo(repo, repo);
    }).toThrow();
    expect(() => {
      assertOutsideRepo(join(tmpdir(), 'otra-carpeta'), repo);
    }).not.toThrow();
  });

  it('el avance en archivo se lee de vuelta e ignora líneas rotas', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm3-ledger-'));
    try {
      const ledger = fileLedger(dir);
      expect(ledger.read()).toEqual([]);
      ledger.append({ user: 'u1', status: 'sent', at: '2027-01-11T18:00:00.000Z' });
      ledger.append({
        user: 'u2',
        status: 'rejected',
        at: '2027-01-11T18:00:01.000Z',
        code: 'validation_error',
        email: 'a@b.mx',
      });
      // Una línea cortada por un apagón
      const file = join(dir, LEDGER_FILE);
      appendFileSync(file, '{"user":"u3","stat', 'utf8');
      expect(ledger.read().map((e) => e.user)).toEqual(['u1', 'u2']);
      expect(readFileSync(file, 'utf8')).toContain('"status":"sent"');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('el enlace respeta la base de la dirección y la ruta es la de la página', () => {
    expect(CREATE_PASSWORD_PATH).toBe(migrationLaneText.paths.createPassword);
    expect(welcomeLink('https://app.ejemplo.mx/Studiare/', 'abc12345')).toBe(
      'https://app.ejemplo.mx/Studiare/bienvenida/crear-contrasena?token_hash=abc12345',
    );
  });
});
