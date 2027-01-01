// El JavaScript inicial tiene un presupuesto de 300 KB (14.4) y B15 lo dejó a 0.5 KB. Estos archivos van en el
// inicial y antes importaban la cuenta de la nube (account.ts, accountDetails.ts, avatars.ts y cloudLink.ts, con
// lo que ellos jalan), que solo se usa con la nube conectada y al acabar una acción. Ahora la bajan con un import
// dinámico donde la usan. La prueba lee el código, porque el tamaño del build lo mide npm run budget y esto avisa
// antes de compilar y dice quién fue.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');

/** Los archivos del inicial que no deben importar la cuenta de la nube de forma estática */
const IN_INITIAL_BUNDLE = [
  'app/preferences.ts',
  'app/cloudState.ts',
  'app/layout/NoticeUpdateNotice.tsx',
  'app/acceptNotice.ts',
  'data/cloud/oauth.ts',
];

/** Una importación estática de valores, no de tipos, de la cuenta de la nube */
const STATIC_CLOUD_ACCOUNT =
  /^import\s+(?!type\b)[^;]*?from\s+['"](?:@\/data\/cloud\/(?:account|accountDetails|avatars)|@\/data\/usecases\/cloudLink|\.\/account)['"]/m;

const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('el JavaScript inicial no arrastra la cuenta de la nube', () => {
  it.each(IN_INITIAL_BUNDLE)('%s la baja solo con un import dinámico', (file) => {
    const code = withoutComments(readFileSync(join(SRC, file), 'utf8'));
    expect(code).not.toMatch(STATIC_CLOUD_ACCOUNT);
  });

  it('el cierre de sesión, el aviso de privacidad y la subida de la cuenta siguen llegando a esos módulos', () => {
    const read = (file: string) => withoutComments(readFileSync(join(SRC, file), 'utf8'));
    expect(read('app/preferences.ts')).toContain("import('@/data/cloud/account')");
    // La franja del aviso acepta por medio de acceptNotice, que también usa el Calendario
    expect(read('app/layout/NoticeUpdateNotice.tsx')).toContain("from '../acceptNotice'");
    expect(read('app/acceptNotice.ts')).toContain("import('@/data/cloud/account')");
    expect(read('app/cloudState.ts')).toContain("import('@/data/usecases/cloudLink')");
  });
});

describe('la franja de la encuesta no pesa en el JavaScript inicial (B18)', () => {
  const read = (file: string) => withoutComments(readFileSync(join(SRC, file), 'utf8'));
  const staticImports = (code: string) =>
    [...code.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map(
      (match) => match[1],
    );

  it('el lanzador solo importa de forma estática lo que ya viaja en el inicial, y baja la franja con lazy', () => {
    const code = read('app/layout/SurveyNoticeLauncher.tsx');
    expect(staticImports(code).sort()).toEqual([
      '../cloudState',
      '../screens',
      '@/config/audience',
      'react',
      'react-router',
    ]);
    expect(code).toContain("import('@/features/survey/SurveyNotice')");
  });

  it('el lanzador es chico, menos de 1 KB comprimido', () => {
    const code = read('app/layout/SurveyNoticeLauncher.tsx');
    expect(gzipSync(code).length).toBeLessThan(1024);
  });

  it('el marco de la app solo conoce el lanzador, no la franja, la pantalla, los textos ni la capa de datos', () => {
    const code = read('app/layout/AppShell.tsx');
    expect(code).toContain("from './SurveyNoticeLauncher'");
    expect(code).not.toMatch(/features\/survey|i18n\/survey|data\/cloud\/survey|config\/surveys/);
  });

  it('la pantalla de la encuesta baja su formulario con lazy', () => {
    const code = read('features/survey/SurveyScreen.tsx');
    // Solo el tipo de lo que devuelve, que el compilador quita
    expect(staticImports(code)).not.toContain('./SurveyForm');
    expect(code).toContain("import('./SurveyForm')");
  });
});

describe('la franja del aviso general no pesa en el JavaScript inicial', () => {
  const read = (file: string) => withoutComments(readFileSync(join(SRC, file), 'utf8'));

  it('el lanzador solo importa react de forma estática, y baja la franja con lazy', () => {
    const code = read('app/layout/SiteNoticeLauncher.tsx');
    const statics = [...code.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map(
      (match) => match[1],
    );
    expect(statics).toEqual(['react']);
    expect(code).toContain("import('@/features/shared/siteNotice/SiteNotice')");
    expect(gzipSync(code).length).toBeLessThan(1024);
  });

  it('el marco de la app solo conoce el lanzador, no la franja, sus textos ni su lectura', () => {
    const code = read('app/layout/AppShell.tsx');
    expect(code).toContain("from './SiteNoticeLauncher'");
    expect(code).not.toMatch(/features\/shared\/siteNotice|i18n\/siteNotice|data\/siteNotice/);
  });
});

describe('las actualizaciones que se aplican solas casi no pesan en el JavaScript inicial', () => {
  const read = (file: string) => withoutComments(readFileSync(join(SRC, file), 'utf8'));

  it.each(['main.tsx', 'app/layout/PwaUpdatePrompt.tsx', 'app/layout/ConfigUpdateNotice.tsx'])(
    '%s llega a ellas por updateNotice.ts, que las baja con un import dinámico',
    (file) => {
      expect(read(file)).not.toMatch(/autoUpdate|interruptions/);
      expect(read(file)).toMatch(/updateNotice'/);
      expect(read('app/updateNotice.ts')).toContain("import('./autoUpdate')");
      expect(read('app/updateNotice.ts')).not.toMatch(/from\s+'\.\/(?:autoUpdate|interruptions)'/);
    },
  );
});
