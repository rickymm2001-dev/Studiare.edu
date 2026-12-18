// La tabla de qué pasa con cada tipo de correo en pausa, contra las migraciones. Un tipo dice que se pierde o que se
// reintenta solo si quien lo encola revisa email_delivery_on con su nombre, y dice que espera solo si nadie la revisa
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { adminEngagementText } from '@/i18n/adminEngagement';
import { NOT_QUEUED_KINDS, PAUSE_EFFECTS } from './emailPauseEffect';

const dir = resolve(process.cwd(), 'supabase/migrations');
const SQL = readdirSync(dir)
  .filter((file) => file.endsWith('.sql'))
  .map((file) => readFileSync(resolve(dir, file), 'utf8'))
  .join('\n');

/** Los tipos que alguna función revisa por nombre antes de encolar */
const checked = new Set(
  [...SQL.matchAll(/email_delivery_on\('([a-z_]+)'\)/g)].map((match) => match[1] ?? ''),
);

describe('qué pasa con un tipo de correo en pausa', () => {
  it('los que se pierden o se reintentan son los que revisan la pausa al encolar', () => {
    const gated = Object.entries(PAUSE_EFFECTS)
      .filter(([, effect]) => effect === 'lost' || effect === 'retries')
      .map(([kind]) => kind);
    expect(gated.sort()).toEqual([...checked].sort());
  });

  it('los que esperan en la cola se encolan sin revisar la pausa', () => {
    for (const [kind, effect] of Object.entries(PAUSE_EFFECTS)) {
      if (effect !== 'waits' && effect !== 'waitsFresh') continue;
      expect(checked.has(kind), kind).toBe(false);
      // Y de verdad hay quien lo encola
      expect(SQL.includes(`'${kind}'`), kind).toBe(true);
    }
  });

  it('cada efecto tiene su texto, y cada tipo de la tabla su nombre', () => {
    for (const [kind, effect] of Object.entries(PAUSE_EFFECTS)) {
      expect(adminEngagementText.pauseEffect[effect].length, kind).toBeGreaterThan(20);
      expect(adminEngagementText.kinds[kind], kind).toBeTruthy();
    }
  });

  it('el correo de la migración no pasa por la cola', () => {
    expect(NOT_QUEUED_KINDS.has('migration_welcome')).toBe(true);
    expect(SQL).toContain('no la cola');
    expect(PAUSE_EFFECTS.migration_welcome).toBeUndefined();
  });
});
