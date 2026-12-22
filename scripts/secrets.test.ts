// Las formas de llaves que el escáner del build busca (B15, 2.3 y 6.3). Sin construir nada: solo el contenido
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultNeedles, findSecrets, findServiceKeys, SERVER_ONLY_VARIABLES } from './secrets.ts';

const some = (length: number, char = 'a') => char.repeat(length);

describe('formas de B15 en el escáner de secretos', () => {
  it('marca el token de organización y el de usuario de Sentry', () => {
    const org = `sntrys_${some(40, 'B')}`;
    const user = `sntryu_${some(30)}`;
    expect(findServiceKeys(`const t="${org}";`)).toEqual(['token de Sentry (sntrys_ o sntryu_)']);
    expect(findServiceKeys(`const t="${user}";`)).toEqual(['token de Sentry (sntrys_ o sntryu_)']);
    // Un token de verdad es un texto en base64 largo, con signos
    expect(
      findServiceKeys(`x=sntrys_eyJpYXQiOjE3MDAwMDAwMDAsInVybCI6Imh0dHBzOi8v+/=_-abc`),
    ).toHaveLength(1);
  });

  it('marca la llave personal de PostHog (phx_) y deja pasar la de proyecto (phc_), que es pública', () => {
    expect(findServiceKeys(`k="phx_${some(43, 'Q')}"`)).toEqual([
      'llave personal de PostHog (phx_)',
    ]);
    expect(findServiceKeys(`k="phc_${some(43, 'Q')}"`)).toEqual([]);
    expect(findServiceKeys('k="phc_SimuladaPruebasStudiare00000000000000000000"')).toEqual([]);
  });

  it('marca una llave de Resend en sus dos formas', () => {
    expect(findServiceKeys(`k="re_${some(8, 'x')}_${some(24, 'Y')}"`)).toEqual([
      'llave de Resend (re_)',
    ]);
    expect(findServiceKeys(`k="re_${some(36, 'z')}"`)).toEqual(['llave de Resend (re_)']);
  });

  it('marca los tres tipos de credencial de Cloudflare y deja pasar el código que los nombra (B17, 1.4)', () => {
    const label = 'token o llave de Cloudflare (cfat_, cfut_ o cfk_)';
    for (const prefix of ['cfat_', 'cfut_', 'cfk_']) {
      expect(findServiceKeys(`t="${prefix}${some(40, 'Z')}${some(8, '0')}"`), prefix).toEqual([
        label,
      ]);
    }
    for (const code of [
      "if (token.startsWith('cfat_')) return;",
      'const cfat_ = 1;',
      'cfut_corto',
      'cfk_ABC',
      'const cfat_token_de_prueba = 1;',
    ]) {
      expect(findServiceKeys(code), code).toEqual([]);
    }
  });

  it('no confunde el código con una llave: prefijos solos, nombres de funciones y textos que mencionan la forma', () => {
    for (const code of [
      "if (key.startsWith('sntrys_')) return false;",
      "if (key.startsWith('phx_')) return false;",
      "if (key.startsWith('re_')) return false;",
      'function re_render() {}',
      'const re_render_all_items_after_scroll_now = 1;',
      "const sntryu_ = 'x';",
      'const phx_ = 1;',
      'phx_corta',
    ]) {
      expect(findServiceKeys(code), code).toEqual([]);
    }
  });

  it('el DSN de Sentry es público y puede ir en el build', () => {
    expect(
      findServiceKeys(
        'dsn="https://0123456789abcdef0123456789abcdef@o4500000000000000.ingest.sentry.io/4500000000000001"',
      ),
    ).toEqual([]);
  });

  it('cada llave se cuenta una vez aunque aparezca varias veces', () => {
    const key = `sntrys_${some(40, 'B')}`;
    expect(findServiceKeys(`${key} ${key}`)).toEqual(['token de Sentry (sntrys_ o sntryu_)']);
  });
});

describe('cobro y video en el escáner de secretos (B5)', () => {
  // Las llaves se arman por partes para que este archivo no tenga una con la forma completa
  const accessToken = ['APP_USR', some(16, '1'), '010127', some(32, 'a'), some(9, '2')].join('-');
  const publicKey = ['APP_USR', '0a1b2c3d', '0a1b', '0a1b', '0a1b', some(12, 'b')].join('-');

  it('marca el access token de Mercado Pago y deja pasar su llave pública', () => {
    expect(findServiceKeys(`k="${accessToken}"`)).toEqual([
      'access token de Mercado Pago (APP_USR-)',
    ]);
    expect(findServiceKeys(`k="${publicKey}"`)).toEqual([]);
    expect(findServiceKeys("if (key.startsWith('APP_USR-')) return;")).toEqual([]);
  });

  it('marca el secreto de los avisos de pago y deja pasar el código que lo nombra', () => {
    const secret = ['whsec', some(32, 'W')].join('_');
    expect(findServiceKeys(`k="${secret}"`)).toEqual(['secreto de avisos de pago (whsec_)']);
    expect(findServiceKeys("if (key.startsWith('whsec_')) return;")).toEqual([]);
  });

  it('marca el nombre de las variables de Bunny y de Mercado Pago dentro del build', () => {
    const dir = mkdtempSync(join(tmpdir(), 'studiare-b5-'));
    try {
      for (const name of SERVER_ONLY_VARIABLES) {
        writeFileSync(join(dir, 'app.js'), `const env = { ${name}: '' };`);
        expect(findSecrets(dir, defaultNeedles()).map((finding) => finding.needle)).toEqual([
          `nombre de la variable ${name}`,
        ]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
